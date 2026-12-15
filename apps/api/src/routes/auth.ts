import { type Db, sessions, users } from "@ritchie/db";
import { apiError, passwordSchema } from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { validator } from "hono/validator";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../accounts/password.ts";
import type { LoginLimiter } from "../auth/login-limiter.ts";
import { type AuthEnv, requireAuth } from "../auth/middleware.ts";
import {
	createSession,
	deleteOtherSessions,
	hashToken,
	isSalonActive,
	SESSION_COOKIE,
} from "../auth/session.ts";

export type AuthDeps = {
	db: Db;
	now: () => Date;
	limiter: LoginLimiter;
	/** `Secure` cookies; on in production (served over HTTPS). */
	secureCookies: boolean;
};

const loginBody = z.object({ username: z.string(), password: z.string() });
const changePasswordBody = z.object({
	currentPassword: z.string(),
	newPassword: passwordSchema,
});

/** Compared against when the username does not exist, so both cases take as long. */
const DUMMY_HASH = await hashPassword("not-a-real-password-just-timing");

function json<T extends z.ZodType>(schema: T) {
	return validator("json", (value, c) => {
		const result = schema.safeParse(value);
		if (!result.success) {
			return c.json(
				apiError(
					"invalid_body",
					result.error.issues.map((i) => i.message).join("; "),
				),
				400,
			);
		}
		return result.data as z.infer<T>;
	});
}

export function authRoutes({ db, now, limiter, secureCookies }: AuthDeps) {
	return new Hono<AuthEnv>()
		.post("/login", json(loginBody), async (c) => {
			const { password } = c.req.valid("json");
			const username = c.req.valid("json").username.trim().toLowerCase();
			const at = now();

			if (limiter.isLocked(username, at)) {
				return c.json(
					apiError("locked", "Too many attempts. Try again in 15 minutes."),
					423,
				);
			}

			const user = await db.query.users.findFirst({
				where: eq(users.username, username),
				with: { salon: true },
			});
			const ok = await verifyPassword(
				password,
				user?.passwordHash ?? DUMMY_HASH,
			);
			if (!user || !ok) {
				limiter.recordFailure(username, at);
				return c.json(
					apiError("invalid_credentials", "Wrong username or password."),
					401,
				);
			}
			limiter.recordSuccess(username);

			if (user.salon && !isSalonActive(user.salon, at)) {
				return c.json(
					apiError("account_inactive", "This account is inactive."),
					403,
				);
			}

			const { token, expiresAt } = await createSession(db, user.id, at);
			setCookie(c, SESSION_COOKIE, token, {
				httpOnly: true,
				sameSite: "Lax",
				secure: secureCookies,
				path: "/",
				expires: expiresAt,
			});
			return c.json(
				{
					user: {
						id: user.id,
						username: user.username,
						role: user.role,
						salonId: user.salonId,
					},
				},
				200,
			);
		})
		.post("/logout", async (c) => {
			// Works even for inactive accounts, so it reads the cookie directly.
			const token = getCookie(c, SESSION_COOKIE);
			if (token) {
				await db
					.delete(sessions)
					.where(eq(sessions.tokenHash, hashToken(token)));
			}
			deleteCookie(c, SESSION_COOKIE, { path: "/" });
			return c.body(null, 204);
		})
		.get("/me", requireAuth(db, now), (c) => {
			const { user, salon } = c.get("auth");
			return c.json(
				{
					user: {
						id: user.id,
						username: user.username,
						role: user.role,
						salon: salon ? { id: salon.id, name: salon.name } : null,
					},
				},
				200,
			);
		})
		.post(
			"/password",
			requireAuth(db, now),
			json(changePasswordBody),
			async (c) => {
				const { user, sessionId } = c.get("auth");
				const { currentPassword, newPassword } = c.req.valid("json");

				const [row] = await db
					.select({ passwordHash: users.passwordHash })
					.from(users)
					.where(eq(users.id, user.id));
				if (
					!row ||
					!(await verifyPassword(currentPassword, row.passwordHash))
				) {
					return c.json(
						apiError("wrong_password", "Current password is wrong."),
						400,
					);
				}

				await db
					.update(users)
					.set({ passwordHash: await hashPassword(newPassword) })
					.where(eq(users.id, user.id));
				await deleteOtherSessions(db, user.id, sessionId);
				return c.body(null, 204);
			},
		);
}
