import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { closeDb, conversations, handoffs } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import type {
	ConversationDto,
	ConversationSummaryDto,
	MessageDto,
} from "@ritchie/shared";
import { eq } from "drizzle-orm";
import { createApp } from "../app.ts";
import { SalonEvents } from "../events.ts";
import { postJson, seedOwner, seedSalon, sessionCookie } from "../testing.ts";
import { saveMessage } from "../whatsapp/save-inbound.ts";

const db = await openTestDb();
const HOUR = 60 * 60 * 1000;

describe.skipIf(!db)("conversation routes", () => {
	if (!db) return;
	afterAll(() => closeDb(db));
	beforeEach(() => resetTestDb(db));

	let n = 0;
	const message = (
		salonId: string,
		customer: string,
		author: "customer" | "assistant" | "salon",
		body: string,
		sentAt: Date,
		kind: "text" | "audio" = "text",
	) =>
		saveMessage(db, salonId, {
			waMessageId: `M${n++}`,
			customerJid: `${customer}@s.whatsapp.net`,
			customerName: author === "customer" ? `عميل ${customer.slice(-1)}` : null,
			kind,
			body,
			sentAt,
			author,
		});

	const login = async (
		app: ReturnType<typeof createApp>,
		username: string,
		password: string,
	) =>
		sessionCookie(
			await app.request("/api/auth/login", postJson({ username, password })),
		);

	const setup = async () => {
		const events = new SalonEvents();
		const app = createApp({ db, events });
		const { salon, username, password } = await seedSalon(db);
		const cookie = await login(app, username, password);
		const get = (path: string) =>
			app.request(`/api/salon${path}`, { headers: { cookie } });
		const post = (path: string) =>
			app.request(`/api/salon${path}`, { method: "POST", headers: { cookie } });
		return { app, events, salon, cookie, get, post };
	};

	test("the list is newest first, with the latest message, state, and needs-reply count (FR-6)", async () => {
		const { salon, get } = await setup();
		const t = Date.now();
		const older = await message(
			salon.id,
			"966500000001",
			"customer",
			"السلام",
			new Date(t - 3 * HOUR),
		);
		await message(
			salon.id,
			"966500000001",
			"assistant",
			"هلا",
			new Date(t - 3 * HOUR + 1000),
		);
		const newer = await message(
			salon.id,
			"966500000002",
			"customer",
			"ابي احجز",
			new Date(t - HOUR),
		);
		if (!older || !newer) throw new Error("not stored");
		await db
			.update(conversations)
			.set({
				pausedUntil: new Date(t + HOUR),
				needsReplySince: new Date(t - HOUR),
				handoffReason: "booking",
			})
			.where(eq(conversations.id, newer));

		const all = (await (await get("/conversations")).json()) as {
			conversations: ConversationSummaryDto[];
			needsReply: number;
		};
		expect(all.needsReply).toBe(1);
		expect(
			all.conversations.map((c) => [
				c.id,
				c.state,
				c.handoffReason,
				c.lastMessage?.author,
				c.lastMessage?.body,
				c.phone,
			]),
		).toEqual([
			[newer, "needs_reply", "booking", "customer", "ابي احجز", "966500000002"],
			[older, "assistant", null, "assistant", "هلا", "966500000001"],
		]);

		const filtered = (await (
			await get("/conversations?needsReply=1")
		).json()) as {
			conversations: ConversationSummaryDto[];
		};
		expect(filtered.conversations.map((c) => c.id)).toEqual([newer]);
	});

	test("a conversation shows its messages oldest first (FR-7)", async () => {
		const { salon, get } = await setup();
		const t = Date.now();
		const id = await message(
			salon.id,
			"966500000001",
			"customer",
			"السلام",
			new Date(t - 3000),
		);
		await message(
			salon.id,
			"966500000001",
			"assistant",
			"هلا",
			new Date(t - 2000),
		);
		await message(
			salon.id,
			"966500000001",
			"salon",
			"معك نورة",
			new Date(t - 1000),
		);
		await message(
			salon.id,
			"966500000001",
			"customer",
			"",
			new Date(t),
			"audio",
		);

		const res = (await (await get(`/conversations/${id}`)).json()) as {
			conversation: ConversationDto;
			messages: MessageDto[];
		};
		expect(res.conversation.customerName).toBe("عميل 1");
		expect(res.messages.map((m) => [m.author, m.kind, m.body])).toEqual([
			["customer", "text", "السلام"],
			["assistant", "text", "هلا"],
			["salon", "text", "معك نورة"],
			["customer", "audio", ""],
		]);
	});

	test("another salon's conversation is not found; the platform owner has no access (NFR-2)", async () => {
		const { app, get, post } = await setup();
		const other = await seedSalon(db, { username: "other" });
		const theirs = await message(
			other.salon.id,
			"966500000009",
			"customer",
			"سر",
			new Date(),
		);

		expect((await get(`/conversations/${theirs}`)).status).toBe(404);
		expect((await post(`/conversations/${theirs}/give-back`)).status).toBe(404);
		expect((await get("/conversations/not-a-uuid")).status).toBe(404);

		const owner = await seedOwner(db);
		const ownerCookie = await login(app, owner.username, owner.password);
		const res = await app.request(`/api/salon/conversations/${theirs}`, {
			headers: { cookie: ownerCookie },
		});
		expect(res.status).toBe(403);
	});

	test("take over and give back change the state and tell open dashboards (FR-4, FR-5)", async () => {
		const { salon, events, get, post } = await setup();
		const heard: unknown[] = [];
		events.subscribe(salon.id, (e) => heard.push(e));
		const id = await message(
			salon.id,
			"966500000001",
			"customer",
			"؟",
			new Date(),
		);
		const state = async () =>
			(
				(await (await get(`/conversations/${id}`)).json()) as {
					conversation: ConversationDto;
				}
			).conversation.state;

		expect(await state()).toBe("assistant");
		expect((await post(`/conversations/${id}/take-over`)).status).toBe(204);
		expect(await state()).toBe("salon");
		expect((await post(`/conversations/${id}/give-back`)).status).toBe(204);
		expect(await state()).toBe("assistant");
		expect(heard).toEqual([
			{ type: "conversation", conversationId: id },
			{ type: "conversation", conversationId: id },
		]);
	});

	test("the event stream carries this salon's events only (FR-8, NFR-3)", async () => {
		const { salon, events, get } = await setup();
		const res = await get("/events");
		expect(res.headers.get("content-type")).toContain("text/event-stream");
		const reader = res.body?.getReader();
		if (!reader) throw new Error("no body");
		const decoder = new TextDecoder();

		events.publish("another-salon", {
			type: "conversation",
			conversationId: "x",
		});
		events.publish(salon.id, {
			type: "handoff",
			conversationId: "c1",
			customer: "نورة",
			reason: "complaint",
		});
		const chunk = decoder.decode((await reader.read()).value);
		expect(chunk).toContain("event: handoff");
		expect(chunk).toContain('"customer":"نورة"');
		expect(chunk).not.toContain('"conversationId":"x"');
		await reader.cancel();
	});

	test("the platform owner sees handoffs this month per salon, not messages (FR-10)", async () => {
		const { app, salon } = await setup();
		const id = await message(
			salon.id,
			"966500000001",
			"customer",
			"؟",
			new Date(),
		);
		if (!id) throw new Error("not stored");
		await db.insert(handoffs).values([
			{ salonId: salon.id, conversationId: id, reason: "booking" },
			{ salonId: salon.id, conversationId: id, reason: "complaint" },
		]);
		const owner = await seedOwner(db);
		const cookie = await login(app, owner.username, owner.password);
		const list = (await (
			await app.request("/api/owner/salons", { headers: { cookie } })
		).json()) as { salons: { handoffs: number }[] };
		expect(list.salons.map((s) => s.handoffs)).toEqual([2]);
	});
});
