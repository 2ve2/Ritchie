import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import type { WhatsAppEvent, WhatsAppState } from "@ritchie/shared";
import { createApp } from "../app.ts";
import { postJson, seedOwner, seedSalon, sessionCookie } from "../testing.ts";
import { noWhatsApp, type WhatsAppPort } from "../whatsapp/port.ts";

const db = await openTestDb();

/** A WhatsApp port that records calls and lets the test push events. */
function fakePort() {
	const calls: string[] = [];
	const listeners = new Set<(e: WhatsAppEvent) => void>();
	let state: WhatsAppState = { status: "not_linked", phone: null };
	const port: WhatsAppPort = {
		...noWhatsApp,
		state: () => state,
		subscribe: (_id, listener) => {
			listeners.add(listener);
			listener({ type: "status", ...state });
			return () => listeners.delete(listener);
		},
		link: (id) => {
			calls.push(`link ${id}`);
			state = { status: "linking", phone: null };
		},
		unlink: async (id) => {
			calls.push(`unlink ${id}`);
		},
		stop: (id) => {
			calls.push(`stop ${id}`);
		},
		resume: (id) => {
			calls.push(`resume ${id}`);
		},
	};
	const push = (event: WhatsAppEvent) => {
		for (const l of listeners) l(event);
	};
	return { port, calls, push, listeners };
}

describe.skipIf(!db)("WhatsApp routes", () => {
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

	test("a salon owner reads status, starts linking, and unlinks", async () => {
		const { port, calls } = fakePort();
		const app = createApp({ db, whatsapp: port });
		const { salon, username, password } = await seedSalon(db);
		const cookie = await login(app, username, password);
		const headers = { cookie };

		const before = await app.request("/api/salon/whatsapp", { headers });
		expect(await before.json()).toEqual({ status: "not_linked", phone: null });

		const link = await app.request("/api/salon/whatsapp/link", {
			method: "POST",
			headers,
		});
		expect(link.status).toBe(202);
		const unlink = await app.request("/api/salon/whatsapp/unlink", {
			method: "POST",
			headers,
		});
		expect(unlink.status).toBe(204);
		expect(calls).toEqual([`link ${salon.id}`, `unlink ${salon.id}`]);
	});

	test("events stream the current status, then QR codes as they come", async () => {
		const { port, push, listeners } = fakePort();
		const app = createApp({ db, whatsapp: port });
		const { username, password } = await seedSalon(db);
		const cookie = await login(app, username, password);

		const res = await app.request("/api/salon/whatsapp/events", {
			headers: { cookie },
		});
		expect(res.headers.get("content-type")).toContain("text/event-stream");
		const reader = res.body?.getReader();
		if (!reader) throw new Error("no body");
		const decoder = new TextDecoder();
		const read = async () => decoder.decode((await reader.read()).value);

		expect(await read()).toContain(
			'event: status\ndata: {"type":"status","status":"not_linked"',
		);
		push({ type: "qr", qr: "QR-1" });
		expect(await read()).toContain(
			'event: qr\ndata: {"type":"qr","qr":"QR-1"}',
		);

		await reader.cancel();
		await Bun.sleep(5);
		expect(listeners.size).toBe(0);
	});

	test("the owner sees WhatsApp status per salon and can unlink", async () => {
		const { port, calls } = fakePort();
		const app = createApp({ db, whatsapp: port });
		const owner = await seedOwner(db);
		const { salon } = await seedSalon(db);
		const cookie = await login(app, owner.username, owner.password);

		const list = (await (
			await app.request("/api/owner/salons", { headers: { cookie } })
		).json()) as { salons: { whatsapp: string }[] };
		expect(list.salons.map((s) => s.whatsapp)).toEqual(["not_linked"]);

		const one = (await (
			await app.request(`/api/owner/salons/${salon.id}`, {
				headers: { cookie },
			})
		).json()) as { whatsapp: WhatsAppState };
		expect(one.whatsapp).toEqual({ status: "not_linked", phone: null });

		const res = await app.request(
			`/api/owner/salons/${salon.id}/whatsapp/unlink`,
			{
				method: "POST",
				headers: { cookie },
			},
		);
		expect(res.status).toBe(204);
		expect(calls).toEqual([`unlink ${salon.id}`]);
	});

	test("suspending a salon stops WhatsApp; reactivating resumes it (AC-6)", async () => {
		const { port, calls } = fakePort();
		const app = createApp({ db, whatsapp: port });
		const owner = await seedOwner(db);
		const { salon } = await seedSalon(db);
		const cookie = await login(app, owner.username, owner.password);
		const patch = (body: object) =>
			app.request(`/api/owner/salons/${salon.id}`, {
				method: "PATCH",
				headers: { cookie, "content-type": "application/json" },
				body: JSON.stringify(body),
			});

		expect((await patch({ suspended: true })).status).toBe(200);
		expect((await patch({ suspended: false })).status).toBe(200);
		expect(calls).toEqual([`stop ${salon.id}`, `resume ${salon.id}`]);
	});

	test("salon WhatsApp routes are closed to the platform owner", async () => {
		const app = createApp({ db, whatsapp: fakePort().port });
		const owner = await seedOwner(db);
		const cookie = await login(app, owner.username, owner.password);
		const res = await app.request("/api/salon/whatsapp/link", {
			method: "POST",
			headers: { cookie },
		});
		expect(res.status).toBe(403);
	});
});
