/**
 * A minimal Gemini client over plain HTTPS (spec 003, owner decision: no SDK).
 * It uses `generateContent`, which is stateless: the whole conversation goes
 * in each request and nothing is kept at Google between calls. (The newer
 * Interactions API returned 503 for the default model on every try in
 * testing, while this endpoint answered.)
 */

export type Turn = { role: "customer" | "assistant"; text: string };

export type GenerateReply = (request: {
	system: string;
	turns: Turn[];
}) => Promise<string | null>;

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
 * resolves with the reply text, or null when Gemini fails, times out, blocks
 * the request, or returns nothing usable (NFR-2). Logs carry the status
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
			const text = (candidate.content?.parts ?? [])
				.filter((part) => !part.thought && part.text)
				.map((part) => part.text)
				.join("")
				.trim();
			return text || null;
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
