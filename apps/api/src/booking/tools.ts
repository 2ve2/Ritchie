/**
 * The booking functions Gemini may call while answering one customer
 * (spec 005, FR-4, FR-6). Every call is scoped to this salon and customer
 * (NFR-3): bookings are named by short refs (`b1`, `b2`) that map only to
 * this customer's own upcoming bookings.
 */

import {
	addDays,
	type BookingAction,
	dateOnlySchema,
	platformInstant,
	toPlatformDate,
	toPlatformTime,
	weekdayIndex,
} from "@ritchie/shared";
import type { FunctionDeclaration, Tools } from "../assistant/gemini.ts";
import type {
	Booking,
	BookingError,
	BookingProvider,
	Customer,
} from "./provider.ts";

/** How many days past an empty day `find_free_times` looks for the nearest free times. */
const LOOK_AHEAD_DAYS = 7;

const WEEKDAY_NAMES = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const;

export const weekdayName = (date: string) =>
	WEEKDAY_NAMES[weekdayIndex(date)] ?? "";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const string = (description: string) => ({ type: "string", description });

const declarations: FunctionDeclaration[] = [
	{
		name: "find_free_times",
		description:
			"Free start times for one service on one day. If the day has none, also returns the nearest day that has some.",
		parameters: {
			type: "object",
			properties: {
				service: string("The service name exactly as in the salon's list."),
				date: string("The day, YYYY-MM-DD."),
			},
			required: ["service", "date"],
		},
	},
	{
		name: "book",
		description:
			"Books the service at a start time the customer chose from find_free_times.",
		parameters: {
			type: "object",
			properties: {
				service: string("The service name exactly as in the salon's list."),
				date: string("The calendar date of the start, YYYY-MM-DD."),
				time: string("The start time, HH:MM, 24-hour."),
			},
			required: ["service", "date", "time"],
		},
	},
	{
		name: "move",
		description:
			"Moves one of the customer's upcoming bookings to a new free start time.",
		parameters: {
			type: "object",
			properties: {
				booking: string("The booking's ref, for example b1."),
				date: string("The calendar date of the new start, YYYY-MM-DD."),
				time: string("The new start time, HH:MM, 24-hour."),
			},
			required: ["booking", "date", "time"],
		},
	},
	{
		name: "cancel",
		description: "Cancels one of the customer's upcoming bookings.",
		parameters: {
			type: "object",
			properties: { booking: string("The booking's ref, for example b1.") },
			required: ["booking"],
		},
	},
];

/** What the model reads about one booking. */
export function describeBooking(booking: Booking, ref: string) {
	const date = toPlatformDate(booking.startsAt);
	return {
		ref,
		service: booking.serviceName,
		weekday: weekdayName(date),
		date,
		start: toPlatformTime(booking.startsAt),
		end: toPlatformTime(booking.endsAt),
		price_sar: booking.priceSar,
	};
}

const hints: Record<BookingError, string> = {
	off: "Booking is not available. Hand off with reason booking.",
	unknown_service:
		"No service by that name. Ask the customer which listed service they mean.",
	not_bookable:
		"This service cannot be booked here. Hand off with reason booking.",
	unavailable:
		"That time is outside the salon's hours or booking rules. Use find_free_times and offer a free time.",
	taken:
		"That time was just taken. Tell the customer and offer other free times (other_times when given, otherwise call find_free_times).",
	limit:
		"The customer already has the most upcoming bookings allowed. Hand off with reason booking.",
	not_found:
		"That booking is no longer upcoming. Check the customer's bookings again.",
};

const failure = (error: BookingError, extra: Record<string, unknown> = {}) => ({
	error,
	hint: hints[error],
	...extra,
});

/** A booking change a tool made while writing one reply. */
export type BookingChange = { action: BookingAction; booking: Booking };

