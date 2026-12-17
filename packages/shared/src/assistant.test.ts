import { describe, expect, test } from "bun:test";
import {
	assistantSettingsSchema,
	defaultAssistantSettings,
} from "./assistant.ts";

const valid = {
	...defaultAssistantSettings,
	enabled: true,
	services: [
		{
			name: "صبغة",
			priceSar: 250,
			durationMinutes: 90,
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
	instructions: "لا نستقبل رجال.",
};

describe("assistantSettingsSchema", () => {
	test("accepts a filled-in salon, closed days, and hours past midnight", () => {
		expect(assistantSettingsSchema.parse(valid)).toEqual(valid);
	});

	test("accepts the defaults", () => {
		expect(assistantSettingsSchema.parse(defaultAssistantSettings)).toEqual(
			defaultAssistantSettings,
		);
	});

	test.each([
		["a bad time", { hours: { sun: { open: "25:00", close: "22:00" } } }],
		[
			"equal open and close",
			{ hours: { sun: { open: "10:00", close: "10:00" } } },
		],
		["an unknown weekday", { hours: { xyz: null } }],
		["a non-https map link", { mapUrl: "http://maps.example.com" }],
		["handoff hours over a week", { handoffHours: 169 }],
		[
			"a negative price",
			{
				services: [
					{
						name: "x",
						priceSar: -1,
						durationMinutes: null,
						maxAtOnce: null,
						note: "",
					},
				],
			},
		],
		[
			"an empty service name",
			{
				services: [
					{
						name: " ",
						priceSar: 1,
						durationMinutes: null,
						maxAtOnce: null,
						note: "",
					},
				],
			},
		],
	])("rejects %s", (_label, change) => {
		expect(
			assistantSettingsSchema.safeParse({ ...valid, ...change }).success,
		).toBe(false);
	});
});
