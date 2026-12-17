/** A booking is confirmed when made and stays so until cancelled (spec 005). */
export const bookingStatuses = ["confirmed", "cancelled"] as const;
export type BookingStatus = (typeof bookingStatuses)[number];

/** Who changed a booking: the customer through the assistant, or the salon owner. */
export const bookingActors = ["customer", "salon"] as const;
export type BookingActor = (typeof bookingActors)[number];

export const bookingActions = ["booked", "moved", "cancelled"] as const;
export type BookingAction = (typeof bookingActions)[number];

/**
 * What became of a booking's reminder (spec 006): sent, or due but not sent
 * (WhatsApp disconnected, the send failed, or the monthly limit was reached).
 * Null until it is due.
 */
export const reminderStates = ["sent", "failed"] as const;
export type ReminderState = (typeof reminderStates)[number];

/** Start times fall on this step, in minutes (spec 005, FR-3). */
export const BOOKING_STEP_MINUTES = 15;

/** Upcoming bookings one customer may hold at one salon (spec 005, FR-7). */
export const MAX_UPCOMING_BOOKINGS = 3;

/** A booking as the salon dashboard sees it (spec 005, FR-9). Times are ISO instants. */
export type BookingDto = {
	id: string;
	conversationId: string | null;
	/** The customer's name, or number when there is no name. */
	customer: string;
	serviceName: string;
	durationMinutes: number;
	priceSar: number;
	startsAt: string;
	endsAt: string;
	status: BookingStatus;
	cancelledBy: BookingActor | null;
	reminder: ReminderState | null;
};
