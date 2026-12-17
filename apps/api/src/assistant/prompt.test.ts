import { describe, expect, test } from "bun:test";
import { defaultAssistantSettings } from "@ritchie/shared";
import { buildSystemPrompt, toTurns } from "./prompt.ts";

describe("buildSystemPrompt", () => {
	test("includes the salon's information and the time in Riyadh", () => {
		const prompt = buildSystemPrompt({
			salonName: "صالون لمسة",
			now: new Date("2027-03-21T11:05:00Z"),
			settings: {
				...defaultAssistantSettings,
				services: [
					{
						name: "صبغة",
						priceSar: 250,
						durationMinutes: 90,
						maxAtOnce: null,
						note: "شعر قصير",
					},
					{
						name: "قص",
						priceSar: 80,
						durationMinutes: null,
						maxAtOnce: null,
						note: "",
					},
				],
				hours: {
					sun: { open: "10:00", close: "22:00" },
					fri: null,
					sat: { open: "16:00", close: "02:00" },
				},
				address: "الرياض، حي النرجس",
				mapUrl: "https://maps.app.goo.gl/abc",
				instructions: "نستقبل النساء فقط.",
			},
		});

		expect(prompt).toContain('"صالون لمسة"');
		expect(prompt).toContain("Sunday, 21 March 2027 at 14:05");
		expect(prompt).toContain("- صبغة: 250 SAR, about 90 minutes, شعر قصير");
		expect(prompt).toContain("- قص: 80 SAR");
		expect(prompt).toContain("- Sunday: 10:00–22:00");
		expect(prompt).toContain("- Friday: closed");
		expect(prompt).toContain("- Saturday: 16:00–02:00");
		expect(prompt).not.toContain("Monday");
		expect(prompt).toContain("الرياض، حي النرجس https://maps.app.goo.gl/abc");
		expect(prompt).toContain("نستقبل النساء فقط.");
	});

	test("says when the salon gave nothing", () => {
		const prompt = buildSystemPrompt({
			salonName: "x",
			now: new Date(),
			settings: defaultAssistantSettings,
		});
		expect(prompt).toContain("Services and prices:\n(none given)");
		expect(prompt).toContain("Working hours:\n(none given)");
		expect(prompt).toContain("Address: (none given)");
	});
});

describe("toTurns", () => {
	test("joins runs from the same side and starts with the customer", () => {
		expect(
			toTurns([
				{ author: "assistant", body: "old reply" },
				{ author: "customer", body: "السلام عليكم" },
				{ author: "customer", body: "بكم القص؟" },
				{ author: "assistant", body: "٨٠ ريال" },
				{ author: "salon", body: "ومعه سشوار مجاني" },
				{ author: "customer", body: "تمام" },
			]),
		).toEqual([
			{ role: "customer", text: "السلام عليكم\nبكم القص؟" },
			{ role: "assistant", text: "٨٠ ريال\nومعه سشوار مجاني" },
			{ role: "customer", text: "تمام" },
		]);
	});
});
