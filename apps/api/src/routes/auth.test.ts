import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb, salons } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import { apiErrorSchema } from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { createApp } from "../app.ts";
import { LoginLimiter } from "../auth/login-limiter.ts";
import { postJson, seedOwner, seedSalon, sessionCookie } from "../testing.ts";

const db = await openTestDb();

describe.skipIf(!db)("auth API", () => {
	if (!db) return;
	let app: ReturnType<typeof createApp>;

	beforeEach(async () => {
		await resetTestDb(db);
		app = createApp({ db, limiter: new LoginLimiter() });
	});
	afterAll(() => closeDb(db));

	const login = (username: string, password: string) =>
		app.request("/api/auth/login", postJson({ username, password }));
	const me = (cookie: string) =>
		app.request("/api/auth/me", { headers: { cookie } });

	test("salon owner logs in, case-insensitively, and sees their salon", async () => {
		const { salon, password } = await seedSalon(db, { username: "noura" });
		const res = await login("NOURA", password);
		expect(res.status).toBe(200);
		expect(res.headers.get("set-cookie")).toContain("HttpOnly");

		const body = await (await me(sessionCookie(res))).json();
		expect(body).toMatchObject({
			user: {
				username: "noura",
				role: "salon",
				salon: { id: salon.id, booking: false, reminders: false },
			},
		});
	});

	test("wrong password and unknown user get the same answer", async () => {
		await seedSalon(db);
		const wrong = await login("salon", "nope-nope");
		const unknown = await login("ghost", "nope-nope");
		expect(wrong.status).toBe(401);
		expect(unknown.status).toBe(401);
		expect(await wrong.json()).toEqual(await unknown.json());
	});

	test("logout ends the session", async () => {
		const { username, password } = await seedSalon(db);
		const cookie = sessionCookie(await login(username, password));
		expect(
			(
				await app.request("/api/auth/logout", {
					method: "POST",
					headers: { cookie },
				})
			).status,
		).toBe(204);
		expect((await me(cookie)).status).toBe(401);
	});

	describe("inactive salons (AC-4)", () => {
		test("an expired salon cannot log in", async () => {
			const { username, password } = await seedSalon(db, {
				subscriptionEndsAt: new Date(Date.now() - 1000),
			});
			const res = await login(username, password);
			expect(res.status).toBe(403);
			expect(apiErrorSchema.parse(await res.json()).error.code).toBe(
				"account_inactive",
			);
		});

		test("suspending a salon logs its owner out on the next request", async () => {
			const { salon, username, password } = await seedSalon(db);
			const cookie = sessionCookie(await login(username, password));
			expect((await me(cookie)).status).toBe(200);

			await db
				.update(salons)
				.set({ suspended: true })
				.where(eq(salons.id, salon.id));

			const res = await me(cookie);
			expect(res.status).toBe(401);
			expect(apiErrorSchema.parse(await res.json()).error.code).toBe(
				"account_inactive",
			);
			await db
				.update(salons)
				.set({ suspended: false })
				.where(eq(salons.id, salon.id));
			expect((await me(cookie)).status).toBe(401); // session was deleted
		});

		test("a subscription ending mid-session logs the owner out", async () => {
			const { salon, username, password } = await seedSalon(db);
			const cookie = sessionCookie(await login(username, password));
			await db
				.update(salons)
				.set({ subscriptionEndsAt: new Date(Date.now() - 1000) })
				.where(eq(salons.id, salon.id));
			expect((await me(cookie)).status).toBe(401);
		});
	});

	test("changing the password ends other sessions and keeps this one (AC-5)", async () => {
		const { username, password } = await seedSalon(db);
		const here = sessionCookie(await login(username, password));
		const elsewhere = sessionCookie(await login(username, password));

		const wrong = await app.request("/api/auth/password", {
			...postJson({
				currentPassword: "nope-nope",
				newPassword: "brand-new-pass",
			}),
			headers: { "content-type": "application/json", cookie: here },
		});
		expect(wrong.status).toBe(400);

		const res = await app.request("/api/auth/password", {
			...postJson({ currentPassword: password, newPassword: "brand-new-pass" }),
			headers: { "content-type": "application/json", cookie: here },
		});
		expect(res.status).toBe(204);

		expect((await me(here)).status).toBe(200);
		expect((await me(elsewhere)).status).toBe(401);
		expect((await login(username, password)).status).toBe(401);
		expect((await login(username, "brand-new-pass")).status).toBe(200);
	});

	test("five wrong passwords lock the username (AC-6)", async () => {
		const { username, password } = await seedSalon(db);
		for (let i = 0; i < 5; i++) {
			expect((await login(username, "nope-nope")).status).toBe(401);
		}
		const locked = await login(username, password);
		expect(locked.status).toBe(423);
	});

	test("no response carries a password hash (AC-7)", async () => {
		const { username, password } = await seedOwner(db);
		const res = await login(username, password);
		const text = await res.text();
		const meText = await (await me(sessionCookie(res))).text();
		for (const body of [text, meText]) {
			expect(body).not.toContain("$argon2");
			expect(body).not.toContain("passwordHash");
			expect(body).not.toContain(password);
		}
	});
});
