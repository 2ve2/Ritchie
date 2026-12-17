/**
 * The one way the assistant and the dashboard reach bookings (spec 005,
 * NFR-1). Ritchie's own calendar (`LocalCalendar`) is the first
 * implementation; an outside booking system can be a second.
 */

import type {
	BookingActor,
	BookingStatus,
	ReminderState,
} from "@ritchie/shared";

export type Booking = {
	id: string;
	conversationId: string | null;
	customerJid: string;
	customerName: string | null;
	serviceName: string;
	durationMinutes: number;
	priceSar: number;
	startsAt: Date;
	endsAt: Date;
	status: BookingStatus;
	cancelledBy: BookingActor | null;
	/** The reminder for the current start time (spec 006). */
	reminder: ReminderState | null;
	createdAt: Date;
};

/**
 * Why a booking action did not happen.
 * - `off`: the salon lacks the permission or turned booking off.
 * - `unknown_service`: no service by that name.
 * - `not_bookable`: the service has no duration (FR-2).
 * - `unavailable`: the salon's hours or rules rule the time out.
 * - `taken`: other bookings fill the time (FR-5).
 * - `limit`: the customer already holds the most upcoming bookings (FR-7).
 * - `not_found`: no upcoming confirmed booking with that id at this salon.
 */
export type BookingError =
	| "off"
	| "unknown_service"
	| "not_bookable"
	| "unavailable"
	| "taken"
	| "limit"
	| "not_found";

export type Result<T> =
	{ ok: true; value: T } | { ok: false; error: BookingError };

export type Customer = {
	jid: string;
	name: string | null;
	conversationId: string | null;
};

export interface BookingProvider {
	/** Free starts for a service on a Riyadh business day (`YYYY-MM-DD`). */
	freeTimes(
		salonId: string,
		serviceName: string,
		date: string,
	): Promise<Result<Date[]>>;
	book(
		salonId: string,
		customer: Customer,
		serviceName: string,
		start: Date,
	): Promise<Result<Booking>>;
	/** Moves an upcoming booking; only customers move bookings (FR-6). */
	move(
		salonId: string,
		bookingId: string,
		start: Date,
	): Promise<Result<Booking>>;
	cancel(
		salonId: string,
		bookingId: string,
		by: BookingActor,
	): Promise<Result<Booking>>;
	/** The customer's confirmed bookings that have not started, earliest first. */
	upcoming(salonId: string, customerJid: string): Promise<Booking[]>;
	/** Every booking starting in [from, to), earliest first, cancelled included. */
	list(salonId: string, from: Date, to: Date): Promise<Booking[]>;
}
