import {
	conversations,
	type Db,
	handoffs,
	messages,
	salons,
} from "@ritchie/db";
import type { HandoffReason, SalonEvent, WhatsAppState } from "@ritchie/shared";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { isSalonActive } from "../auth/session.ts";
import { bookingNotice } from "../booking/messages.ts";
import type { BookingProvider } from "../booking/provider.ts";
import { bookingTools } from "../booking/tools.ts";
import type { StoredMessageEvent } from "../whatsapp/manager.ts";
import type { GenerateReply } from "./gemini.ts";
import { buildSystemPrompt, toTurns } from "./prompt.ts";
import {
	answeredThisMonth,
	getAssistantSettings,
	monthlyUsage,
} from "./settings.ts";

const HOUR = 60 * 60 * 1000;

export type ResponderDeps = {
	db: Db;
	whatsapp: {
		state(salonId: string): WhatsAppState;
		send(salonId: string, jid: string, text: string): Promise<string>;
	};
	/** Null when no Gemini key is configured: the assistant never replies (FR-13). */
	generate: GenerateReply | null;
	now?: () => Date;
	/** How long the customer must pause before the assistant answers (FR-6). */
	quietMs?: number;
	/** Older unanswered messages are not answered (FR-8). */
	maxAgeMs?: number;
	/** Recent text messages sent to Gemini. */
	historySize?: number;
	/** Tells open dashboards about replies and handoffs (spec 004, FR-8, FR-9). */
	events?: { publish(salonId: string, event: SalonEvent): void };
	/** Where bookings live (spec 005). Without it the assistant hands booking off. */
	bookings?: BookingProvider | undefined;
};

/**
 * Answers customers on behalf of each salon (spec 003). It waits for the
 * customer to pause, checks whether the assistant may answer, asks Gemini,
 * and sends the reply through the WhatsApp sender.
 *
 * Timers live in memory and start only when a message arrives; the database
 * is read when one fires (NFR-1). Each conversation is handled on its own,
 * and a failure in one never reaches another (NFR-3).
 */
export class Responder {
	readonly #db: Db;
	readonly #whatsapp: ResponderDeps["whatsapp"];
	readonly #generate: GenerateReply | null;
	readonly #now: () => Date;
	readonly #quietMs: number;
	readonly #maxAgeMs: number;
	readonly #historySize: number;
	readonly #events: NonNullable<ResponderDeps["events"]>;
	readonly #bookings: BookingProvider | undefined;
	readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
	readonly #running = new Map<string, Promise<void>>();
	readonly #again = new Set<string>();

	constructor({
		db,
		whatsapp,
		generate,
		now = () => new Date(),
		quietMs = 4000,
		maxAgeMs = 24 * HOUR,
		historySize = 20,
		events = { publish: () => {} },
		bookings,
	}: ResponderDeps) {
		this.#events = events;
		this.#bookings = bookings;
		this.#db = db;
		this.#whatsapp = whatsapp;
		this.#generate = generate;
		this.#now = now;
		this.#quietMs = quietMs;
		this.#maxAgeMs = maxAgeMs;
		this.#historySize = historySize;
	}

