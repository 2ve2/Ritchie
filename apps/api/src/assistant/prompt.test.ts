import { describe, expect, test } from "bun:test";
import { defaultAssistantSettings } from "@ritchie/shared";
import {
	buildSystemPrompt,
	toTurns,
	withoutRepeatedWelcome,
} from "./prompt.ts";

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

describe("withoutRepeatedWelcome", () => {
	const later = [
		{ role: "customer" as const, text: "كم سعر القص؟" },
		{ role: "assistant" as const, text: "80 ريال." },
		{ role: "customer" as const, text: "ابي احجز" },
	];

	test("cuts a welcome that opens a later reply", () => {
		expect(withoutRepeatedWelcome("أهلاً بك، أي يوم يناسبك؟", later)).toBe(
			"أي يوم يناسبك؟",
		);
		expect(withoutRepeatedWelcome("أهلا وسهلا! تم حجز موعدك.", later)).toBe(
			"تم حجز موعدك.",
		);
		expect(withoutRepeatedWelcome("Hi! Which day suits you?", later)).toBe(
			"Which day suits you?",
		);
	});

	test("keeps the first reply's welcome, a returned greeting, and a welcome inside the sentence", () => {
		const first = [{ role: "customer" as const, text: "مرحبا" }];
		expect(withoutRepeatedWelcome("أهلاً بك! كيف أساعدك؟", first)).toBe(
			"أهلاً بك! كيف أساعدك؟",
		);
		expect(withoutRepeatedWelcome("وعليكم السلام، 80 ريال.", later)).toBe(
			"وعليكم السلام، 80 ريال.",
		);
		expect(withoutRepeatedWelcome("أهلاً بك دائماً!", later)).toBe(
			"أهلاً بك دائماً!",
		);
		expect(withoutRepeatedWelcome("أهلاً بك!", later)).toBe("أهلاً بك!");
	});
});
