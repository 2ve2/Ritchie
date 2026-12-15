import { expect, test } from "bun:test";
import { LoginLimiter, MAX_FAILURES, WINDOW_MS } from "./login-limiter.ts";

const at = (ms: number) => new Date(ms);

test("locks after five failures inside the window, for fifteen minutes", () => {
	const limiter = new LoginLimiter();
	for (let i = 0; i < MAX_FAILURES; i++) limiter.recordFailure("x", at(i));
	expect(limiter.isLocked("x", at(MAX_FAILURES))).toBe(true);
	expect(limiter.isLocked("x", at(MAX_FAILURES - 1 + WINDOW_MS - 1))).toBe(
		true,
	);
	expect(limiter.isLocked("x", at(MAX_FAILURES - 1 + WINDOW_MS))).toBe(false);
});

test("failures older than the window do not count", () => {
	const limiter = new LoginLimiter();
	for (let i = 0; i < MAX_FAILURES - 1; i++) limiter.recordFailure("x", at(0));
	limiter.recordFailure("x", at(WINDOW_MS));
	expect(limiter.isLocked("x", at(WINDOW_MS))).toBe(false);
});

test("a success clears earlier failures", () => {
	const limiter = new LoginLimiter();
	for (let i = 0; i < MAX_FAILURES - 1; i++) limiter.recordFailure("x", at(i));
	limiter.recordSuccess("x");
	limiter.recordFailure("x", at(10));
	expect(limiter.isLocked("x", at(11))).toBe(false);
});
