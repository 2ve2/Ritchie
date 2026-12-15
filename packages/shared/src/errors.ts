import { z } from "zod";

/** Every API error response has this shape, so the web app handles errors one way. */
export const apiErrorSchema = z.object({
	error: z.object({
		/** Stable, machine-readable, snake_case. Safe to switch on. */
		code: z.string(),
		/** Human-readable. Never contains internal details. */
		message: z.string(),
	}),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export function apiError(code: string, message: string): ApiError {
	return { error: { code, message } };
}
