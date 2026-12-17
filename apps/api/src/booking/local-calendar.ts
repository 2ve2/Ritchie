import {
	assistants,
	type BookingRow,
	bookings,
	type Db,
	salons,
} from "@ritchie/db";
import {
	addDays,
	type BookingAction,
	type BookingActor,
	defaultAssistantSettings,
	MAX_UPCOMING_BOOKINGS,
	platformInstant,
	type Service,
} from "@ritchie/shared";
import { and, asc, count, eq, gt, gte, lt, ne, sql } from "drizzle-orm";
import type { SalonEvents } from "../events.ts";
import {
	type Busy,
	checkStart,
	freeTimes,
	type Rules,
	sameService,
	type Wanted,
} from "./free-times.ts";
import type {
	Booking,
	BookingError,
	BookingProvider,
	Customer,
	Result,
} from "./provider.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

type Setup = { on: boolean; rules: Rules; services: Service[] };

const fail = (error: BookingError) => ({ ok: false, error }) as const;
const ok = <T>(value: T) => ({ ok: true, value }) as const;

/**
 * Ritchie's own calendar on Postgres (spec 005, NFR-1). Booking and moving
 * hold a per-salon advisory lock while they re-check the time, so two
 * customers never get the last place (FR-5).
 */
export class LocalCalendar implements BookingProvider {
	readonly #db: Db;
	readonly #events: SalonEvents | undefined;
	readonly #now: () => Date;

	constructor(
		db: Db,
		{
			events,
			now = () => new Date(),
		}: { events?: SalonEvents; now?: () => Date } = {},
	) {
		this.#db = db;
		this.#events = events;
		this.#now = now;
	}

	async freeTimes(
		salonId: string,
		serviceName: string,
		date: string,
	): Promise<Result<Date[]>> {
		const setup = await this.#setup(salonId);
		if (!setup.on) return fail("off");
		const wanted = findService(setup.services, serviceName);
		if (!wanted.ok) return wanted;
		const busy = await busyBetween(
			this.#db,
			salonId,
			platformInstant(date, "00:00"),
			platformInstant(addDays(date, 2), "00:00"),
		);
		return ok(freeTimes(setup.rules, wanted.value, busy, date, this.#now()));
	}

	async book(
		salonId: string,
		customer: Customer,
		serviceName: string,
		start: Date,
	): Promise<Result<Booking>> {
		const setup = await this.#setup(salonId);
		if (!setup.on) return fail("off");
		const wanted = findService(setup.services, serviceName);
		if (!wanted.ok) return wanted;
		const service = wanted.value;
		const now = this.#now();

		const result = await this.#db.transaction(async (tx) => {
			await lockSalon(tx, salonId);
			const [held] = await tx
				.select({ n: count() })
				.from(bookings)
				.where(
					and(upcomingOf(salonId, now), eq(bookings.customerJid, customer.jid)),
				);
			if ((held?.n ?? 0) >= MAX_UPCOMING_BOOKINGS) return fail("limit");

			const end = endOf(start, service.durationMinutes);
			const busy = await busyBetween(tx, salonId, start, end);
			const check = checkStart(setup.rules, service, busy, start, now);
			if (check !== "free") return fail(check);

			const [row] = await tx
				.insert(bookings)
				.values({
					salonId,
					conversationId: customer.conversationId,
					customerJid: customer.jid,
					customerName: customer.name,
					serviceName: service.name,
					durationMinutes: service.durationMinutes,
					priceSar: service.priceSar,
					startsAt: start,
					endsAt: end,
					createdAt: now,
				})
				.returning();
			return row ? ok(toBooking(row)) : fail("not_found");
		});
		if (result.ok) this.#publish(salonId, result.value, "booked", "customer");
		return result;
	}

