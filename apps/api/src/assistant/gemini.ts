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

export type GenerateReply = (request: {
	system: string;
	turns: Turn[];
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
};

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

type Part = { text?: string; thought?: boolean };
type Candidate = { content?: { parts?: Part[] }; finishReason?: string };
type GenerateResponse = {
	candidates?: Candidate[];
	promptFeedback?: { blockReason?: string };
};

/**
 * Returns a function that asks Gemini for the assistant's next reply. It
 * resolves with the reply and any handoff, or null when Gemini fails, times
 * out, blocks the request, or returns nothing usable (003 NFR-2). Logs carry the status
 * only, never message text (NFR-4).
 */
export function createGemini({
	apiKey,
	model,
	fetch: doFetch = fetch,
	timeoutMs = 30_000,
}: GeminiConfig): GenerateReply {
	const url = `${BASE}/${encodeURIComponent(model)}:generateContent`;
	return async ({ system, turns }) => {
		const body = {
			systemInstruction: { parts: [{ text: system }] },
			contents: turns.map((turn) => ({
				role: turn.role === "customer" ? "user" : "model",
				parts: [{ text: turn.text }],
			})),
			generationConfig: {
				maxOutputTokens: 600,
				thinkingConfig: { thinkingLevel: "low" },
				responseMimeType: "application/json",
				responseJsonSchema,
			},
		};
		try {
			const res = await doFetch(url, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					"x-goog-api-key": apiKey,
				},
				body: JSON.stringify(body),
				signal: AbortSignal.timeout(timeoutMs),
			});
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
			const raw = (candidate.content?.parts ?? [])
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

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}
