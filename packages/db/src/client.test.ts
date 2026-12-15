import { afterAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { closeDb, createDb, ping } from "./client.ts";

const url = process.env.TEST_DATABASE_URL;

// Needs the local database (docker compose up -d --wait) or CI's. Skipped
// when TEST_DATABASE_URL is unset so `bun run check` works without Docker.
describe.skipIf(!url)("database client", () => {
	const idleTimeoutMs = 200;
	const db = createDb({
		url: url ?? "",
		localProxy: process.env.NEON_LOCAL_PROXY,
		idleTimeoutMs,
	});

	afterAll(() => closeDb(db));

	test("ping succeeds", async () => {
		await ping(db);
	});

	test("a transaction that throws is rolled back", async () => {
		await expect(
			db.transaction(async (tx) => {
				await tx.execute(sql`create table tx_probe (id int)`);
				throw new Error("roll back");
			}),
		).rejects.toThrow("roll back");

		const result = await db.execute<{ table: string | null }>(
			sql`select to_regclass('public.tx_probe')::text as table`,
		);
		expect(result.rows[0]?.table).toBeNull();
	});

	test("idle connections close so Neon can scale to zero", async () => {
		await ping(db);
		expect(db.$client.totalCount).toBeGreaterThan(0);

		await Bun.sleep(idleTimeoutMs * 3);
		expect(db.$client.totalCount).toBe(0);
	});
});

test("ping fails when the database is unreachable", async () => {
	const db = createDb({ url: "postgres://nobody:nothing@127.0.0.1:1/none" });
	try {
		await expect(ping(db)).rejects.toThrow();
	} finally {
		await closeDb(db);
	}
});