/**
 * The tools for one reply. `upcoming` is the customer's bookings as listed
 * in the prompt, in the same order (b1 first). `done` collects what the
 * tools changed, so the customer can be told even if Gemini fails (NFR-4).
 */
export function bookingTools({
	provider,
	salonId,
	customer,
	upcoming,
}: {
	provider: BookingProvider;
	salonId: string;
	customer: Customer;
	upcoming: Booking[];
}): Tools & { done: BookingChange[] } {
	const done: BookingChange[] = [];
	const refs = new Map(upcoming.map((b, i) => [`b${i + 1}`, b.id]));
	const refOf = (id: string) => {
		for (const [ref, value] of refs) if (value === id) return ref;
		const ref = `b${refs.size + 1}`;
		refs.set(ref, id);
		return ref;
	};

	const times = async (service: string, date: string) => {
		const result = await provider.freeTimes(salonId, service, date);
		if (!result.ok) return result;
		return {
			ok: true as const,
			value: result.value.map((start) =>
				toPlatformDate(start) === date
					? toPlatformTime(start)
					: `${toPlatformDate(start)} ${toPlatformTime(start)}`,
			),
		};
	};

	const startOf = (args: Record<string, unknown>) => {
		const date = dateOnlySchema.safeParse(args.date);
		const time = typeof args.time === "string" ? args.time : "";
		if (!date.success || !TIME.test(time)) return null;
		return platformInstant(date.data, time);
	};

	const handlers: Record<
		string,
		(args: Record<string, unknown>) => Promise<Record<string, unknown>>
	> = {
		async find_free_times(args) {
			const service = String(args.service ?? "");
			const date = dateOnlySchema.safeParse(args.date);
			if (!date.success) return { error: "bad_date", hint: "Use YYYY-MM-DD." };
			const day = await times(service, date.data);
			if (!day.ok) return failure(day.error);
			const answer = {
				date: date.data,
				weekday: weekdayName(date.data),
				times: day.value,
			};
			if (day.value.length > 0) return answer;
			for (let i = 1; i <= LOOK_AHEAD_DAYS; i++) {
				const next = addDays(date.data, i);
				const later = await times(service, next);
				if (later.ok && later.value.length > 0) {
					return {
						...answer,
						nearest: {
							date: next,
							weekday: weekdayName(next),
							times: later.value,
						},
					};
				}
			}
			return answer;
		},

		async book(args) {
			const start = startOf(args);
			if (!start)
				return { error: "bad_time", hint: "Use YYYY-MM-DD and HH:MM." };
			const service = String(args.service ?? "");
			const result = await provider.book(salonId, customer, service, start);
			if (result.ok) {
				done.push({ action: "booked", booking: result.value });
				return {
					booked: describeBooking(result.value, refOf(result.value.id)),
				};
			}
			if (result.error !== "taken") return failure(result.error);
			const other = await times(service, toPlatformDate(start));
			return failure("taken", { other_times: other.ok ? other.value : [] });
		},

		async move(args) {
			const id = refs.get(String(args.booking ?? ""));
			if (!id) return failure("not_found");
			const start = startOf(args);
			if (!start)
				return { error: "bad_time", hint: "Use YYYY-MM-DD and HH:MM." };
			const result = await provider.move(salonId, id, start);
			if (!result.ok) return failure(result.error);
			done.push({ action: "moved", booking: result.value });
			return { moved: describeBooking(result.value, refOf(id)) };
		},

		async cancel(args) {
			const id = refs.get(String(args.booking ?? ""));
			if (!id) return failure("not_found");
			const result = await provider.cancel(salonId, id, "customer");
			if (!result.ok) return failure(result.error);
			done.push({ action: "cancelled", booking: result.value });
			return { cancelled: describeBooking(result.value, refOf(id)) };
		},
	};

	return {
		done,
		declarations,
		call: async (name, args) =>
			(await handlers[name]?.(args)) ?? { error: "unknown_function" },
	};
}
