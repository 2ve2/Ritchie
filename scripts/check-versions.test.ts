import { describe, expect, test } from "bun:test";
import {
	mismatches,
	parseDockerfileBunVersion,
	parsePackageManager,
} from "./check-versions.ts";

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

describe("parseDockerfileBunVersion", () => {
	test("reads the ARG", () => {
		expect(
			parseDockerfileBunVersion(
				"# x\nARG BUN_VERSION=1.4.5\nFROM oven/bun:$BUN_VERSION\n",
			),
		).toBe("1.4.5");
	});

	test("fails without the ARG", () => {
		expect(() => parseDockerfileBunVersion("FROM oven/bun:1.4.5\n")).toThrow(
			"ARG BUN_VERSION",
		);
	});
});
