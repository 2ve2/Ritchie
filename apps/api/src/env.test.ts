import { describe, expect, test } from "bun:test";
import { parseEnv } from "./env.ts";

const valid = {
	DATABASE_URL: "postgres://ritchie:ritchie@db.localtest.me:5432/ritchie_dev",
};

describe("parseEnv", () => {
	test("applies defaults", () => {
		const result = parseEnv(valid);
		expect(result).toEqual({
			ok: true,
			env: {
				...valid,
				PORT: 3000,
				NODE_ENV: "development",
				WHATSAPP_DATA_DIR: "./data/whatsapp",
				GEMINI_MODEL: "gemini-4-hydrogen",
			},
		});
	});

	test("the Gemini key is optional; an empty one counts as unset", () => {
		const result = parseEnv({ ...valid, GEMINI_API_KEY: "" });
		expect(result.ok && result.env.GEMINI_API_KEY).toBeUndefined();
		const set = parseEnv({ ...valid, GEMINI_MODEL: "gemini-3.5-flash-lite" });
		expect(set.ok && set.env.GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
	});

	test("treats empty strings as unset", () => {
		const result = parseEnv({ ...valid, NEON_LOCAL_PROXY: "", PORT: "" });
		expect(result.ok && result.env.NEON_LOCAL_PROXY).toBeUndefined();
		expect(result.ok && result.env.PORT).toBe(3000);
	});

	test("lists every problem at once", () => {
		const result = parseEnv({ PORT: "abc", NODE_ENV: "staging" });
		expect(result.ok).toBe(false);
		if (result.ok) return;
		const text = result.problems.join("\n");
		expect(text).toContain("DATABASE_URL");
		expect(text).toContain("PORT");
		expect(text).toContain("NODE_ENV");
	});

	test("rejects a non-Postgres URL", () => {
		const result = parseEnv({ DATABASE_URL: "mysql://x@y/z" });
		expect(result.ok).toBe(false);
	});
});

test("the API exits 1 and names the variable when DATABASE_URL is missing (AC-3)", async () => {
	// cwd without a .env file, so Bun does not load one.
	const proc = Bun.spawn(["bun", "src/index.ts"], {
		cwd: new URL("..", import.meta.url).pathname,
		env: { PATH: process.env.PATH ?? "" },
		stdout: "pipe",
		stderr: "pipe",
	});
	const [code, stderr] = await Promise.all([
		proc.exited,
		new Response(proc.stderr).text(),
	]);
	expect(code).toBe(1);
	expect(stderr).toContain("DATABASE_URL");
});
