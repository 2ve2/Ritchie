import { existsSync } from "node:fs";
import { type Db, salons } from "@ritchie/db";
import type {
	WhatsAppEvent,
	WhatsAppState,
	WhatsAppStatus,
} from "@ritchie/shared";
import makeWASocket, {
	type BaileysEventMap,
	Browsers,
	DisconnectReason,
	jidNormalizedUser,
	makeCacheableSignalKeyStore,
	type UserFacingSocketConfig,
	type WAMessage,
} from "baileys";
import { and, eq, gt } from "drizzle-orm";
import { toInbound } from "./inbound.ts";
import { baileysLogger } from "./logger.ts";
import { SalonStore } from "./salon-store.ts";
import { salonIsActive, saveInbound, saveMessage } from "./save-inbound.ts";
import { type SendLimits, SendQueue } from "./send-queue.ts";

export type { WhatsAppEvent, WhatsAppState, WhatsAppStatus };

/** The parts of a Baileys socket the manager uses, so tests can fake it. */
export type SocketLike = {
	ev: {
		on<E extends keyof BaileysEventMap>(
			event: E,
			listener: (data: BaileysEventMap[E]) => void,
		): void;
	};
	user?: { id: string } | undefined;
	end(error: Error | undefined): unknown;
	logout(): Promise<void>;
	sendPresenceUpdate(type: "composing" | "paused", jid?: string): Promise<void>;
	sendMessage(
		jid: string,
		content: { text: string },
	): Promise<{ key: { id?: string | null } } | undefined>;
};

export type CreateSocket = (config: UserFacingSocketConfig) => SocketLike;

export type WhatsAppManagerDeps = {
	db: Db;
	dataDir: string;
	now?: () => Date;
	createSocket?: CreateSocket;
	/** Delay before reconnect attempt `n` (0-based). */
	backoffMs?: (attempt: number) => number;
	/** Pauses between sends; tests pass a virtual clock. */
	sleep?: (ms: number) => Promise<void>;
	random?: () => number;
	/** Called after a private-chat message is stored for the first time. */
	onMessage?: (event: StoredMessageEvent) => void;
};

export type StoredMessageEvent = {
	salonId: string;
	conversationId: string;
	author: "customer" | "salon";
	sentAt: Date;
};

export class NotConnectedError extends Error {
	constructor(salonId: string) {
		super(`WhatsApp is not connected for salon ${salonId}`);
	}
}

type Connection = {
	store: SalonStore;
	socket: SocketLike;
	qr: string | null;
	attempt: number;
	stopping: boolean;
	retry?: ReturnType<typeof setTimeout>;
};

const defaultBackoff = (attempt: number) =>
	Math.min(60_000, 1000 * 2 ** attempt);

/**
 * Owns one WhatsApp connection per salon (spec 002): linking by QR, staying
 * connected across drops, storing inbound private messages, and reporting
 * status to the dashboards. One salon's failure never touches another's.
 */
export class WhatsAppManager {
	readonly #db: Db;
	readonly #dataDir: string;
	readonly #now: () => Date;
	readonly #createSocket: CreateSocket;
	readonly #backoff: (attempt: number) => number;
	readonly #sleep: (ms: number) => Promise<void>;
	readonly #random: () => number;
	readonly #onMessage: (event: StoredMessageEvent) => void;
	readonly #queues = new Map<string, SendQueue>();
	readonly #limits = new Map<string, SendLimits>();
	readonly #connections = new Map<string, Connection>();
	readonly #states = new Map<string, WhatsAppState>();
	readonly #listeners = new Map<string, Set<(event: WhatsAppEvent) => void>>();

	constructor({
		db,
		dataDir,
		now = () => new Date(),
		createSocket = (config) => makeWASocket(config),
		backoffMs = defaultBackoff,
		sleep = (ms) => Bun.sleep(ms),
		random = Math.random,
		onMessage = () => {},
	}: WhatsAppManagerDeps) {
		this.#db = db;
		this.#dataDir = dataDir;
		this.#now = now;
		this.#createSocket = createSocket;
		this.#backoff = backoffMs;
		this.#sleep = sleep;
		this.#random = random;
		this.#onMessage = onMessage;
	}

