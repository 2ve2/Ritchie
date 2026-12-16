import type { Db } from "@ritchie/db";
import { apiError } from "@ritchie/shared";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";
import {
	getConversation,
	giveBack,
	listConversations,
	takeOver,
} from "../assistant/conversations.ts";
import { getAssistantSettings } from "../assistant/settings.ts";
import type { AuthEnv } from "../auth/middleware.ts";
import type { SalonEvents } from "../events.ts";

const notFound = apiError("not_found", "Conversation not found.");

const idParam = validator("param", (value, c) => {
	const result = z.object({ id: z.uuid() }).safeParse(value);
	if (!result.success) return c.json(notFound, 404);
	return result.data;
});

/** `?needsReply=1` lists only conversations that need a reply. */
const listQuery = validator("query", (value): { needsReply?: string } =>
	value.needsReply === "1" ? { needsReply: "1" } : {},
);

/**
 * The salon's conversations (spec 004). Mounted under the salon routes, so
 * the session is a salon owner's, and every query is limited to that salon
 * (NFR-2): another salon's conversation id is simply not found.
 */
export function conversationRoutes({
	db,
	now,
	events,
}: {
	db: Db;
	now: () => Date;
	events: SalonEvents;
}) {
	const salonOf = (auth: AuthEnv["Variables"]["auth"]) => {
		if (!auth.salon) throw new Error("conversation route without a salon");
		return auth.salon.id;
	};

	return new Hono<AuthEnv>()
		.get("/", listQuery, async (c) => {
			const result = await listConversations(
				db,
				salonOf(c.get("auth")),
				now(),
				{ needsReplyOnly: c.req.valid("query").needsReply === "1" },
			);
			return c.json(result, 200);
		})
		.get("/:id", idParam, async (c) => {
			const result = await getConversation(
				db,
				salonOf(c.get("auth")),
				c.req.valid("param").id,
				now(),
			);
			if (!result) return c.json(notFound, 404);
			return c.json(result, 200);
		})
		.post("/:id/take-over", idParam, async (c) => {
			const salonId = salonOf(c.get("auth"));
			const { id } = c.req.valid("param");
			const { handoffHours } = await getAssistantSettings(db, salonId);
			if (!(await takeOver(db, salonId, id, now(), handoffHours))) {
				return c.json(notFound, 404);
			}
			events.publish(salonId, { type: "conversation", conversationId: id });
			return c.body(null, 204);
		})
		.post("/:id/give-back", idParam, async (c) => {
			const salonId = salonOf(c.get("auth"));
			const { id } = c.req.valid("param");
			if (!(await giveBack(db, salonId, id))) return c.json(notFound, 404);
			events.publish(salonId, { type: "conversation", conversationId: id });
			return c.body(null, 204);
		});
}