	/** Called by the WhatsApp manager for each newly stored message. */
	onMessage(event: StoredMessageEvent): void {
		if (event.author === "salon") {
			this.#cancel(event.conversationId);
			void this.#pause(event)
				.then(() =>
					this.#events.publish(event.salonId, {
						type: "conversation",
						conversationId: event.conversationId,
					}),
				)
				.catch((error) =>
					logFailure("could not pause the conversation", event.salonId, error),
				);
			return;
		}
		this.#cancel(event.conversationId);
		this.#timers.set(
			event.conversationId,
			setTimeout(() => {
				this.#timers.delete(event.conversationId);
				this.#run(event.salonId, event.conversationId);
			}, this.#quietMs),
		);
	}

	/** Resolves once no reply is waiting or in progress. For tests and shutdown. */
	async idle(): Promise<void> {
		while (this.#timers.size > 0 || this.#running.size > 0) {
			await Promise.all([...this.#running.values()]);
			if (this.#timers.size > 0) await Bun.sleep(this.#quietMs);
		}
	}

	shutdown(): void {
		for (const timer of this.#timers.values()) clearTimeout(timer);
		this.#timers.clear();
	}

	#cancel(conversationId: string): void {
		clearTimeout(this.#timers.get(conversationId));
		this.#timers.delete(conversationId);
	}

	#run(salonId: string, conversationId: string): void {
		if (this.#running.has(conversationId)) {
			// A reply is being written; check again when it is done.
			this.#again.add(conversationId);
			return;
		}
		const run = this.#respond(salonId, conversationId)
			.catch((error) => logFailure("could not reply", salonId, error))
			.finally(() => {
				this.#running.delete(conversationId);
				if (this.#again.delete(conversationId))
					this.#run(salonId, conversationId);
			});
		this.#running.set(conversationId, run);
	}

	/**
	 * The salon wrote from its phone: stay silent here for its handoff hours
	 * (003 FR-7), and the conversation no longer needs a reply (004 FR-3).
	 */
	async #pause({ salonId, conversationId, sentAt }: StoredMessageEvent) {
		const { handoffHours } = await getAssistantSettings(this.#db, salonId);
		const until = new Date(sentAt.getTime() + handoffHours * HOUR);
		await this.#db
			.update(conversations)
			.set({
				pausedUntil: pauseAtLeast(until),
				needsReplySince: null,
				handoffReason: null,
			})
			.where(
				and(
					eq(conversations.id, conversationId),
					eq(conversations.salonId, salonId),
				),
			);
	}

	async #respond(salonId: string, conversationId: string): Promise<void> {
		const generate = this.#generate;
		if (!generate) return;
		if (this.#whatsapp.state(salonId).status !== "connected") return;

		const now = this.#now();
		const [row] = await this.#db
			.select({ salon: salons, conversation: conversations })
			.from(conversations)
			.innerJoin(salons, eq(salons.id, conversations.salonId))
			.where(
				and(
					eq(conversations.id, conversationId),
					eq(conversations.salonId, salonId),
				),
			)
			.limit(1);
		if (!row || !isSalonActive(row.salon, now)) return;
		if (isPaused(row.conversation.pausedUntil, now)) return;

		const settings = await getAssistantSettings(this.#db, salonId);
		if (!settings.enabled) return;

		// Text only (FR-9). The newest text must be the customer's, unanswered,
		// and recent (FR-8).
		const history = (
			await this.#db
				.select({
					author: messages.author,
					body: messages.body,
					sentAt: messages.sentAt,
				})
				.from(messages)
				.where(
					and(
						eq(messages.conversationId, conversationId),
						eq(messages.kind, "text"),
						isNotNull(messages.body),
					),
				)
				.orderBy(desc(messages.sentAt), desc(messages.createdAt))
				.limit(this.#historySize)
		).reverse();
		const last = history.at(-1);
		if (last?.author !== "customer") return;
		if (now.getTime() - last.sentAt.getTime() > this.#maxAgeMs) return;

		if (!(await this.#withinLimits(row.salon, conversationId, now))) return;

		const turns = toTurns(
			history.map((m) => ({ author: m.author, body: m.body ?? "" })),
		);
		const { customerJid, customerName } = row.conversation;

		// The assistant books itself only when the platform owner allowed it and
		// the salon turned it on (spec 005, FR-8); otherwise it hands off.
		const provider =
			row.salon.featureBooking && settings.booking.enabled
				? this.#bookings
				: undefined;
		const upcoming = provider
			? await provider.upcoming(salonId, customerJid)
			: [];
		const tools =
			provider &&
			bookingTools({
				provider,
				salonId,
				customer: { jid: customerJid, name: customerName, conversationId },
				upcoming,
			});
		const generated = await generate({
			system: buildSystemPrompt({
				salonName: row.salon.name,
				settings,
				now,
				booking: provider && { upcoming },
			}),
			turns,
			...(tools && { tools }),
		});
		// A booking changed but Gemini failed to write the reply: the customer
		// is still told, in fixed words (spec 005, NFR-4).
		const reply =
			generated ??
			(tools && tools.done.length > 0
				? { text: bookingNotice(tools.done), handoff: null }
				: null);
		if (!reply) return;

		// The salon may have stepped in while Gemini was writing.
		const [latest] = await this.#db
			.select({ pausedUntil: conversations.pausedUntil })
			.from(conversations)
			.where(eq(conversations.id, conversationId))
			.limit(1);
		if (isPaused(latest?.pausedUntil ?? null, this.#now())) return;

		if (reply.handoff) {
			// Marked before sending, so the salon is told even if the send fails.
			await this.#handOff(
				salonId,
				conversationId,
				reply.handoff,
				settings.handoffHours,
			);
			this.#events.publish(salonId, {
				type: "handoff",
				conversationId,
				customer: customerName ?? `+${customerJid.split("@")[0]}`,
				reason: reply.handoff,
			});
		}
		await this.#whatsapp.send(salonId, customerJid, reply.text);
		this.#events.publish(salonId, { type: "conversation", conversationId });
	}

	/**
	 * The conversation needs the salon (004 FR-1 to FR-4): the assistant stays
	 * silent for the handoff hours, and the handoff is logged for the count.
	 */
	async #handOff(
		salonId: string,
		conversationId: string,
		reason: HandoffReason,
		handoffHours: number,
	): Promise<void> {
		const now = this.#now();
		const until = new Date(now.getTime() + handoffHours * HOUR);
		await this.#db.transaction(async (tx) => {
			await tx
				.update(conversations)
				.set({
					pausedUntil: pauseAtLeast(until),
					needsReplySince: now,
					handoffReason: reason,
				})
				.where(
					and(
						eq(conversations.id, conversationId),
						eq(conversations.salonId, salonId),
					),
				);
			await tx
				.insert(handoffs)
				.values({ salonId, conversationId, reason, createdAt: now });
		});
	}

	/** Monthly limits (FR-10, FR-11, FR-12). A customer already answered this month adds no conversation. */
	async #withinLimits(
		salon: typeof salons.$inferSelect,
		conversationId: string,
		now: Date,
	): Promise<boolean> {
		const messageLimit = salon.monthlyMessageLimit;
		const conversationLimit = salon.monthlyConversationLimit;
		if (messageLimit === null && conversationLimit === null) return true;
		const usage = await monthlyUsage(this.#db, salon.id, now);
		if (messageLimit !== null && usage.messages >= messageLimit) return false;
		if (
			conversationLimit !== null &&
			usage.conversations >= conversationLimit
		) {
			return answeredThisMonth(this.#db, conversationId, now);
		}
		return true;
	}
}

/** Extends a pause to `until`, never shortens it. */
function pauseAtLeast(until: Date) {
	return sql`greatest(coalesce(${conversations.pausedUntil}, ${until}), ${until})`;
}

function isPaused(pausedUntil: Date | null, now: Date): boolean {
	return pausedUntil !== null && pausedUntil.getTime() > now.getTime();
}

/** One line, no message text or numbers (NFR-4). */
function logFailure(what: string, salonId: string, error: unknown) {
	console.error(
		`[assistant] ${what}`,
		{ salonId },
		error instanceof Error ? error.name : "error",
	);
}
