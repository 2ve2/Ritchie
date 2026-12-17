import { z } from "zod";

/** Sunday first, as the week is shown in Saudi Arabia. */
export const weekdays = [
	"sun",
	"mon",
	"tue",
	"wed",
	"thu",
	"fri",
	"sat",
] as const;
export type Weekday = (typeof weekdays)[number];

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM");

/** Open and close times; close may be past midnight (earlier than open). */
const dayHoursSchema = z
	.object({ open: time, close: time })
	.refine((d) => d.open !== d.close, {
		message: "open and close must differ",
	});

export const serviceSchema = z.object({
	name: z.string().trim().min(1).max(80),
	priceSar: z.number().min(0).max(100_000),
	durationMinutes: z.number().int().min(1).max(1440).nullable(),
	note: z.string().trim().max(200),
	/** At most this many bookings of this service at once; null = only the salon's limit (spec 005, FR-1). */
	maxAtOnce: z.number().int().min(1).max(50).nullable(),
});

/**
 * Per weekday: hours, `null` for closed. A missing day means the salon has
 * not said, and the assistant will not guess it.
 */
export const hoursSchema = z.partialRecord(
	z.enum(weekdays),
	dayHoursSchema.nullable(),
);

/** The salon's booking rules (spec 005, FR-1). */
export const bookingSettingsSchema = z.object({
	enabled: z.boolean(),
	/** Customers the salon takes at the same time. */
	capacity: z.number().int().min(1).max(50),
	/** How many days ahead a customer can book. */
	daysAhead: z.number().int().min(1).max(365),
	/** How many hours before the start a booking must be made. */
	noticeHours: z.number().int().min(0).max(72),
});

/** One reminder before each booking (spec 006, FR-1). */
export const remindersSettingsSchema = z.object({
	enabled: z.boolean(),
	/** How many hours before the start the reminder is sent. */
	hoursBefore: z.number().int().min(1).max(72),
});

/** Everything the salon owner sets for the assistant (spec 003, FR-1, FR-2, FR-7; spec 005, FR-1; spec 006, FR-1). */
export const assistantSettingsSchema = z.object({
	enabled: z.boolean(),
	services: z.array(serviceSchema).max(100),
	hours: hoursSchema,
	address: z.string().trim().max(300),
	mapUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(500)]),
	instructions: z.string().trim().max(4000),
	handoffHours: z.number().int().min(1).max(168),
	booking: bookingSettingsSchema,
	reminders: remindersSettingsSchema,
});

export type BookingSettings = z.infer<typeof bookingSettingsSchema>;
export type RemindersSettings = z.infer<typeof remindersSettingsSchema>;
export type Service = z.infer<typeof serviceSchema>;
export type AssistantSettings = z.infer<typeof assistantSettingsSchema>;

export const defaultAssistantSettings: AssistantSettings = {
	enabled: false,
	services: [],
	hours: {},
	address: "",
	mapUrl: "",
	instructions: "",
	handoffHours: 24,
	booking: { enabled: false, capacity: 1, daysAhead: 30, noticeHours: 2 },
	reminders: { enabled: false, hoursBefore: 24 },
};

/** This month's assistant usage (spec 003, FR-10, FR-11). */
export type Usage = { messages: number; conversations: number };
