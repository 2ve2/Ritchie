import {
	type Db,
	type Salon,
	salons,
	sessions,
	type User,
	users,
} from "@ritchie/db";
import { and, eq, gt, lt, ne } from "drizzle-orm";

export const SESSION_COOKIE = "ritchie_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type Auth = {
	sessionId: string;
	user: Pick<User, "id" | "username" | "role">;
	salon: Salon | null;
};

export function hashToken(token: string): string {
	return new Bun.CryptoHasher("sha256").update(token).digest("hex");
}

/** A salon is active when it is not suspended and its subscription has not ended (FR-9). */
export function isSalonActive(salon: Salon, now: Date): boolean {
	return !salon.suspended && salon.subscriptionEndsAt.getTime() > now.getTime();
}

/** Creates a session and returns the raw token for the cookie. */
export async function createSession(
	db: Db,
	userId: string,
	now: Date,
): Promise<{ token: string; expiresAt: Date }> {
	const token = Buffer.from(
		crypto.getRandomValues(new Uint8Array(32)),
	).toString("base64url");
	const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
	// Expired sessions are cleaned up here, on login, instead of on a timer (NFR-3).
	await db
		.delete(sessions)
		.where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, now)));
	await db
		.insert(sessions)
		.values({ tokenHash: hashToken(token), userId, expiresAt });
	return { token, expiresAt };
}

/** Loads the session, its user, and the user's salon in one query. */
export async function loadSession(
	db: Db,
	token: string,
	now: Date,
): Promise<Auth | null> {
	const [row] = await db
		.select({
			sessionId: sessions.id,
			userId: users.id,
			username: users.username,
			role: users.role,
			salon: salons,
		})
		.from(sessions)
		.innerJoin(users, eq(users.id, sessions.userId))
		.leftJoin(salons, eq(salons.id, users.salonId))
		.where(
			and(
				eq(sessions.tokenHash, hashToken(token)),
				gt(sessions.expiresAt, now),
			),
		)
		.limit(1);
	if (!row) return null;
	return {
		sessionId: row.sessionId,
		user: { id: row.userId, username: row.username, role: row.role },
		salon: row.salon,
	};
}

export async function deleteSession(db: Db, sessionId: string): Promise<void> {
	await db.delete(sessions).where(eq(sessions.id, sessionId));
}

/** Ends every session of a user except `keepSessionId` (FR-3). */
export async function deleteOtherSessions(
	db: Db,
	userId: string,
	keepSessionId?: string,
): Promise<void> {
	await db
		.delete(sessions)
		.where(
			keepSessionId
				? and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId))
				: eq(sessions.userId, userId),
		);
}
