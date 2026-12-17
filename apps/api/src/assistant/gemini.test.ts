import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { createGemini, type Tools } from "./gemini.ts";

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
		retryDelayMs: 1,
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

test("an overloaded request is tried once more, and only once (spec 005, NFR-4)", async () => {
	quietErrors();
	const statuses = (list: number[]) => {
		let i = 0;
		return async () => {
			const status = list[i++] ?? 200;
			return new Response(
				JSON.stringify(
					status === 200
						? json({ reply: "أهلاً", handoff: "none" })
						: { error: { message: "busy" } },
				),
				{ status },
			);
		};
	};
	const with_ = (list: number[]) =>
		createGemini({
			apiKey: "k",
			model: "m",
			retryDelayMs: 1,
			fetch: statuses(list),
		});
	expect(await with_([503])(request)).toEqual({ text: "أهلاً", handoff: null });
	expect(await with_([429])(request)).toEqual({ text: "أهلاً", handoff: null });
	expect(await with_([503, 503])(request)).toBeNull();
	expect(await with_([500])(request)).toBeNull();
});

describe("tools (spec 005)", () => {
	const call = (name: string, args: unknown, id: string) => ({
		candidates: [
			{
				content: {
					role: "model",
					parts: [
						{ functionCall: { name, args, id }, thoughtSignature: `sig-${id}` },
					],
				},
				finishReason: "STOP",
			},
		],
	});
	const tools = (log: unknown[] = []): Tools => ({
		declarations: [
			{
				name: "find_free_times",
				description: "free times",
				parameters: { type: "object", properties: {} },
			},
		],
		call: async (name, args) => {
			log.push({ name, args });
			return { times: ["16:00", "16:45"] };
		},
	});
	const sequence = (bodies: unknown[], sent: unknown[] = []) => {
		let i = 0;
		return async (_url: string, init: RequestInit) => {
			sent.push(JSON.parse(String(init.body)));
			return new Response(JSON.stringify(bodies[i++]));
		};
	};

	test("runs a call, sends the result back with the signature, then returns the reply", async () => {
		const sent: { contents: unknown[]; tools?: unknown }[] = [];
		const calls: unknown[] = [];
		const gemini = createGemini({
			apiKey: "k",
			model: "m",
			fetch: sequence(
				[
					call("find_free_times", { service: "قص", date: "2026-12-20" }, "c1"),
					json({ reply: "عندنا ٤ و٤:٤٥", handoff: "none" }),
				],
				sent,
			),
		});
		expect(await gemini({ ...request, tools: tools(calls) })).toEqual({
			text: "عندنا ٤ و٤:٤٥",
			handoff: null,
		});
		expect(calls).toEqual([
			{ name: "find_free_times", args: { service: "قص", date: "2026-12-20" } },
		]);
		expect(sent[0]?.tools).toEqual([
			{ functionDeclarations: tools().declarations },
		]);
		expect(sent[1]?.contents.slice(-2)).toEqual([
			{
				role: "model",
				parts: [
					{
						functionCall: {
							name: "find_free_times",
							args: { service: "قص", date: "2026-12-20" },
							id: "c1",
						},
						thoughtSignature: "sig-c1",
					},
				],
			},
			{
				role: "user",
				parts: [
					{
						functionResponse: {
							name: "find_free_times",
							id: "c1",
							response: { times: ["16:00", "16:45"] },
						},
					},
				],
			},
		]);
	});

	test("without tools, no tools are declared", async () => {
		const sent: { tools?: unknown }[] = [];
		const gemini = createGemini({
			apiKey: "k",
			model: "m",
			fetch: sequence([json({ reply: "أهلاً", handoff: "none" })], sent),
		});
		await gemini(request);
		expect(sent[0]).not.toHaveProperty("tools");
	});

	test("too many rounds, or a call without tools, gives no reply", async () => {
		quietErrors();
		const loop = createGemini({
			apiKey: "k",
			model: "m",
			maxToolRounds: 2,
			fetch: async () =>
				new Response(JSON.stringify(call("find_free_times", {}, "c"))),
		});
		expect(await loop({ ...request, tools: tools() })).toBeNull();
		const noTools = createGemini({
			apiKey: "k",
			model: "m",
			fetch: async () =>
				new Response(JSON.stringify(call("find_free_times", {}, "c"))),
		});
		expect(await noTools(request)).toBeNull();
	});

	test("a tool that throws gives no reply", async () => {
		const log = quietErrors();
		const gemini = createGemini({
			apiKey: "k",
			model: "m",
			fetch: sequence([call("find_free_times", {}, "c1")]),
		});
		const broken: Tools = {
			...tools(),
			call: async () => {
				throw new TypeError("db down");
			},
		};
		expect(await gemini({ ...request, tools: broken })).toBeNull();
		expect(JSON.stringify(log.mock.calls)).toContain("tool failed");
	});
});
