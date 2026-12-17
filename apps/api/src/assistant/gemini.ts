/**
 * A minimal Gemini client over plain HTTPS (spec 003, owner decision: no SDK).
 * It uses `generateContent`, which is stateless: the whole conversation goes
 * in each request and nothing is kept at Google between calls. (The newer
 * Interactions API returned 503 for the default model on every try in
 * testing, while this endpoint answered.)
 */

import { type HandoffReason, handoffReasons } from "@ritchie/shared";
import { z } from "zod";

export type Turn = { role: "customer" | "assistant"; text: string };

/** The reply to send, and whether to hand the conversation to the salon (spec 004, FR-1). */
export type Reply = { text: string; handoff: HandoffReason | null };

/** A function Gemini may call, described as Gemini expects (spec 005). */
export type FunctionDeclaration = {
	name: string;
	description: string;
	parameters: Record<string, unknown>;
};

/**
 * Functions the model may call while writing one reply. `call` runs one and
 * returns what the model reads back; it should report problems as data, not
 * throw.
 */
export type Tools = {
	declarations: FunctionDeclaration[];
	call(
		name: string,
		args: Record<string, unknown>,
	): Promise<Record<string, unknown>>;
};

export type GenerateReply = (request: {
	system: string;
	turns: Turn[];
	tools?: Tools;
}) => Promise<Reply | null>;

const handoffValues = ["none", ...handoffReasons] as const;

/** What Gemini must return: structured output, so a handoff is never guessed from text. */
const replySchema = z.object({
	reply: z.string().trim().min(1),
	handoff: z.enum(handoffValues),
});

const responseJsonSchema = {
	type: "object",
	properties: {
		reply: { type: "string" },
		handoff: { type: "string", enum: [...handoffValues] },
	},
	required: ["reply", "handoff"],
};

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export type GeminiConfig = {
	apiKey: string;
	model: string;
	/** Replaced in tests. */
	fetch?: Fetch;
	timeoutMs?: number;
	/** Tool-call rounds allowed in one reply before giving up. */
	maxToolRounds?: number;
	/** Wait before the one retry of an overloaded request (spec 005, NFR-4). */
	retryDelayMs?: number;
};

/** Gemini's answers for "too busy right now": worth one more try. */
const OVERLOADED = new Set([429, 503]);

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

type Part = {
	text?: string;
	thought?: boolean;
	functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
	/** Must go back to Gemini unchanged with the call it belongs to. */
	thoughtSignature?: string;
};
type Content = { role: "user" | "model"; parts: Part[] | unknown[] };
type Candidate = { content?: { parts?: Part[] }; finishReason?: string };
type GenerateResponse = {
	candidates?: Candidate[];
	promptFeedback?: { blockReason?: string };
};

/**
 * Returns a function that asks Gemini for the assistant's next reply. It
 * resolves with the reply and any handoff, or null when Gemini fails, times
 * out, blocks the request, or returns nothing usable (003 NFR-2). Logs carry
 * the status only, never message text (NFR-4).
 *
 * With tools, Gemini may call functions first (spec 005); their results go
 * back in the same request history until it writes the reply.
 */
export function createGemini({
	apiKey,
	model,
	fetch: doFetch = fetch,
	timeoutMs = 30_000,
	maxToolRounds = 4,
	retryDelayMs = 2000,
}: GeminiConfig): GenerateReply {
	const url = `${BASE}/${encodeURIComponent(model)}:generateContent`;

	const send = (body: unknown) =>
		doFetch(url, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-goog-api-key": apiKey,
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(timeoutMs),
		});

	const post = async (body: unknown): Promise<Part[] | null> => {
		let res = await send(body);
		if (OVERLOADED.has(res.status)) {
			await Bun.sleep(retryDelayMs);
			res = await send(body);
		}
		if (!res.ok) {
			console.error("[gemini] request failed", { status: res.status });
			return null;
		}
		const data = (await res.json()) as GenerateResponse;
		const [candidate] = data.candidates ?? [];
		if (candidate?.finishReason !== "STOP") {
			console.error("[gemini] no reply", {
				finishReason: candidate?.finishReason ?? "none",
				blockReason: data.promptFeedback?.blockReason,
			});
			return null;
		}
		return candidate.content?.parts ?? [];
	};

	return async ({ system, turns, tools }) => {
		const contents: Content[] = turns.map((turn) => ({
			role: turn.role === "customer" ? "user" : "model",
			parts: [{ text: turn.text }],
		}));
		const base = {
			systemInstruction: { parts: [{ text: system }] },
			...(tools && {
				tools: [{ functionDeclarations: tools.declarations }],
			}),
			generationConfig: {
				maxOutputTokens: 600,
				thinkingConfig: { thinkingLevel: "low" },
				responseMimeType: "application/json",
				responseJsonSchema,
			},
		};
		try {
			for (let round = 0; ; round++) {
				const parts = await post({ ...base, contents });
				if (!parts) return null;

				const calls = parts.flatMap((p) =>
					p.functionCall ? [p.functionCall] : [],
				);
				if (calls.length > 0) {
					if (!tools || round >= maxToolRounds) {
						console.error("[gemini] unusable reply", { reason: "tool rounds" });
						return null;
					}
					contents.push({ role: "model", parts });
					const results = await runTools(tools, calls);
					if (!results) return null;
					contents.push({ role: "user", parts: results });
					continue;
				}

				const raw = parts
					.filter((part) => !part.thought && part.text)
					.map((part) => part.text)
					.join("");
				const parsed = replySchema.safeParse(parseJson(raw));
				if (!parsed.success) {
					console.error("[gemini] unusable reply", { reason: "shape" });
					return null;
				}
				const { reply, handoff } = parsed.data;
				return { text: reply, handoff: handoff === "none" ? null : handoff };
			}
		} catch (error) {
			const reason =
				error instanceof Error && error.name === "TimeoutError"
					? "timeout"
					: "network";
			console.error("[gemini] request failed", { reason });
			return null;
		}
	};
}

/** Runs each call in order and returns the parts that answer them, or null if one throws. */
async function runTools(
	tools: Tools,
	calls: NonNullable<Part["functionCall"]>[],
): Promise<unknown[] | null> {
	const results: unknown[] = [];
	for (const { name, args, id } of calls) {
		try {
			const response = await tools.call(name, args ?? {});
			results.push({ functionResponse: { name, id, response } });
		} catch (error) {
			console.error("[gemini] tool failed", {
				name,
				error: error instanceof Error ? error.name : "error",
			});
			return null;
		}
	}
	return results;
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}