	/**
	 * Current status. A salon with a session file but no live socket, or one
	 * logged out from the phone, is "disconnected".
	 */
	state(salonId: string): WhatsAppState {
		const known = this.#states.get(salonId);
		if (known) return known;
		const disconnected =
			this.#hasSession(salonId) ||
			SalonStore.wasLoggedOut(this.#dataDir, salonId);
		return {
			status: disconnected ? "disconnected" : "not_linked",
			phone: null,
		};
	}

	/** Listens for status and QR events; the current state is sent right away. */
	subscribe(salonId: string, listener: (event: WhatsAppEvent) => void) {
		const set = this.#listeners.get(salonId) ?? new Set();
		set.add(listener);
		this.#listeners.set(salonId, set);
		listener({ type: "status", ...this.state(salonId) });
		const qr = this.#connections.get(salonId)?.qr;
		if (qr) listener({ type: "qr", qr });
		return () => {
			set.delete(listener);
			if (set.size === 0) this.#listeners.delete(salonId);
		};
	}

	/** Reconnects every active salon that has a saved session. Run once at startup. */
	async startAll(): Promise<void> {
		const active = await this.#db
			.select({ id: salons.id })
			.from(salons)
			.where(
				and(
					eq(salons.suspended, false),
					gt(salons.subscriptionEndsAt, this.#now()),
				),
			);
		for (const { id } of active) {
			if (this.#hasSession(id)) this.#tryConnect(id);
		}
	}

	/** Starts linking a new number (FR-1). Replaces any previous session (FR-2). */
	link(salonId: string): void {
		const existing = this.#connections.get(salonId);
		if (existing && this.state(salonId).status === "linking") return;
		if (existing) this.#close(salonId);
		SalonStore.remove(this.#dataDir, salonId);
		this.#setState(salonId, { status: "linking", phone: null });
		this.#connect(salonId);
	}

	/** Connects a salon that has a saved session and no live socket, e.g. after reactivation. */
	resume(salonId: string): void {
		if (this.#connections.has(salonId) || !this.#hasSession(salonId)) return;
		this.#tryConnect(salonId);
	}

	/** Closes the connection but keeps the session, e.g. when a salon is suspended (FR-9). */
	stop(salonId: string): void {
		if (!this.#connections.has(salonId)) return;
		this.#close(salonId);
		this.#setState(salonId, { status: "disconnected", phone: null });
	}

	/** Logs the device out and deletes the session (FR-6). */
	async unlink(salonId: string): Promise<void> {
		const connection = this.#connections.get(salonId);
		if (connection && this.state(salonId).status === "connected") {
			connection.stopping = true;
			await connection.socket.logout().catch(() => {});
		}
		this.#close(salonId);
		SalonStore.remove(this.#dataDir, salonId);
		this.#setState(salonId, { status: "not_linked", phone: null });
	}

	/**
	 * Sends a text to a customer within the salon's limits (FR-8): queued,
	 * "typing…" during a random delay, at most N per minute. The sent message
	 * is stored in the conversation. Resolves with WhatsApp's message id once
	 * WhatsApp accepts it, even if storing it fails (that is logged).
	 */
	send(salonId: string, jid: string, text: string): Promise<string> {
		let queue = this.#queues.get(salonId);
		if (!queue) {
			queue = this.#createQueue(salonId);
			this.#queues.set(salonId, queue);
		}
		return queue.send(jid, text);
	}

	/** Called when the owner changes a salon's limits, so the next send uses them. */
	setLimits(salonId: string, limits: SendLimits): void {
		this.#limits.set(salonId, limits);
	}

	/** Closes every connection, keeping sessions. Run on server shutdown. */
	shutdown(): void {
		for (const salonId of [...this.#connections.keys()]) this.#close(salonId);
	}

	#createQueue(salonId: string): SendQueue {
		const live = () => {
			const connection = this.#connections.get(salonId);
			if (!connection || this.state(salonId).status !== "connected") {
				throw new NotConnectedError(salonId);
			}
			return connection;
		};
		return new SendQueue({
			now: this.#now,
			sleep: this.#sleep,
			random: this.#random,
			limits: () => this.#loadLimits(salonId),
			recentSends: (since) =>
				this.#connections.get(salonId)?.store.sendsSince(since) ?? [],
			recordSend: (at) => this.#connections.get(salonId)?.store.recordSend(at),
			typing: async (jid, on) => {
				await live().socket.sendPresenceUpdate(
					on ? "composing" : "paused",
					jid,
				);
			},
			sendText: async (jid, text) => {
				const sent = await live().socket.sendMessage(jid, { text });
				const id = sent?.key.id;
				if (!id) throw new Error("WhatsApp returned no message id");
				// The customer has the message now. A storage failure must not
				// turn it into a failed send: the caller could retry and send it
				// twice, and the per-minute count would miss it.
				await saveMessage(this.#db, salonId, {
					waMessageId: id,
					customerJid: jid,
					customerName: null,
					kind: "text",
					body: text,
					sentAt: this.#now(),
					author: "assistant",
				}).catch((error: unknown) => {
					console.error(
						"[whatsapp] sent a reply but could not store it",
						{ salonId },
						error instanceof Error ? error.message : error,
					);
				});
				return id;
			},
		});
	}

	async #loadLimits(salonId: string): Promise<SendLimits> {
		const cached = this.#limits.get(salonId);
		if (cached) return cached;
		const [row] = await this.#db
			.select({
				minDelayMs: salons.waMinDelayMs,
				maxDelayMs: salons.waMaxDelayMs,
				maxPerMinute: salons.waMaxPerMinute,
			})
			.from(salons)
			.where(eq(salons.id, salonId))
			.limit(1);
		if (!row) throw new Error(`salon ${salonId} not found`);
		this.#limits.set(salonId, row);
		return row;
	}

	#hasSession(salonId: string): boolean {
		return existsSync(SalonStore.path(this.#dataDir, salonId));
	}

	/**
	 * Connects one salon without letting its failure (a damaged or unreadable
	 * session file) reach the caller: other salons keep running, and a throw
	 * inside a retry timer would otherwise end the process (NFR-3).
	 */
	#tryConnect(salonId: string): void {
		try {
			this.#connect(salonId);
		} catch (error) {
			console.error(
				"[whatsapp] could not open the salon's session",
				{ salonId },
				error instanceof Error ? error.message : error,
			);
			this.#close(salonId);
			this.#setState(salonId, { status: "disconnected", phone: null });
		}
	}

	#connect(salonId: string): void {
		const store = SalonStore.open(this.#dataDir, salonId);
		const { state, saveCreds } = store.authState();
		const logger = baileysLogger({ salonId });
		const socket = this.#createSocket({
			auth: {
				creds: state.creds,
				keys: makeCacheableSignalKeyStore(state.keys, logger),
			},
			logger,
			browser: Browsers.ubuntu("Chrome"),
			// Keep the salon owner's phone receiving notifications.
			markOnlineOnConnect: false,
			// No full history; Baileys' default still syncs the small initial
			// history it needs for LID mappings. History arrives on a different
			// event (messaging-history.set) than messages.upsert, so none of it is stored.
			syncFullHistory: false,
			getMessage: async () => undefined,
		});
		const previous = this.#connections.get(salonId);
		this.#connections.set(salonId, {
			store,
			socket,
			qr: null,
			attempt: previous?.attempt ?? 0,
			stopping: false,
		});

		socket.ev.on("creds.update", () => saveCreds());
		socket.ev.on("connection.update", (update) =>
			this.#onConnectionUpdate(salonId, socket, update),
		);
		socket.ev.on("messages.upsert", ({ messages, type }) => {
			// "notify" is live. "append" brings messages that arrived while the
			// socket was down (spec 003, FR-8), but also echoes of what this
			// socket sent, so the salon's own messages are taken only live.
			const wanted =
				type === "notify" ? messages : messages.filter((m) => !m.key.fromMe);
			if (wanted.length > 0) void this.#onMessages(salonId, wanted);
		});
	}

	#onConnectionUpdate(
		salonId: string,
		socket: SocketLike,
		update: BaileysEventMap["connection.update"],
	): void {
		const connection = this.#connections.get(salonId);
		// Events from a socket we already replaced or closed.
		if (!connection || connection.socket !== socket || connection.stopping)
			return;

		if (update.qr) {
			connection.qr = update.qr;
			this.#setState(salonId, { status: "linking", phone: null });
			this.#emit(salonId, { type: "qr", qr: update.qr });
		}

		if (update.connection === "open") {
			connection.attempt = 0;
			connection.qr = null;
			const phone = socket.user?.id
				? (jidNormalizedUser(socket.user.id).split("@")[0] ?? null)
				: null;
			this.#setState(salonId, { status: "connected", phone });
			return;
		}

		if (update.connection !== "close") return;
		const code = statusCode(update.lastDisconnect?.error);
		const registered = connection.store.hasCreds();

		if (code === DisconnectReason.loggedOut) {
			// Logged out from the phone or by WhatsApp: the session is dead (FR-4).
			this.#close(salonId);
			SalonStore.remove(this.#dataDir, salonId);
			SalonStore.markLoggedOut(this.#dataDir, salonId);
			this.#setState(salonId, { status: "disconnected", phone: null });
			return;
		}
		if (code === DisconnectReason.connectionReplaced) {
			this.#close(salonId);
			this.#setState(salonId, { status: "disconnected", phone: null });
			return;
		}
		if (!registered && code === DisconnectReason.timedOut) {
			// Nobody scanned the QR in time.
			this.#close(salonId);
			SalonStore.remove(this.#dataDir, salonId);
			this.#setState(salonId, { status: "not_linked", phone: null });
			return;
		}

		// Temporary drop, or the restart WhatsApp asks for right after pairing.
		const delay =
			code === DisconnectReason.restartRequired
				? 0
				: this.#backoff(connection.attempt);
		connection.attempt += 1;
		connection.store.close();
		if (registered)
			this.#setState(salonId, {
				...this.state(salonId),
				status: "disconnected",
			});
		connection.retry = setTimeout(() => {
			const current = this.#connections.get(salonId);
			if (current !== connection || current.stopping) return;
			this.#tryConnect(salonId);
		}, delay);
	}

	async #onMessages(salonId: string, messages: WAMessage[]): Promise<void> {
		const now = this.#now();
		const inbound = messages
			.map((m) => toInbound(m, now))
			.filter((m) => m !== null);
		if (inbound.length === 0) return;

		try {
			// Expiry is checked here, when there is real traffic, not on a timer (FR-9).
			if (!(await salonIsActive(this.#db, salonId, now))) {
				this.stop(salonId);
				return;
			}
			for (const message of inbound) {
				const conversationId = await saveInbound(this.#db, salonId, message);
				if (!conversationId) continue;
				try {
					this.#onMessage({
						salonId,
						conversationId,
						author: message.author,
						sentAt: message.sentAt,
					});
				} catch (error) {
					console.error(
						"[whatsapp] message listener failed",
						{ salonId },
						error instanceof Error ? error.message : error,
					);
				}
			}
		} catch (error) {
			console.error(
				"[whatsapp] could not store inbound messages",
				{ salonId },
				error instanceof Error ? error.message : error,
			);
		}
	}

	#close(salonId: string): void {
		const connection = this.#connections.get(salonId);
		if (!connection) return;
		connection.stopping = true;
		clearTimeout(connection.retry);
		this.#connections.delete(salonId);
		try {
			connection.socket.end(undefined);
		} catch {}
		try {
			connection.store.close();
		} catch {}
	}

	#setState(salonId: string, state: WhatsAppState): void {
		this.#states.set(salonId, state);
		this.#emit(salonId, { type: "status", ...state });
	}

	#emit(salonId: string, event: WhatsAppEvent): void {
		for (const listener of this.#listeners.get(salonId) ?? []) listener(event);
	}
}

function statusCode(error: unknown): number | undefined {
	return (error as { output?: { statusCode?: number } } | undefined)?.output
		?.statusCode;
}
