import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import {
	apiErrorSchema,
	type CreateSalonInput,
	type SalonDto,
} from "@ritchie/shared";
import { createApp } from "../app.ts";
import { postJson, seedOwner, seedSalon, sessionCookie } from "../testing.ts";
import { noWhatsApp } from "../whatsapp/port.ts";

const db = await openTestDb();

const newSalon: CreateSalonInput = {
	name: "صالون لمسة",
	username: "Lamsa",
	password: "lamsa-start-pass",
	subscriptionEndsOn: "2099-01-31",
	features: { booking: true, reminders: false, knowledgeFiles: true },
	limits: { monthlyMessages: 2000, monthlyConversations: null },
};

describe.skipIf(!db)("owner and salon API", () => {
	if (!db) return;
	let app: ReturnType<typeof createApp>;
	let owner: string;

	const login = async (username: string, password: string) =>
		sessionCookie(
			await app.request("/api/auth/login", postJson({ username, password })),
		);
	const call = (
		cookie: string,
		path: string,
		init: { method?: string; body?: unknown } = {},
	) =>
		app.request(path, {
			method: init.method ?? "GET",
			headers: { cookie, "content-type": "application/json" },
			...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
		});
	const salonOf = async (res: Response) =>
		((await res.json()) as { salon: SalonDto }).salon;

	beforeEach(async () => {
		await resetTestDb(db);
		app = createApp({ db });
		const seeded = await seedOwner(db);
		owner = await login(seeded.username, seeded.password);
	});
	afterAll(() => closeDb(db));

	test("owner creates a salon whose owner can log in and see it (AC-2)", async () => {
		const created = await call(owner, "/api/owner/salons", {
			method: "POST",
			body: newSalon,
		});
		expect(created.status).toBe(201);
		const salon = await salonOf(created);
		expect(salon).toMatchObject({
			name: "صالون لمسة",
			ownerUsername: "lamsa",
			status: "active",
			subscriptionEndsOn: "2099-01-31",
			features: newSalon.features,
			limits: newSalon.limits,
		});

		const salonOwner = await login("lamsa", newSalon.password);
		const mine = await salonOf(await call(salonOwner, "/api/salon"));
		expect(mine.id).toBe(salon.id);

		const list = (await (await call(owner, "/api/owner/salons")).json()) as {
			salons: SalonDto[];
		};
		expect(list.salons.map((s) => s.id)).toEqual([salon.id]);
	});

	test("usernames are unique across the platform", async () => {
		await call(owner, "/api/owner/salons", { method: "POST", body: newSalon });
		const again = await call(owner, "/api/owner/salons", {
			method: "POST",
			body: { ...newSalon, name: "another", username: "LAMSA" },
		});
		expect(again.status).toBe(409);
		const asOwnerName = await call(owner, "/api/owner/salons", {
			method: "POST",
			body: { ...newSalon, username: "owner" },
		});
		expect(asOwnerName.status).toBe(409);
	});

	test("invalid bodies are rejected with the field name", async () => {
		const res = await call(owner, "/api/owner/salons", {
			method: "POST",
			body: {
				...newSalon,
				subscriptionEndsOn: "2099-02-30",
				password: "short",
			},
		});
		expect(res.status).toBe(400);
		const message = apiErrorSchema.parse(await res.json()).error.message;
		expect(message).toContain("subscriptionEndsOn");
		expect(message).toContain("password");
	});

	test("edits apply only the given fields; suspending shows as suspended", async () => {
		const { salon } = await seedSalon(db);
		const res = await call(owner, `/api/owner/salons/${salon.id}`, {
			method: "PATCH",
			body: { suspended: true, features: { reminders: true } },
		});
		const updated = await salonOf(res);
		expect(updated.status).toBe("suspended");
		expect(updated.features).toEqual({
			booking: false,
			reminders: true,
			knowledgeFiles: false,
		});
		expect(updated.name).toBe(salon.name);

		const expired = await salonOf(
			await call(owner, `/api/owner/salons/${salon.id}`, {
				method: "PATCH",
				body: { suspended: false, subscriptionEndsOn: "2000-01-01" },
			}),
		);
		expect(expired.status).toBe("expired");
	});

	test("suspending stops the salon's WhatsApp; reactivating resumes it (AC-6)", async () => {
		const calls: string[] = [];
		app = createApp({
			db,
			whatsapp: {
				...noWhatsApp,
				stop: (id) => calls.push(`stop ${id}`),
				resume: (id) => calls.push(`resume ${id}`),
			},
			reminders: { salonChanged: (id) => calls.push(`reminders ${id}`) },
		});
		owner = await login("owner", "owner-password");
		const { salon } = await seedSalon(db);
		const patch = (body: unknown) =>
			call(owner, `/api/owner/salons/${salon.id}`, { method: "PATCH", body });

		await patch({ suspended: true });
		await patch({ suspended: false });
		await patch({ subscriptionEndsOn: "2000-01-01" });
		// Reminders follow permissions and subscription (spec 006, FR-2).
		expect(calls).toEqual([
			`stop ${salon.id}`,
			`reminders ${salon.id}`,
			`resume ${salon.id}`,
			`reminders ${salon.id}`,
			`stop ${salon.id}`,
			`reminders ${salon.id}`,
		]);
	});

	test("owner sets WhatsApp sending limits; the manager gets them at once", async () => {
		const limits: unknown[] = [];
		app = createApp({
			db,
			whatsapp: {
				...noWhatsApp,
				setLimits: (id, l) => limits.push({ id, ...l }),
			},
		});
		owner = await login("owner", "owner-password");
		const { salon } = await seedSalon(db);
		const path = `/api/owner/salons/${salon.id}`;

		const fresh = await salonOf(await call(owner, path));
		expect(fresh.sendLimits).toEqual({
			minDelaySeconds: 1,
			maxDelaySeconds: 4,
			maxPerMinute: 20,
		});

		const updated = await salonOf(
			await call(owner, path, {
				method: "PATCH",
				body: {
					sendLimits: {
						minDelaySeconds: 3,
						maxDelaySeconds: 8,
						maxPerMinute: 10,
					},
				},
			}),
		);
		expect(updated.sendLimits).toEqual({
			minDelaySeconds: 3,
			maxDelaySeconds: 8,
			maxPerMinute: 10,
		});
		expect(limits.at(-1)).toEqual({
			id: salon.id,
			minDelayMs: 3000,
			maxDelayMs: 8000,
			maxPerMinute: 10,
		});

		const bad = await call(owner, path, {
			method: "PATCH",
			body: {
				sendLimits: {
					minDelaySeconds: 9,
					maxDelaySeconds: 2,
					maxPerMinute: 10,
				},
			},
		});
		expect(bad.status).toBe(400);
	});

	test("password reset works and logs the salon owner out everywhere", async () => {
		const { salon, username, password } = await seedSalon(db);
		const salonOwner = await login(username, password);
		const res = await call(owner, `/api/owner/salons/${salon.id}/password`, {
			method: "POST",
			body: { newPassword: "fresh-password" },
		});
		expect(res.status).toBe(204);
		expect((await call(salonOwner, "/api/salon")).status).toBe(401);
		expect(await login(username, "fresh-password")).toContain(
			"ritchie_session=",
		);
	});

	test("unknown and malformed salon ids are 404", async () => {
		const unknown = "00000000-0000-4000-8000-000000000000";
		expect((await call(owner, `/api/owner/salons/${unknown}`)).status).toBe(
			404,
		);
		expect((await call(owner, "/api/owner/salons/not-a-uuid")).status).toBe(
			404,
		);
	});

	describe("isolation (AC-3)", () => {
		test("a salon owner cannot use owner routes", async () => {
			const { username, password } = await seedSalon(db);
			const salonOwner = await login(username, password);
			expect((await call(salonOwner, "/api/owner/salons")).status).toBe(403);
		});

		test("the platform owner has no salon home", async () => {
			expect((await call(owner, "/api/salon")).status).toBe(403);
		});

		test("a salon owner only ever sees their own salon", async () => {
			const a = await seedSalon(db, { username: "a", name: "A" });
			await seedSalon(db, { username: "b", name: "B" });
			const cookie = await login(a.username, a.password);
			expect((await salonOf(await call(cookie, "/api/salon"))).name).toBe("A");
		});
	});
});
