import { describe, expect, test } from "bun:test";
import { type SendLimits, SendQueue } from "./send-queue.ts";

/** A queue on a virtual clock: sleep() advances time instantly. */
function harness(limits: SendLimits, random = () => 0.5) {
	let clock = Date.parse("2027-01-01T00:00:00Z");
	const log: { at: number; event: string }[] = [];
	const sends: number[] = [];
	const queue = new SendQueue({
		now: () => new Date(clock),
		sleep: async (ms) => {
			clock += ms;
		},
		random,
		limits: async () => limits,
		recentSends: (since) => sends.filter((t) => t >= since.getTime()),
		recordSend: (at) => sends.push(at.getTime()),
		typing: async (_jid, on) => {
			log.push({ at: clock, event: on ? "typing" : "paused" });
		},
		sendText: async (_jid, text) => {
			log.push({ at: clock, event: `send ${text}` });
			return `id-${text}`;
		},
	});
	return { queue, log, sends };
}

describe("SendQueue", () => {
	test("8 messages at 2–3 s and 5 per minute (AC-5)", async () => {
		let n = 0;
		const randoms = [0, 0.99, 0.5, 0.2, 0.7, 0.1, 0.9, 0.4];
		const { queue, log, sends } = harness(
			{ minDelayMs: 2000, maxDelayMs: 3000, maxPerMinute: 5 },
			() => randoms[n++ % randoms.length] ?? 0,
		);

		const ids = await Promise.all(
			Array.from({ length: 8 }, (_, i) =>
				queue.send("c@s.whatsapp.net", `${i}`),
			),
		);
		expect(ids).toEqual(Array.from({ length: 8 }, (_, i) => `id-${i}`));

		// Typing shows before every send, and each send waits 2–3 s after it.
		const typingAt = log.filter((e) => e.event === "typing").map((e) => e.at);
		const sentAt = log
			.filter((e) => e.event.startsWith("send"))
			.map((e) => e.at);
		expect(typingAt).toHaveLength(8);
		sentAt.forEach((at, i) => {
			const wait = at - (typingAt[i] ?? 0);
			expect(wait).toBeGreaterThanOrEqual(2000);
			expect(wait).toBeLessThanOrEqual(3000);
		});

		// Never more than 5 sends inside any 60 s window.
		for (const start of sends) {
			const inWindow = sends.filter((t) => t >= start && t < start + 60_000);
			expect(inWindow.length).toBeLessThanOrEqual(5);
		}
		// The 6th send had to wait for the 1st to leave the window.
		expect((sends[5] ?? 0) - (sends[0] ?? 0)).toBeGreaterThanOrEqual(60_000);
	});

	test("messages go out in order, one at a time", async () => {
		const { queue, log } = harness({
			minDelayMs: 0,
			maxDelayMs: 0,
			maxPerMinute: 100,
		});
		await Promise.all([queue.send("a", "first"), queue.send("a", "second")]);
		expect(log.map((e) => e.event)).toEqual([
			"typing",
			"send first",
			"paused",
			"typing",
			"send second",
			"paused",
		]);
	});

	test("a failed send rejects that message and the queue keeps going", async () => {
		let calls = 0;
		const queue = new SendQueue({
			now: () => new Date(),
			sleep: async () => {},
			random: () => 0,
			limits: async () => ({ minDelayMs: 0, maxDelayMs: 0, maxPerMinute: 10 }),
			recentSends: () => [],
			recordSend: () => {},
			typing: async () => {},
			sendText: async () => {
				calls++;
				if (calls === 1) throw new Error("socket closed");
				return "ok";
			},
		});
		const first = queue.send("a", "1");
		const second = queue.send("a", "2");
		await expect(first).rejects.toThrow("socket closed");
		expect(await second).toBe("ok");
	});
});
