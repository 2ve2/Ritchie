import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 8;

/** Lowercased before validation, so usernames are case-insensitive. */
export const usernameSchema = z
	.string()
	.trim()
	.toLowerCase()
	.min(3)
	.max(32)
	.regex(
		/^[a-z0-9][a-z0-9._-]*$/,
		"letters, digits, dot, dash, underscore; starts with a letter or digit",
	);

export const passwordSchema = z.string().min(MIN_PASSWORD_LENGTH).max(128);

export const userRoles = ["owner", "salon"] as const;
export type UserRole = (typeof userRoles)[number];
