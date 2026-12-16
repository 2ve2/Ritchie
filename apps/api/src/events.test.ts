import { expect, test } from "bun:test";
import { type SalonEvent, SalonEvents } from "./events.ts";

test("a salon hears only its own events, until it unsubscribes (NFR-3)", () => {
	const events = new SalonEvents();
	const a: SalonEvent[] = [];
	const b: SalonEvent[] = [];
	const stopA = events.subscribe("salon-a", (e) => a.push(e));
	events.subscribe("salon-b", (e) => b.push(e));

	events.publish("salon-a", { type: "conversation", conversationId: "c1" });
	stopA();
	events.publish("salon-a", { type: "conversation", conversationId: "c2" });

	expect(a).toEqual([{ type: "conversation", conversationId: "c1" }]);
	expect(b).toEqual([]);
});

test("one failing listener does not stop the others", () => {
	const events = new SalonEvents();
	const got: string[] = [];
	events.subscribe("s", () => {
		throw new Error("closed stream");
	});
	events.subscribe("s", (e) => got.push(e.conversationId));
	events.publish("s", { type: "conversation", conversationId: "c1" });
	expect(got).toEqual(["c1"]);
});
