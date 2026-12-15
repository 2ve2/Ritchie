import { type Db, users } from "@ritchie/db";
import { passwordSchema, usernameSchema } from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { hashPassword } from "./password.ts";

const inputSchema = z.object({
	username: usernameSchema,
	password: passwordSchema,
});

export type CreateOwnerResult =
	| { ok: true; username: string }
	| { ok: false; reason: "owner_exists" }
	| { ok: false; reason: "username_taken" }
	| { ok: false; reason: "invalid"; problems: string[] };

/** Creates the one platform owner (spec 001, FR-1). */
export async function createOwner(
	db: Db,
	input: { username: string; password: string },
): Promise<CreateOwnerResult> {
	const parsed = inputSchema.safeParse(input);
	if (!parsed.success) {
		return {
			ok: false,
			reason: "invalid",
			problems: parsed.error.issues.map(
				(i) => `${i.path.join(".")}: ${i.message}`,
			),
		};
	}
	const { username, password } = parsed.data;

	const existing = await db
		.select({ role: users.role, username: users.username })
		.from(users)
		.where(eq(users.role, "owner"))
		.limit(1);
	if (existing.length > 0) return { ok: false, reason: "owner_exists" };

	const passwordHash = await hashPassword(password);
	const inserted = await db
		.insert(users)
		.values({ username, passwordHash, role: "owner" })
		.onConflictDoNothing()
		.returning({ username: users.username });

	if (inserted.length === 0) {
		// Lost a race to another owner:create, or the username belongs to a salon.
		const again = await db
			.select({ id: users.id })
			.from(users)
			.where(eq(users.role, "owner"))
			.limit(1);
		return again.length > 0
			? { ok: false, reason: "owner_exists" }
			: { ok: false, reason: "username_taken" };
	}
	return { ok: true, username };
}
