import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb, users } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import { createOwner } from "./create-owner.ts";
import { verifyPassword } from "./password.ts";

const db = await openTestDb();

describe.skipIf(!db)("createOwner", () => {
	if (!db) return;
	beforeEach(() => resetTestDb(db));
	afterAll(() => closeDb(db));

	test("creates the owner once with a hashed password (AC-1)", async () => {
		const first = await createOwner(db, {
			username: "Ritchie.Admin",
			password: "correct horse",
		});
		expect(first).toEqual({ ok: true, username: "ritchie.admin" });

		const [owner] = await db.select().from(users);
		expect(owner?.role).toBe("owner");
		expect(owner?.passwordHash).not.toContain("correct horse");
		expect(
			await verifyPassword("correct horse", owner?.passwordHash ?? ""),
		).toBe(true);

		const second = await createOwner(db, {
			username: "someone.else",
			password: "another one",
		});
		expect(second).toEqual({ ok: false, reason: "owner_exists" });
	});

	test("rejects short passwords and bad usernames", async () => {
		const result = await createOwner(db, { username: "a", password: "short" });
		expect(result.ok).toBe(false);
		if (result.ok || result.reason !== "invalid")
			throw new Error("expected invalid");
		expect(result.problems.join()).toContain("username");
		expect(result.problems.join()).toContain("password");
	});
});
