/** A booking is confirmed when made and stays so until cancelled (spec 005). */
export const bookingStatuses = ["confirmed", "cancelled"] as const;
export type BookingStatus = (typeof bookingStatuses)[number];

/** Who changed a booking: the customer through the assistant, or the salon owner. */
export const bookingActors = ["customer", "salon"] as const;
export type BookingActor = (typeof bookingActors)[number];

export const bookingActions = ["booked", "moved", "cancelled"] as const;
export type BookingAction = (typeof bookingActions)[number];

/** Start times fall on this step, in minutes (spec 005, FR-3). */
export const BOOKING_STEP_MINUTES = 15;

/** Upcoming bookings one customer may hold at one salon (spec 005, FR-7). */
export const MAX_UPCOMING_BOOKINGS = 3;
