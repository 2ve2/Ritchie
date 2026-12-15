/**
 * Conventional Commit checker, shared by the local git hook and CI.
 *
 *   bun scripts/check-commit-msg.ts --file .git/COMMIT_EDITMSG   # commit-msg hook
 *   bun scripts/check-commit-msg.ts --range origin/main..HEAD    # CI, every commit in a PR
 *
 * `fixup!` and `squash!` commits pass the hook so they can be autosquashed
 * locally, but fail in `--range` mode so they never reach main.
 */

export const TYPES = [
	"feat",
	"fix",
	"docs",
	"style",
	"refactor",
	"perf",
	"test",
	"build",
	"ci",
	"chore",
	"revert",
] as const;

export const MAX_HEADER_LENGTH = 72;

const HEADER =
	/^(?<type>[a-z]+)(?:\((?<scope>[a-z0-9][a-z0-9-]*)\))?(?<breaking>!)?: (?<subject>.+)$/;
const AUTOSQUASH = /^(fixup|squash|amend)! /;

export type CheckOptions = { allowAutosquash: boolean };

/** First non-empty, non-comment line of a raw commit message. */
export function headerOf(message: string): string {
	for (const line of message.split("\n")) {
		if (line.startsWith("#")) continue;
		const trimmed = line.trimEnd();
		if (trimmed !== "") return trimmed;
	}
	return "";
}

/** Returns a list of problems; empty means the header is valid. */
export function checkHeader(header: string, options: CheckOptions): string[] {
	if (header === "") return ["commit message is empty"];

	if (AUTOSQUASH.test(header)) {
		return options.allowAutosquash
			? []
			: [
					"fixup!/squash!/amend! commits must be squashed before merge (git rebase -i --autosquash)",
				];
	}

	const problems: string[] = [];
	if (header.length > MAX_HEADER_LENGTH) {
		problems.push(
			`header is ${header.length} characters; the limit is ${MAX_HEADER_LENGTH}`,
		);
	}

	const match = HEADER.exec(header);
	if (!match?.groups) {
		problems.push(
			'header must look like "type(scope): subject", for example "fix(api): handle empty body"',
		);
		return problems;
	}

	const { type, subject } = match.groups;
	if (!TYPES.includes(type as (typeof TYPES)[number])) {
		problems.push(`unknown type "${type}"; use one of: ${TYPES.join(", ")}`);
	}
	if (subject !== undefined && /^[A-Z]/.test(subject)) {
		problems.push("subject must start with a lowercase letter");
	}
	if (subject?.endsWith(".")) {
		problems.push("subject must not end with a period");
	}
	return problems;
}

async function commitsInRange(
	range: string,
): Promise<{ sha: string; header: string }[]> {
	const proc = Bun.spawn(
		["git", "log", "--no-merges", "--format=%H%x00%s", range],
		{
			stdout: "pipe",
			stderr: "inherit",
		},
	);
	const out = await new Response(proc.stdout).text();
	if ((await proc.exited) !== 0)
		throw new Error(`git log failed for range ${range}`);
	return out
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => {
			const [sha = "", header = ""] = line.split("\0");
			return { sha, header };
		});
}

async function main(argv: string[]): Promise<number> {
	const [mode, value] = argv;

	if (mode === "--file" && value) {
		const problems = checkHeader(headerOf(await Bun.file(value).text()), {
			allowAutosquash: true,
		});
		for (const p of problems) console.error(`✗ ${p}`);
		return problems.length === 0 ? 0 : 1;
	}

	if (mode === "--range" && value) {
		let failed = 0;
		for (const { sha, header } of await commitsInRange(value)) {
			const problems = checkHeader(header, { allowAutosquash: false });
			if (problems.length === 0) continue;
			failed++;
			console.error(`✗ ${sha.slice(0, 7)} ${header}`);
			for (const p of problems) console.error(`    ${p}`);
		}
		if (failed === 0)
			console.log(`✓ all commits in ${value} follow Conventional Commits`);
		return failed === 0 ? 0 : 1;
	}

	console.error(
		"usage: check-commit-msg.ts --file <path> | --range <git-range>",
	);
	return 2;
}

if (import.meta.main) {
	process.exit(await main(Bun.argv.slice(2)));
}
