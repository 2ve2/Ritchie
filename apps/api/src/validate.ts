import { apiError } from "@ritchie/shared";
import { validator } from "hono/validator";
import type { z } from "zod";

/** Validates the JSON body with a Zod schema; 400 with the shared error shape on failure. */
export function jsonBody<T extends z.ZodType>(schema: T) {
	return validator("json", (value, c) => {
		const result = schema.safeParse(value);
		if (!result.success) {
			return c.json(
				apiError(
					"invalid_body",
					result.error.issues
						.map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
						.join("; "),
				),
				400,
			);
		}
		return result.data as z.infer<T>;
	});
}
