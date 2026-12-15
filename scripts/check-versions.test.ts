import { describe, expect, test } from "bun:test";
import { mismatches, parsePackageManager } from "./check-versions.ts";

describe("parsePackageManager", () => {
	test("reads the Bun version", () => {
		expect(parsePackageManager("bun@1.4.5")).toBe("1.4.5");
	});

	test.each([undefined, "npm@10.0.0", 42])("rejects %p", (value) => {
		expect(() => parsePackageManager(value)).toThrow("bun@<version>");
	});
});

describe("mismatches", () => {
	test("is empty when every pin agrees", () => {
		expect(
			mismatches([
				{ source: "a", version: "1.4.5" },
				{ source: "b", version: "1.4.5" },
			]),
		).toEqual([]);
	});

	test("names the pin that drifted", () => {
		expect(
			mismatches([
				{ source: "flake", version: "1.4.5" },
				{ source: "package.json", version: "1.3.13" },
			]),
		).toEqual(["package.json has Bun 1.3.13, but flake has 1.4.5"]);
	});
});
