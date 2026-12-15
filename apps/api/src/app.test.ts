import { describe, expect, spyOn, test } from "bun:test";
import { createDb } from "@ritchie/db";
import { apiErrorSchema } from "@ritchie/shared";
import { createApp } from "./app.ts";

// Never queried: these tests replace checkDatabase.
const db = createDb({ url: "postgres://unused:unused@127.0.0.1:1/unused" });

const up = () => Promise.resolve();
const down = () => Promise.reject(new Error("connection refused"));
const hangs = () => new Promise<void>(() => {});

describe("GET /api/health", () => {
	test("200 even when the database is down", async () => {
		const res = await createApp({ db, checkDatabase: down }).request(
			"/api/health",
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ status: "ok" });
	});
});

describe("GET /api/ready", () => {
	test("200 when the database answers", async () => {
		const res = await createApp({ db, checkDatabase: up }).request(
			"/api/ready",
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ status: "ok", db: "up" });
	});

	test("503 when the database is unreachable", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		const res = await createApp({ db, checkDatabase: down }).request(
			"/api/ready",
		);
		expect(res.status).toBe(503);
		expect(await res.json()).toEqual({ status: "degraded", db: "down" });
		warn.mockRestore();
	});

	test("503 when the database does not answer in time", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		const app = createApp({ db, checkDatabase: hangs, readyTimeoutMs: 20 });
		const res = await app.request("/api/ready");
		expect(res.status).toBe(503);
		warn.mockRestore();
	});
});

describe("errors", () => {
	test("unknown routes return the shared error shape", async () => {
		const res = await createApp({ db, checkDatabase: up }).request("/api/nope");
		expect(res.status).toBe(404);
		const body = apiErrorSchema.parse(await res.json());
		expect(body.error.code).toBe("not_found");
	});

	test("unexpected errors return 500 without internal details", async () => {
		const error = spyOn(console, "error").mockImplementation(() => {});
		const app = createApp({ db, checkDatabase: up });
		app.get("/api/boom", () => {
			throw new Error("password=hunter2 at db.internal:5432");
		});

		const res = await app.request("/api/boom");
		expect(res.status).toBe(500);
		const text = await res.text();
		expect(text).not.toContain("hunter2");
		expect(apiErrorSchema.parse(JSON.parse(text)).error.code).toBe(
			"internal_error",
		);
		error.mockRestore();
	});
});
