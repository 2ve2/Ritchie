import { z } from "zod";
import { passwordSchema, usernameSchema } from "./auth.ts";
import { dateOnlySchema } from "./time.ts";

export const featuresSchema = z.object({
	booking: z.boolean(),
	reminders: z.boolean(),
	knowledgeFiles: z.boolean(),
});

/** `null` means unlimited. */
const limitSchema = z.number().int().min(0).nullable();

export const limitsSchema = z.object({
	monthlyMessages: limitSchema,
	monthlyConversations: limitSchema,
});

/** WhatsApp sending limits the platform owner sets per salon (spec 002, FR-8). */
export const sendLimitsSchema = z
	.object({
		minDelaySeconds: z.number().int().min(0).max(60),
		maxDelaySeconds: z.number().int().min(0).max(60),
		maxPerMinute: z.number().int().min(1).max(60),
	})
	.refine((l) => l.minDelaySeconds <= l.maxDelaySeconds, {
		message: "minimum delay must not exceed maximum delay",
		path: ["minDelaySeconds"],
	});

export const createSalonSchema = z.object({
	name: z.string().trim().min(1).max(100),
	username: usernameSchema,
	password: passwordSchema,
	/** `YYYY-MM-DD`; the subscription ends at the end of this day, Riyadh time. */
	subscriptionEndsOn: dateOnlySchema,
	features: featuresSchema,
	limits: limitsSchema,
});

export const updateSalonSchema = z
	.object({
		name: createSalonSchema.shape.name,
		subscriptionEndsOn: dateOnlySchema,
		features: featuresSchema.partial(),
		limits: limitsSchema.partial(),
		sendLimits: sendLimitsSchema,
		suspended: z.boolean(),
	})
	.partial();

export const resetPasswordSchema = z.object({ newPassword: passwordSchema });

export const salonStatuses = ["active", "suspended", "expired"] as const;
export type SalonStatus = (typeof salonStatuses)[number];

export type SalonDto = {
	id: string;
	name: string;
	ownerUsername: string;
	status: SalonStatus;
	subscriptionEndsOn: string;
	features: z.infer<typeof featuresSchema>;
	limits: z.infer<typeof limitsSchema>;
	sendLimits: z.infer<typeof sendLimitsSchema>;
	createdAt: string;
};

export type CreateSalonInput = z.infer<typeof createSalonSchema>;
export type UpdateSalonInput = z.infer<typeof updateSalonSchema>;
