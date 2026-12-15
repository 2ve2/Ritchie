import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb } from "@ritchie/db";
import { apiErrorSchema } from "@ritchie/shared";
import { createApp } from "./app.ts";

// Never queried: these tests replace checkDatabase.
const db = createDb({ url: "postgres://unused:unused@127.0.0.1:1/unused" });

let dist: string;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
	dist = await mkdtemp(join(tmpdir(), "ritchie-web-"));
	await Bun.write(
		join(dist, "index.html"),
		"<!doctype html><title>app</title>",
	);
	await Bun.write(join(dist, "assets", "app-abc123.js"), "console.log(1)");
	await Bun.write(join(dist, "favicon.svg"), "<svg/>");
	app = createApp({
		db,
		checkDatabase: () => Promise.resolve(),
		webDistDir: dist,
	});
});

afterAll(() => rm(dist, { recursive: true, force: true }));

describe("serving the built web app", () => {
	test("/ returns index.html, revalidated every time", async () => {
		const res = await app.request("/");
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toContain("text/html");
		expect(res.headers.get("cache-control")).toBe("no-cache");
		expect(await res.text()).toContain("<title>app</title>");
	});

	test("deep links return index.html for client-side routing", async () => {
		const res = await app.request("/settings/assistant");
		expect(res.status).toBe(200);
		expect(await res.text()).toContain("<title>app</title>");
	});

	test("hashed assets are served and cached for a year", async () => {
		const res = await app.request("/assets/app-abc123.js");
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toContain("immutable");
		expect(await res.text()).toBe("console.log(1)");
	});

	test("other files are served and revalidated", async () => {
		const res = await app.request("/favicon.svg");
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("no-cache");
	});

	test("a missing asset is a 404, not the app", async () => {
		const res = await app.request("/assets/missing.js");
		expect(res.status).toBe(404);
	});

	test("encoded path traversal does not escape the dist folder", async () => {
		const res = await app.request("/%2e%2e/%2e%2e/etc/passwd");
		expect(await res.text()).not.toContain("root:");
	});
});

describe("the API still owns /api", () => {
	test("API routes answer as before", async () => {
		const res = await app.request("/api/health");
		expect(await res.json()).toEqual({ status: "ok" });
	});

	test("unknown API routes are JSON 404s, not the app", async () => {
		const res = await app.request("/api/nope");
		expect(res.status).toBe(404);
		expect(apiErrorSchema.parse(await res.json()).error.code).toBe("not_found");
	});
});
