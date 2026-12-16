import { afterEach, expect, spyOn, test } from "bun:test";
import { createGemini } from "./gemini.ts";

const errors: { mockRestore(): void }[] = [];
afterEach(() => {
	for (const s of errors.splice(0)) s.mockRestore();
});
const quietErrors = () => {
	const spy = spyOn(console, "error").mockImplementation(() => {});
	errors.push(spy);
	return spy;
};

const respond =
	(body: unknown, status = 200) =>
	async () =>
		new Response(JSON.stringify(body), { status });

const request = {
	system: "You are the assistant of صالون لمسة.",
	turns: [
		{ role: "customer" as const, text: "السلام عليكم" },
		{ role: "assistant" as const, text: "وعليكم السلام" },
		{ role: "customer" as const, text: "بكم القص؟" },
	],
};

const answer = (
	parts: { text: string; thought?: boolean }[],
	finishReason = "STOP",
) => ({ candidates: [{ content: { role: "model", parts }, finishReason }] });

const json = (value: unknown) => answer([{ text: JSON.stringify(value) }]);

test("sends the whole conversation and returns the reply text", async () => {
	let sent: { url: string; init: RequestInit } | undefined;
	const gemini = createGemini({
		apiKey: "test-key",
		model: "gemini-4-hydrogen",
		fetch: async (url, init) => {
			sent = { url, init };
			return new Response(
				JSON.stringify(
					answer([
						{ text: "thinking…", thought: true },
						{ text: '{"reply": " القص بـ ٨٠ ريال. ", "handoff": "none"}' },
					]),
				),
			);
		},
	});

	expect(await gemini(request)).toEqual({
		text: "القص بـ ٨٠ ريال.",
		handoff: null,
	});
	expect(sent?.url).toBe(
		"https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
	);
	expect(new Headers(sent?.init.headers).get("x-goog-api-key")).toBe(
		"test-key",
	);
	expect(JSON.parse(String(sent?.init.body))).toEqual({
		systemInstruction: { parts: [{ text: request.system }] },
		contents: [
			{ role: "user", parts: [{ text: "السلام عليكم" }] },
			{ role: "model", parts: [{ text: "وعليكم السلام" }] },
			{ role: "user", parts: [{ text: "بكم القص؟" }] },
		],
		generationConfig: {
			maxOutputTokens: 600,
			thinkingConfig: { thinkingLevel: "low" },
			responseMimeType: "application/json",
			responseJsonSchema: {
				type: "object",
				properties: {
					reply: { type: "string" },
					handoff: {
						type: "string",
						enum: [
							"none",
							"unknown_answer",
							"human_requested",
							"booking",
							"complaint",
						],
					},
				},
				required: ["reply", "handoff"],
			},
		},
	});
});

test("a handoff comes back with its reason (spec 004, FR-1)", async () => {
	const gemini = createGemini({
		apiKey: "k",
		model: "m",
		fetch: respond(
			json({ reply: "بيرد عليك أحد من الفريق", handoff: "booking" }),
		),
	});
	expect(await gemini(request)).toEqual({
		text: "بيرد عليك أحد من الفريق",
		handoff: "booking",
	});
});

test("invalid JSON, an unknown reason, or an empty reply gives no reply", async () => {
	quietErrors();
	const cases = [
		answer([{ text: "not json" }]),
		json({ reply: "x", handoff: "lunch" }),
		json({ reply: "  ", handoff: "none" }),
	];
	for (const body of cases) {
		const gemini = createGemini({
			apiKey: "k",
			model: "m",
			fetch: respond(body),
		});
		expect(await gemini(request)).toBeNull();
	}
});

test("an error status gives no reply and logs no message text", async () => {
	const log = quietErrors();
	const gemini = createGemini({
		apiKey: "k",
		model: "m",
		fetch: respond({ error: { message: "busy" } }, 503),
	});
	expect(await gemini(request)).toBeNull();
	expect(JSON.stringify(log.mock.calls)).not.toContain("بكم");
	expect(JSON.stringify(log.mock.calls)).toContain("503");
});

test("a blocked, cut-off, or empty answer gives no reply", async () => {
	quietErrors();
	const cases = [
		{ promptFeedback: { blockReason: "SAFETY" } },
		answer([{ text: '{"reply": "half' }], "MAX_TOKENS"),
	];
	for (const body of cases) {
		const gemini = createGemini({
			apiKey: "k",
			model: "m",
			fetch: respond(body),
		});
		expect(await gemini(request)).toBeNull();
	}
});

test("a slow response times out with no reply", async () => {
	const log = quietErrors();
	const gemini = createGemini({
		apiKey: "k",
		model: "m",
		timeoutMs: 20,
		fetch: (_url, init) =>
			new Promise((_resolve, reject) => {
				init.signal?.addEventListener("abort", () =>
					reject(init.signal?.reason),
				);
			}),
	});
	expect(await gemini(request)).toBeNull();
	expect(JSON.stringify(log.mock.calls)).toContain("timeout");
});