	async move(
		salonId: string,
		bookingId: string,
		start: Date,
	): Promise<Result<Booking>> {
		const setup = await this.#setup(salonId);
		if (!setup.on) return fail("off");
		const now = this.#now();

		const result = await this.#db.transaction(async (tx) => {
			await lockSalon(tx, salonId);
			const [current] = await tx
				.select()
				.from(bookings)
				.where(and(upcomingOf(salonId, now), eq(bookings.id, bookingId)))
				.limit(1);
			if (!current) return fail("not_found");

			// The booking keeps its service; its limit follows the salon's current list.
			const listed = setup.services.find((s) =>
				sameService(s.name, current.serviceName),
			);
			const service: Wanted = {
				name: current.serviceName,
				durationMinutes: current.durationMinutes,
				maxAtOnce: listed?.maxAtOnce ?? null,
			};
			const end = endOf(start, service.durationMinutes);
			const busy = await busyBetween(tx, salonId, start, end, bookingId);
			const check = checkStart(setup.rules, service, busy, start, now);
			if (check !== "free") return fail(check);

			const [row] = await tx
				.update(bookings)
				// The new time gets its own reminder (spec 006, FR-4).
				.set({ startsAt: start, endsAt: end, movedAt: now, reminder: null })
				.where(eq(bookings.id, bookingId))
				.returning();
			return row ? ok(toBooking(row)) : fail("not_found");
		});
		if (result.ok) this.#publish(salonId, result.value, "moved", "customer");
		return result;
	}

	async cancel(
		salonId: string,
		bookingId: string,
		by: BookingActor,
	): Promise<Result<Booking>> {
		const [row] = await this.#db
			.update(bookings)
			.set({ status: "cancelled", cancelledBy: by })
			.where(and(upcomingOf(salonId, this.#now()), eq(bookings.id, bookingId)))
			.returning();
		if (!row) return fail("not_found");
		const booking = toBooking(row);
		this.#publish(salonId, booking, "cancelled", by);
		return ok(booking);
	}

	async upcoming(salonId: string, customerJid: string): Promise<Booking[]> {
		const rows = await this.#db
			.select()
			.from(bookings)
			.where(
				and(
					upcomingOf(salonId, this.#now()),
					eq(bookings.customerJid, customerJid),
				),
			)
			.orderBy(asc(bookings.startsAt));
		return rows.map(toBooking);
	}

	async list(salonId: string, from: Date, to: Date): Promise<Booking[]> {
		const rows = await this.#db
			.select()
			.from(bookings)
			.where(
				and(
					eq(bookings.salonId, salonId),
					gte(bookings.startsAt, from),
					lt(bookings.startsAt, to),
				),
			)
			.orderBy(asc(bookings.startsAt), asc(bookings.createdAt));
		return rows.map(toBooking);
	}

	/** The salon's booking permission, switch, rules, and services, in one query. */
	async #setup(salonId: string): Promise<Setup> {
		const [row] = await this.#db
			.select({
				permitted: salons.featureBooking,
				enabled: assistants.bookingEnabled,
				capacity: assistants.bookingCapacity,
				daysAhead: assistants.bookingDaysAhead,
				noticeHours: assistants.bookingNoticeHours,
				hours: assistants.hours,
				services: assistants.services,
			})
			.from(salons)
			.leftJoin(assistants, eq(assistants.salonId, salons.id))
			.where(eq(salons.id, salonId))
			.limit(1);
		const defaults = defaultAssistantSettings.booking;
		return {
			on: Boolean(row?.permitted && row.enabled),
			rules: {
				hours: row?.hours ?? {},
				capacity: row?.capacity ?? defaults.capacity,
				daysAhead: row?.daysAhead ?? defaults.daysAhead,
				noticeHours: row?.noticeHours ?? defaults.noticeHours,
			},
			services: row?.services ?? [],
		};
	}

	#publish(
		salonId: string,
		booking: Booking,
		action: BookingAction,
		by: BookingActor,
	): void {
		this.#events?.publish(salonId, {
			type: "booking",
			bookingId: booking.id,
			action,
			by,
			customer: booking.customerName ?? `+${booking.customerJid.split("@")[0]}`,
			serviceName: booking.serviceName,
			startsAt: booking.startsAt.toISOString(),
		});
	}
}

function findService(
	services: Service[],
	name: string,
): Result<Wanted & Pick<Service, "priceSar">> {
	const service = services.find((s) => sameService(s.name, name));
	if (!service) return fail("unknown_service");
	if (service.durationMinutes === null) return fail("not_bookable");
	return ok({ ...service, durationMinutes: service.durationMinutes });
}

/** Serialises booking writes per salon until the transaction ends. */
async function lockSalon(tx: Tx, salonId: string): Promise<void> {
	await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${salonId}))`);
}

/** Confirmed bookings of this salon that have not started yet. */
function upcomingOf(salonId: string, now: Date) {
	return and(
		eq(bookings.salonId, salonId),
		eq(bookings.status, "confirmed"),
		gt(bookings.startsAt, now),
	);
}

/** Confirmed bookings overlapping [from, to), optionally leaving one out. */
async function busyBetween(
	db: Db | Tx,
	salonId: string,
	from: Date,
	to: Date,
	exceptId?: string,
): Promise<Busy[]> {
	return db
		.select({
			startsAt: bookings.startsAt,
			endsAt: bookings.endsAt,
			serviceName: bookings.serviceName,
		})
		.from(bookings)
		.where(
			and(
				eq(bookings.salonId, salonId),
				eq(bookings.status, "confirmed"),
				lt(bookings.startsAt, to),
				gt(bookings.endsAt, from),
				exceptId ? ne(bookings.id, exceptId) : undefined,
			),
		);
}

function endOf(start: Date, minutes: number): Date {
	return new Date(start.getTime() + minutes * 60_000);
}

function toBooking(row: BookingRow): Booking {
	const {
		salonId: _salon,
		updatedAt: _updated,
		movedAt: _moved,
		...booking
	} = row;
	return booking;
}
