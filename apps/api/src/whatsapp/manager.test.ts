import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	spyOn,
	test,
} from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeDb, messages, salons } from "@ritchie/db";
import { openTestDb, resetTestDb } from "@ritchie/db/testing";
import {
	type BaileysEventMap,
	DisconnectReason,
	type UserFacingSocketConfig,
} from "baileys";
import { eq } from "drizzle-orm";
import { seedSalon } from "../testing.ts";
import {
	NotConnectedError,
	type SocketLike,
	type WhatsAppEvent,
	WhatsAppManager,
} from "./manager.ts";
import { SalonStore } from "./salon-store.ts";

class FakeSocket implements SocketLike {
	readonly listeners = new Map<string, ((data: unknown) => void)[]>();
	user: { id: string } | undefined;
	ended = false;
	loggedOut = false;

	constructor(readonly config: UserFacingSocketConfig) {}

	ev = {
		on: <E extends keyof BaileysEventMap>(
			event: E,
			listener: (data: BaileysEventMap[E]) => void,
		) => {
			const list = this.listeners.get(event) ?? [];
			list.push(listener as (data: unknown) => void);
			this.listeners.set(event, list);
		},
	};

	emit<E extends keyof BaileysEventMap>(event: E, data: BaileysEventMap[E]) {
		for (const listener of this.listeners.get(event) ?? []) listener(data);
	}

	/**
	 * Simulates WhatsApp confirming a QR pairing. Like Baileys, it sets
	 * `creds.me` and leaves `creds.registered` false (that flag belongs to
	 * the pairing-code flow).
	 */
	pair(phone = "966500000099") {
		const id = `${phone}:3@s.whatsapp.net`;
		this.config.auth.creds.me = { id, name: "" };
		this.emit("creds.update", {});
		this.user = { id };
		this.emit("connection.update", { connection: "open" });
	}

	close(code: number) {
		this.emit("connection.update", {
			connection: "close",
			lastDisconnect: { error: boom(code), date: new Date() },
		});
	}

	end() {
		this.ended = true;
	}

	async logout() {
		this.loggedOut = true;
	}

	readonly presence: string[] = [];
	readonly sent: { jid: string; text: string }[] = [];

	async sendPresenceUpdate(type: "composing" | "paused", jid?: string) {
		this.presence.push(`${type} ${jid}`);
	}

	async sendMessage(jid: string, content: { text: string }) {
		this.sent.push({ jid, ...content });
		return { key: { id: `OUT${this.sent.length}` } };
	}
}

function boom(statusCode: number) {
	return Object.assign(new Error(`closed ${statusCode}`), {
		output: { statusCode },
	});
}

const db = await openTestDb();
const tick = (ms = 5) => Bun.sleep(ms);

/** Waits until `check` passes, for work the manager does in the background. */
async function eventually<T>(check: () => Promise<T>, timeoutMs = 5000) {
	const started = Date.now();
	for (;;) {
		try {
			return await check();
		} catch (error) {
			if (Date.now() - started > timeoutMs) throw error;
			await Bun.sleep(25);
		}
	}
}

