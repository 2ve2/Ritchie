import { assistants, bookings, type Db, salons } from "@ritchie/db";
import type { ReminderState, WhatsAppState } from "@ritchie/shared";
import { and, eq, gt, isNull, type SQL } from "drizzle-orm";
import { withinMonthlyLimits } from "../assistant/settings.ts";
import type { SalonEvents } from "../events.ts";
import { reminderMessage } from "./messages.ts";

const HOUR = 60 * 60 * 1000;
/** A reminder sent late still needs this much time before the start (FR-7). */
const LATE_MARGIN_MS = HOUR;
/** setTimeout's longest delay; longer waits are chained. */
const MAX_TIMER_MS = 2 ** 31 - 1;

export type Timers = {
	set(run: () => void, ms: number): unknown;
	clear(handle: unknown): void;
};

const realTimers: Timers = {
	set: (run, ms) => setTimeout(run, ms),
	clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type RemindersDeps = {
	db: Db;
	whatsapp: {
		state(salonId: string): WhatsAppState;
		send(salonId: string, jid: string, text: string): Promise<string>;
	};
	/** Booking changes arrive here; the conversation page hears about sent reminders. */
	events?: SalonEvents;
	now?: () => Date;
	timers?: Timers;
	/**
	 * Reminders missed while the server was down wait this long after
	 * startup, so WhatsApp can reconnect first.
	 */
	catchUpDelayMs?: number;
};

/** Tells the scheduler that a salon's reminder settings, permissions, or state changed. */
export type ReminderPort = { salonChanged(salonId: string): void };
export const noReminders: ReminderPort = { salonChanged: () => {} };

type Candidate = {
	id: string;
	salonId: string;
	startsAt: Date;
	createdAt: Date;
	movedAt: Date | null;
	hoursBefore: number;
};

type Pending = { salonId: string; handle: unknown };

/**
 * Sends one WhatsApp reminder before each booking (spec 006). Timers live in
 * memory; the database is read at startup, when a booking or a salon's
 * settings change, and when a reminder is due (NFR-1). A reminder is claimed
 * in the database before it is sent, so it never goes out twice (NFR-2).
 */
export class Reminders implements ReminderPort {
	readonly #db: Db;
	readonly #whatsapp: RemindersDeps["whatsapp"];
	readonly #events: SalonEvents | undefined;
	readonly #now: () => Date;
	readonly #timers: Timers;
	readonly #catchUpDelayMs: number;
	readonly #pending = new Map<string, Pending>();
	readonly #work = new Set<Promise<void>>();
	readonly #unsubscribe: () => void;

	constructor({
		db,
		whatsapp,
		events,
		now = () => new Date(),
		timers = realTimers,
		catchUpDelayMs = 60_000,
	}: RemindersDeps) {
		this.#db = db;
		this.#whatsapp = whatsapp;
		this.#events = events;
		this.#now = now;
		this.#timers = timers;
		this.#catchUpDelayMs = catchUpDelayMs;
		this.#unsubscribe =
			events?.subscribeAll((salonId, event) => {
				if (event.type !== "booking") return;
				this.#drop(event.bookingId);
				if (event.action !== "cancelled") {
					this.#track(
						this.#load(
							and(
								eq(bookings.salonId, salonId),
								eq(bookings.id, event.bookingId),
							),
						),
					);
				}
			}) ?? (() => {});
	}

	/** Plans every reminder still to send. One query, at server startup (FR-7). */
	async start(): Promise<void> {
		const startup = this.#now().getTime() + this.#catchUpDelayMs;
		for (const candidate of await this.#candidates()) {
			this.#plan(candidate, startup);
		}
	}

	salonChanged(salonId: string): void {
		for (const [id, pending] of this.#pending) {
			if (pending.salonId === salonId) this.#drop(id);
		}
		this.#track(this.#load(eq(bookings.salonId, salonId)));
	}

	/** Resolves once no reload or send is in progress. For tests. */
	async idle(): Promise<void> {
		while (this.#work.size > 0) await Promise.all([...this.#work]);
	}

	/** Bookings with a reminder waiting, for tests. */
	pending(): string[] {
		return [...this.#pending.keys()];
	}

	shutdown(): void {
		this.#unsubscribe();
		for (const id of [...this.#pending.keys()]) this.#drop(id);
	}

	async #load(filter: SQL | undefined): Promise<void> {
		const earliest = this.#now().getTime();
		for (const candidate of await this.#candidates(filter)) {
			this.#plan(candidate, earliest);
		}
	}

	/**
	 * Arms the reminder at its due time, or at `earliest` if that has passed.
	 * Skips it when the booking was made or moved after the due time (FR-3), or
	 * when sending then leaves less than an hour before the start (FR-7).
	 */
	#plan(candidate: Candidate, earliest: number): void {
		const start = candidate.startsAt.getTime();
		const due = start - candidate.hoursBefore * HOUR;
		const since = (candidate.movedAt ?? candidate.createdAt).getTime();
		if (since >= due) return;
		const at = Math.max(due, earliest);
		if (start - at < LATE_MARGIN_MS) return;
		this.#arm(candidate, at);
	}

	#arm(candidate: Candidate, at: number): void {
		this.#drop(candidate.id);
		const wait = Math.min(
			Math.max(at - this.#now().getTime(), 0),
			MAX_TIMER_MS,
		);
		const handle = this.#timers.set(() => {
			this.#pending.delete(candidate.id);
			if (at > this.#now().getTime()) this.#arm(candidate, at);
			else this.#track(this.#send(candidate));
		}, wait);
		this.#pending.set(candidate.id, { salonId: candidate.salonId, handle });
	}

	#drop(bookingId: string): void {
		const pending = this.#pending.get(bookingId);
		if (!pending) return;
		this.#timers.clear(pending.handle);
		this.#pending.delete(bookingId);
	}

	#track(work: Promise<void>): void {
		const tracked = work
			.catch((error) =>
				console.error(
					"[reminders] failed",
					error instanceof Error ? error.name : "error",
				),
			)
			.finally(() => this.#work.delete(tracked));
		this.#work.add(tracked);
	}

	/** Confirmed upcoming bookings without a reminder, at salons that send reminders now (FR-2). */
	async #candidates(filter?: SQL): Promise<Candidate[]> {
		return this.#db
			.select({
				id: bookings.id,
				salonId: bookings.salonId,
				startsAt: bookings.startsAt,
				createdAt: bookings.createdAt,
				movedAt: bookings.movedAt,
				hoursBefore: assistants.remindersHoursBefore,
			})
			.from(bookings)
			.innerJoin(salons, eq(salons.id, bookings.salonId))
			.innerJoin(assistants, eq(assistants.salonId, bookings.salonId))
			.where(and(eligible(this.#now()), filter));
	}

	async #send(candidate: Candidate): Promise<void> {
		const now = this.#now();
		// Re-read: the booking, salon, or settings may have changed (FR-2, FR-4).
		const [row] = await this.#db
			.select({ booking: bookings, salon: salons })
			.from(bookings)
			.innerJoin(salons, eq(salons.id, bookings.salonId))
			.innerJoin(assistants, eq(assistants.salonId, bookings.salonId))
			.where(
				and(
					eligible(now),
					eq(bookings.id, candidate.id),
					eq(bookings.startsAt, candidate.startsAt),
				),
			)
			.limit(1);
		if (!row) return;
		const { booking, salon } = row;

		// Due but not sendable: marked, and not retried (FR-8).
		const sendable =
			this.#whatsapp.state(salon.id).status === "connected" &&
			(await withinMonthlyLimits(this.#db, salon, booking.conversationId, now));
		if (!(await this.#claim(booking.id, candidate.startsAt, sendable))) return;
		if (!sendable) return;

		try {
			await this.#whatsapp.send(
				salon.id,
				booking.customerJid,
				reminderMessage(salon.name, booking),
			);
		} catch (error) {
			await this.#db
				.update(bookings)
				.set({ reminder: "failed" })
				.where(eq(bookings.id, booking.id));
			throw error;
		}
		if (booking.conversationId) {
			this.#events?.publish(salon.id, {
				type: "conversation",
				conversationId: booking.conversationId,
			});
		}
	}

	/** Marks the reminder for this start time; false if another run got there first (NFR-2). */
	async #claim(id: string, startsAt: Date, sent: boolean): Promise<boolean> {
		const state: ReminderState = sent ? "sent" : "failed";
		const claimed = await this.#db
			.update(bookings)
			.set({ reminder: state })
			.where(
				and(
					eq(bookings.id, id),
					eq(bookings.status, "confirmed"),
					eq(bookings.startsAt, startsAt),
					isNull(bookings.reminder),
				),
			)
			.returning({ id: bookings.id });
		return claimed.length > 0;
	}
}

/** Bookings that still need a reminder, at salons allowed and set to send one (FR-2). */
function eligible(now: Date) {
	return and(
		eq(bookings.status, "confirmed"),
		isNull(bookings.reminder),
		gt(bookings.startsAt, now),
		eq(salons.featureBooking, true),
		eq(salons.featureReminders, true),
		eq(salons.suspended, false),
		gt(salons.subscriptionEndsAt, now),
		eq(assistants.remindersEnabled, true),
	);
}
