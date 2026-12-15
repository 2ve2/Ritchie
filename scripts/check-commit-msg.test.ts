import { describe, expect, test } from "bun:test";
import {
	checkHeader,
	headerOf,
	MAX_HEADER_LENGTH,
} from "./check-commit-msg.ts";

const hook = { allowAutosquash: true };
const ci = { allowAutosquash: false };

describe("checkHeader accepts", () => {
	test.each([
		"fix(api): handle empty body",
		"feat: add salon accounts",
		"feat(web)!: drop legacy status page",
		"docs(specs): add 000-foundation spec",
		"build(nix): add flake dev shell",
		"ci: run checks through the flake",
		"revert: feat(api): add salon accounts",
		`chore: ${"x".repeat(MAX_HEADER_LENGTH - "chore: ".length)}`,
	])("%s", (header) => {
		expect(checkHeader(header, ci)).toEqual([]);
	});
});

describe("checkHeader rejects", () => {
	test.each([
		["fixed stuff", "type(scope): subject"],
		["feature: add salons", 'unknown type "feature"'],
		["Fix(api): handle empty body", "type(scope): subject"],
		["fix(API): handle empty body", "type(scope): subject"],
		["fix(api):handle empty body", "type(scope): subject"],
		["fix(api): Handle empty body", "lowercase"],
		["fix(api): handle empty body.", "period"],
		[`chore: ${"x".repeat(MAX_HEADER_LENGTH)}`, "the limit is"],
		["", "empty"],
	])("%s", (header, expected) => {
		const problems = checkHeader(header, ci);
		expect(problems.join("\n")).toContain(expected);
	});
});

describe("autosquash commits", () => {
	test("pass the local hook", () => {
		expect(checkHeader("fixup! fix(api): handle empty body", hook)).toEqual([]);
	});

	test("fail in CI", () => {
		expect(
			checkHeader("fixup! fix(api): handle empty body", ci).join(),
		).toContain("squashed");
	});
});

describe("headerOf", () => {
	test("skips comments and blank lines", () => {
		expect(
			headerOf("\n# Please enter the commit message\n\nfeat: add x\n\nbody\n"),
		).toBe("feat: add x");
	});

	test("returns empty for a comment-only message", () => {
		expect(headerOf("# nothing here\n")).toBe("");
	});
});
