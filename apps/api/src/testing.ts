/** Test helpers for API tests that use the test database. */
import { type Db, salons, users } from "@ritchie/db";
import { hashPassword } from "./accounts/password.ts";
import { SESSION_COOKIE } from "./auth/session.ts";

const DAY = 24 * 60 * 60 * 1000;

export async function seedOwner(db: Db, username = "owner") {
	const password = "owner-password";
	const [user] = await db
		.insert(users)
		.values({
			username,
			passwordHash: await hashPassword(password),
			role: "owner",
		})
		.returning();
	if (!user) throw new Error("seedOwner failed");
	return { user, username, password };
}

export async function seedSalon(
	db: Db,
	{
		username = "salon",
		name = "صالون الاختبار",
		subscriptionEndsAt = new Date(Date.now() + 30 * DAY),
		suspended = false,
	}: {
		username?: string;
		name?: string;
		subscriptionEndsAt?: Date;
		suspended?: boolean;
	} = {},
) {
	const password = "salon-password";
	const [salon] = await db
		.insert(salons)
		.values({ name, subscriptionEndsAt, suspended })
		.returning();
	if (!salon) throw new Error("seedSalon failed");
	const [user] = await db
		.insert(users)
		.values({
			username,
			passwordHash: await hashPassword(password),
			role: "salon",
			salonId: salon.id,
		})
		.returning();
	if (!user) throw new Error("seedSalon failed");
	return { salon, user, username, password };
}

/** The `Cookie` header value from a login response. */
export function sessionCookie(res: Response): string {
	const match = new RegExp(`${SESSION_COOKIE}=([^;]+)`).exec(
		res.headers.get("set-cookie") ?? "",
	);
	if (!match) throw new Error("no session cookie in response");
	return `${SESSION_COOKIE}=${match[1]}`;
}

export const postJson = (body: unknown) => ({
	method: "POST",
	headers: { "content-type": "application/json" },
	body: JSON.stringify(body),
});
