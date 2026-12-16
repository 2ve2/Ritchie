import { expect, test } from "bun:test";
import { conversationState } from "./conversations.ts";

const now = new Date("2027-03-10T12:00:00Z");
const later = new Date("2027-03-10T13:00:00Z");
const earlier = new Date("2027-03-10T11:00:00Z");

test("a conversation is the assistant's unless paused", () => {
	expect(
		conversationState({ pausedUntil: null, needsReplySince: null }, now),
	).toBe("assistant");
	expect(
		conversationState({ pausedUntil: earlier, needsReplySince: null }, now),
	).toBe("assistant");
});

test("paused is the salon's; paused after a handoff needs a reply", () => {
	expect(
		conversationState({ pausedUntil: later, needsReplySince: null }, now),
	).toBe("salon");
	expect(
		conversationState({ pausedUntil: later, needsReplySince: earlier }, now),
	).toBe("needs_reply");
});

test("a handoff nobody answered goes back to the assistant when the pause ends", () => {
	expect(
		conversationState({ pausedUntil: earlier, needsReplySince: earlier }, now),
	).toBe("assistant");
});
