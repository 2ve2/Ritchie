import type { Db } from "@ritchie/db";
import { apiError, type UserRole } from "@ritchie/shared";
import type { MiddlewareHandler } from "hono";
import { deleteCookie, getCookie } from "hono/cookie";
import {
	type Auth,
	deleteSession,
	isSalonActive,
	loadSession,
	SESSION_COOKIE,
} from "./session.ts";

export type AuthEnv = { Variables: { auth: Auth } };

/**
 * Requires a valid session, and optionally a role (FR-4). A salon owner whose
 * salon is suspended or expired is logged out here, on their next request
 * (FR-9), so no background job is needed (NFR-3).
 */
export function requireAuth(
	db: Db,
	now: () => Date,
	role?: UserRole,
): MiddlewareHandler<AuthEnv> {
	return async (c, next) => {
		const token = getCookie(c, SESSION_COOKIE);
		const auth = token ? await loadSession(db, token, now()) : null;
		if (!auth) {
			return c.json(apiError("unauthenticated", "Please log in."), 401);
		}
		if (auth.salon && !isSalonActive(auth.salon, now())) {
			await deleteSession(db, auth.sessionId);
			deleteCookie(c, SESSION_COOKIE, { path: "/" });
			return c.json(
				apiError("account_inactive", "This account is inactive."),
				401,
			);
		}
		if (role && auth.user.role !== role) {
			return c.json(apiError("forbidden", "Not allowed."), 403);
		}
		c.set("auth", auth);
		await next();
	};
}