describe.skipIf(!db)("WhatsAppManager", () => {
	if (!db) return;
	let dir: string;
	let sockets: FakeSocket[];
	let manager: WhatsAppManager;
	let events: WhatsAppEvent[];
	let slept: number[];

	const latest = () => {
		const socket = sockets.at(-1);
		if (!socket) throw new Error("no socket created");
		return socket;
	};

	beforeEach(async () => {
		await resetTestDb(db);
		dir = mkdtempSync(join(tmpdir(), "ritchie-wa-"));
		sockets = [];
		events = [];
		slept = [];
		manager = new WhatsAppManager({
			db,
			dataDir: dir,
			createSocket: (config) => {
				const socket = new FakeSocket(config);
				sockets.push(socket);
				return socket;
			},
			backoffMs: () => 1,
			sleep: async (ms) => {
				slept.push(ms);
			},
			random: () => 0.5,
		});
	});
	afterEach(() => {
		manager.shutdown();
		rmSync(dir, { recursive: true, force: true });
	});
	afterAll(() => closeDb(db));

	const linkedSalon = async () => {
		const { salon } = await seedSalon(db);
		manager.subscribe(salon.id, (e) => events.push(e));
		manager.link(salon.id);
		latest().emit("connection.update", { qr: "QR-1" });
		latest().pair();
		return salon;
	};

	test("linking shows QR codes, then connected with the phone number", async () => {
		const { salon } = await seedSalon(db);
		manager.subscribe(salon.id, (e) => events.push(e));
		expect(manager.state(salon.id).status).toBe("not_linked");

		manager.link(salon.id);
		latest().emit("connection.update", { qr: "QR-1" });
		latest().emit("connection.update", { qr: "QR-2" });
		expect(events.filter((e) => e.type === "qr")).toEqual([
			{ type: "qr", qr: "QR-1" },
			{ type: "qr", qr: "QR-2" },
		]);

		latest().pair("966500000099");
		expect(manager.state(salon.id)).toEqual({
			status: "connected",
			phone: "966500000099",
		});
	});

	test("an unscanned QR that times out returns to not linked", async () => {
		const { salon } = await seedSalon(db);
		manager.link(salon.id);
		latest().emit("connection.update", { qr: "QR-1" });
		latest().close(DisconnectReason.timedOut);
		expect(manager.state(salon.id).status).toBe("not_linked");
		expect(existsSync(SalonStore.path(dir, salon.id))).toBe(false);
	});

	test("restart required after pairing reconnects at once with the saved session", async () => {
		const salon = await linkedSalon();
		latest().close(DisconnectReason.restartRequired);
		await tick();
		expect(sockets).toHaveLength(2);
		expect(latest().config.auth.creds.me?.id).toBeDefined();
		latest().pair();
		expect(manager.state(salon.id).status).toBe("connected");
	});

	test("a dropped connection reconnects with backoff (FR-4)", async () => {
		const salon = await linkedSalon();
		latest().close(DisconnectReason.connectionLost);
		expect(manager.state(salon.id).status).toBe("disconnected");
		await tick();
		expect(sockets).toHaveLength(2);
		latest().pair();
		expect(manager.state(salon.id).status).toBe("connected");
	});

	test("logged out from the phone: disconnected and session deleted (AC-4)", async () => {
		const salon = await linkedSalon();
		latest().close(DisconnectReason.loggedOut);
		await tick();
		expect(manager.state(salon.id).status).toBe("disconnected");
		expect(existsSync(SalonStore.path(dir, salon.id))).toBe(false);
		expect(sockets).toHaveLength(1);
		expect(events.at(-1)).toEqual({
			type: "status",
			status: "disconnected",
			phone: null,
		});
	});

	test("a logged-out salon still shows disconnected after a restart, until relinked", async () => {
		const salon = await linkedSalon();
		latest().close(DisconnectReason.loggedOut);
		manager.shutdown();

		const restarted = new WhatsAppManager({
			db,
			dataDir: dir,
			createSocket: (config) => {
				const socket = new FakeSocket(config);
				sockets.push(socket);
				return socket;
			},
		});
		const before = sockets.length;
		await restarted.startAll();
		expect(sockets.length).toBe(before);
		expect(restarted.state(salon.id).status).toBe("disconnected");

		restarted.link(salon.id);
		await restarted.unlink(salon.id);
		restarted.shutdown();
		const again = new WhatsAppManager({ db, dataDir: dir });
		expect(again.state(salon.id).status).toBe("not_linked");
	});

	test("startAll reconnects linked active salons only (AC-2)", async () => {
		const salon = await linkedSalon();
		const suspended = await seedSalon(db, { username: "s2", suspended: true });
		SalonStore.open(dir, suspended.salon.id).close();
		manager.shutdown();

		const restarted = new WhatsAppManager({
			db,
			dataDir: dir,
			createSocket: (config) => {
				const socket = new FakeSocket(config);
				sockets.push(socket);
				return socket;
			},
		});
		const before = sockets.length;
		await restarted.startAll();
		expect(sockets.length - before).toBe(1);
		expect(latest().config.auth.creds.me?.id).toBeDefined();
		expect(restarted.state(salon.id).status).toBe("disconnected");
		latest().pair();
		expect(restarted.state(salon.id).status).toBe("connected");
		restarted.shutdown();
	});

	test("a damaged session file does not keep other salons offline", async () => {
		const damaged = await seedSalon(db, { username: "s2" });
		const healthy = await linkedSalon();
		manager.shutdown();
		writeFileSync(SalonStore.path(dir, damaged.salon.id), "not a database");
		const errors = spyOn(console, "error").mockImplementation(() => {});

		const restarted = new WhatsAppManager({
			db,
			dataDir: dir,
			createSocket: (config) => {
				const socket = new FakeSocket(config);
				sockets.push(socket);
				return socket;
			},
		});
		await restarted.startAll();
		errors.mockRestore();

		expect(restarted.state(damaged.salon.id).status).toBe("disconnected");
		latest().pair();
		expect(restarted.state(healthy.id).status).toBe("connected");
		restarted.shutdown();
	});

	test("private messages are stored once; groups are not (AC-3)", async () => {
		const salon = await linkedSalon();
		const customer = "966500000001@s.whatsapp.net";
		const upsert = (id: string, remoteJid: string) =>
			latest().emit("messages.upsert", {
				type: "notify",
				messages: [
					{
						key: { id, remoteJid, fromMe: false },
						message: { conversation: "مرحبا" },
						messageTimestamp: 1_798_761_600,
					},
				],
			});
		upsert("A", customer);
		upsert("A", customer);
		upsert("G", "1203630@g.us");
		await tick(200);

		const stored = await db
			.select()
			.from(messages)
			.where(eq(messages.salonId, salon.id));
		expect(stored.map((m) => m.waMessageId)).toEqual(["A"]);
	});

	test("the salon's phone messages and missed messages are stored and reported; our own echoes are not", async () => {
		const reported: { author: string; conversationId: string }[] = [];
		manager.shutdown();
		manager = new WhatsAppManager({
			db,
			dataDir: dir,
			createSocket: (config) => {
				const socket = new FakeSocket(config);
				sockets.push(socket);
				return socket;
			},
			onMessage: (event) => reported.push(event),
		});
		const salon = await linkedSalon();
		const customer = "966500000001@s.whatsapp.net";
		const upsert = (type: "notify" | "append", id: string, fromMe: boolean) =>
			latest().emit("messages.upsert", {
				type,
				messages: [
					{
						key: { id, remoteJid: customer, fromMe },
						message: { conversation: "نص" },
						messageTimestamp: 1_798_761_600,
					},
				],
			});
		upsert("notify", "CUSTOMER", false);
		upsert("notify", "SALON-PHONE", true);
		upsert("append", "MISSED", false); // arrived while the socket was down
		upsert("append", "OUR-ECHO", true); // Baileys echoing our own send
		upsert("notify", "CUSTOMER", false); // delivered twice

		await eventually(async () => {
			const stored = await db
				.select()
				.from(messages)
				.where(eq(messages.salonId, salon.id));
			expect(stored.map((m) => [m.waMessageId, m.author]).sort()).toEqual([
				["CUSTOMER", "customer"],
				["MISSED", "customer"],
				["SALON-PHONE", "salon"],
			]);
		});
		await eventually(async () =>
			expect(reported.map((e) => e.author).sort()).toEqual([
				"customer",
				"customer",
				"salon",
			]),
		);
		expect(new Set(reported.map((e) => e.conversationId)).size).toBe(1);
	});

	test("messages for a suspended salon close its connection and are not stored (FR-9)", async () => {
		const salon = await linkedSalon();
		await db
			.update(salons)
			.set({ suspended: true })
			.where(eq(salons.id, salon.id));
		latest().emit("messages.upsert", {
			type: "notify",
			messages: [
				{
					key: {
						id: "A",
						remoteJid: "966500000001@s.whatsapp.net",
						fromMe: false,
					},
					message: { conversation: "مرحبا" },
				},
			],
		});
		await tick(200);
		expect(await db.select().from(messages)).toEqual([]);
		expect(latest().ended).toBe(true);
		expect(manager.state(salon.id).status).toBe("disconnected");
		expect(existsSync(SalonStore.path(dir, salon.id))).toBe(true);
	});

	test("unlink logs out and deletes the session (FR-6)", async () => {
		const salon = await linkedSalon();
		const socket = latest();
		await manager.unlink(salon.id);
		expect(socket.loggedOut).toBe(true);
		expect(manager.state(salon.id).status).toBe("not_linked");
		expect(existsSync(SalonStore.path(dir, salon.id))).toBe(false);
	});

	test("send shows typing, waits inside the salon's range, and stores the reply", async () => {
		const salon = await linkedSalon();
		await db
			.update(salons)
			.set({ waMinDelayMs: 2000, waMaxDelayMs: 3000 })
			.where(eq(salons.id, salon.id));
		const customer = "966500000001@s.whatsapp.net";

		const id = await manager.send(salon.id, customer, "أهلاً بك");
		expect(id).toBe("OUT1");
		expect(latest().presence).toEqual([
			`composing ${customer}`,
			`paused ${customer}`,
		]);
		expect(latest().sent).toEqual([{ jid: customer, text: "أهلاً بك" }]);
		expect(slept).toEqual([2500]);

		const [stored] = await db
			.select()
			.from(messages)
			.where(eq(messages.salonId, salon.id));
		expect(stored).toMatchObject({
			direction: "out",
			author: "assistant",
			body: "أهلاً بك",
			waMessageId: "OUT1",
		});
	});

	test("new limits from the owner apply to the next send", async () => {
		const salon = await linkedSalon();
		await manager.send(salon.id, "c@s.whatsapp.net", "1");
		manager.setLimits(salon.id, {
			minDelayMs: 0,
			maxDelayMs: 0,
			maxPerMinute: 5,
		});
		await manager.send(salon.id, "c@s.whatsapp.net", "2");
		expect(slept).toEqual([2500, 0]);
	});

	test("a delivered reply counts as sent even if storing it fails", async () => {
		const salon = await linkedSalon();
		manager.setLimits(salon.id, {
			minDelayMs: 0,
			maxDelayMs: 0,
			maxPerMinute: 5,
		});
		// Storing fails: the salon row is gone, so the conversation insert breaks.
		await db.delete(salons).where(eq(salons.id, salon.id));
		const errors = spyOn(console, "error").mockImplementation(() => {});

		const id = await manager.send(salon.id, "c@s.whatsapp.net", "hi");
		const logged = errors.mock.calls.length;
		errors.mockRestore();

		expect(id).toBe("OUT1");
		expect(latest().sent).toHaveLength(1);
		expect(logged).toBe(1);
	});

	test("sending without a connection fails clearly", async () => {
		const { salon } = await seedSalon(db);
		await expect(
			manager.send(salon.id, "c@s.whatsapp.net", "hi"),
		).rejects.toBeInstanceOf(NotConnectedError);
	});

	test("stop then resume keeps the session (AC-6)", async () => {
		const salon = await linkedSalon();
		manager.stop(salon.id);
		expect(manager.state(salon.id).status).toBe("disconnected");
		manager.resume(salon.id);
		expect(sockets).toHaveLength(2);
		expect(latest().config.auth.creds.me?.id).toBeDefined();
	});
});
