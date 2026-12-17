/**
 * Test helpers. Import from "@ritchie/db/testing" in tests only.
 *
 *   const testDb = await openTestDb();          // null when TEST_DATABASE_URL is unset
 *   describe.skipIf(!testDb)(...)
 *   beforeEach(() => resetTestDb(testDb));
 */
import { sql } from "drizzle-orm";
import { createDb, type Db } from "./client.ts";
import { runMigrations } from "./migrations.ts";

/** Opens the test database and brings it to the latest migration. */
export async function openTestDb(): Promise<Db | null> {
	const url = process.env.TEST_DATABASE_URL;
	if (!url) return null;
	const db = createDb({ url, localProxy: process.env.NEON_LOCAL_PROXY });
	await runMigrations(db);
	return db;
}

/** Empties every table. */
export async function resetTestDb(db: Db): Promise<void> {
	await db.execute(
		sql`truncate table bookings, handoffs, messages, conversations, assistants, sessions, users, salons cascade`,
	);
}
