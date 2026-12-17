import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import {
	type AssistantSettings,
	defaultAssistantSettings,
} from "@ritchie/shared";
import { createApp } from "../app.ts";
import { postJson, seedOwner, seedSalon, sessionCookie } from "../testing.ts";
import { saveMessage } from "../whatsapp/save-inbound.ts";

const db = await openTestDb();

const settings: AssistantSettings = {
	...defaultAssistantSettings,
	enabled: true,
	services: [
		{
			name: "قص",
			priceSar: 80,
			durationMinutes: null,
			maxAtOnce: null,
			note: "",
		},
	],
	hours: { sat: { open: "10:00", close: "22:00" } },
	address: "جدة",
};

describe.skipIf(!db)("assistant routes", () => {
	if (!db) return;
	afterAll(() => closeDb(db));
	beforeEach(() => resetTestDb(db));

	const login = async (
		app: ReturnType<typeof createApp>,
		username: string,
		password: string,
	) =>
		sessionCookie(
			await app.request("/api/auth/login", postJson({ username, password })),
		);
	const put = (
		app: ReturnType<typeof createApp>,
		cookie: string,
		body: unknown,
	) =>
		app.request("/api/salon/assistant", {
			method: "PUT",
			headers: { cookie, "content-type": "application/json" },
			body: JSON.stringify(body),
		});

	test("a salon owner reads the defaults, saves settings, and reads them back", async () => {
		const app = createApp({ db, assistantAvailable: true });
		const { username, password } = await seedSalon(db);
		const cookie = await login(app, username, password);

		const before = await app.request("/api/salon/assistant", {
			headers: { cookie },
		});
		expect(await before.json()).toEqual({
			assistant: defaultAssistantSettings,
			available: true,
		});

		expect((await put(app, cookie, settings)).status).toBe(200);
		const after = await app.request("/api/salon/assistant", {
			headers: { cookie },
		});
		expect(((await after.json()) as { assistant: unknown }).assistant).toEqual(
			settings,
		);
	});

	test("booking rules and service limits are saved and checked (spec 005, FR-1)", async () => {
		const app = createApp({ db });
		const { username, password } = await seedSalon(db);
		const cookie = await login(app, username, password);
		const withBooking: AssistantSettings = {
			...settings,
			services: [
				{
					name: "قص",
					priceSar: 80,
					durationMinutes: 45,
					maxAtOnce: 2,
					note: "",
				},
			],
			booking: { enabled: true, capacity: 3, daysAhead: 14, noticeHours: 0 },
		};
		expect((await put(app, cookie, withBooking)).status).toBe(200);
		const after = await app.request("/api/salon/assistant", {
			headers: { cookie },
		});
		expect(((await after.json()) as { assistant: unknown }).assistant).toEqual(
			withBooking,
		);
		for (const booking of [
			{ ...withBooking.booking, capacity: 0 },
			{ ...withBooking.booking, daysAhead: 366 },
			{ ...withBooking.booking, noticeHours: 73 },
		]) {
			expect((await put(app, cookie, { ...withBooking, booking })).status).toBe(
				400,
			);
		}
		expect(
			(
				await put(app, cookie, {
					...withBooking,
					services: [{ ...withBooking.services[0], maxAtOnce: 0 }],
				})
			).status,
		).toBe(400);
	});

	test("reminder settings are saved and checked, and pending reminders are replanned (spec 006, FR-1, FR-4)", async () => {
		const changed: string[] = [];
		const app = createApp({
			db,
			reminders: { salonChanged: (id) => changed.push(id) },
		});
		const { salon, username, password } = await seedSalon(db);
		const cookie = await login(app, username, password);
		const withReminders: AssistantSettings = {
			...settings,
			reminders: { enabled: true, hoursBefore: 3 },
		};
		expect((await put(app, cookie, withReminders)).status).toBe(200);
		expect(changed).toEqual([salon.id]);
		const after = await app.request("/api/salon/assistant", {
			headers: { cookie },
		});
		expect(((await after.json()) as { assistant: unknown }).assistant).toEqual(
			withReminders,
		);
		for (const hoursBefore of [0, 73]) {
			const res = await put(app, cookie, {
				...withReminders,
				reminders: { enabled: true, hoursBefore },
			});
			expect(res.status).toBe(400);
		}
		expect(changed).toHaveLength(1);
	});

	test("invalid settings are rejected and nothing is saved", async () => {
		const app = createApp({ db });
		const { username, password } = await seedSalon(db);
		const cookie = await login(app, username, password);

		const res = await put(app, cookie, { ...settings, handoffHours: 0 });
		expect(res.status).toBe(400);
		const read = await app.request("/api/salon/assistant", {
			headers: { cookie },
		});
		expect(await read.json()).toEqual({
			assistant: defaultAssistantSettings,
			available: false,
		});
	});

	test("the platform owner cannot use the salon's assistant routes", async () => {
		const app = createApp({ db });
		const owner = await seedOwner(db);
		const cookie = await login(app, owner.username, owner.password);
		expect((await put(app, cookie, settings)).status).toBe(403);
	});

	test("both dashboards get this month's usage", async () => {
		const app = createApp({ db });
		const owner = await seedOwner(db);
		const { salon, username, password } = await seedSalon(db);
		await saveMessage(db, salon.id, {
			waMessageId: "R1",
			customerJid: "966500000001@s.whatsapp.net",
			customerName: null,
			kind: "text",
			body: "أهلاً",
			sentAt: new Date(),
			author: "assistant",
		});

		const salonCookie = await login(app, username, password);
		const home = await app.request("/api/salon", {
			headers: { cookie: salonCookie },
		});
		expect(((await home.json()) as { usage: unknown }).usage).toEqual({
			messages: 1,
			conversations: 1,
		});

		const ownerCookie = await login(app, owner.username, owner.password);
		const list = await app.request("/api/owner/salons", {
			headers: { cookie: ownerCookie },
		});
		const { salons } = (await list.json()) as {
			salons: { usage: unknown }[];
		};
		expect(salons.map((s) => s.usage)).toEqual([
			{ messages: 1, conversations: 1 },
		]);
	});
});
