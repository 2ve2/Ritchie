/**
 * Fails when tool versions pinned in different places drift apart (NFR-1).
 *
 * Run inside `nix develop`, so `Bun.version` is the flake's Bun:
 *   bun scripts/check-versions.ts
 */

type Pin = { source: string; version: string };

export function parsePackageManager(value: unknown): string {
	if (typeof value !== "string" || !value.startsWith("bun@")) {
		throw new Error(
			`package.json packageManager must be "bun@<version>", got ${JSON.stringify(value)}`,
		);
	}
	return value.slice("bun@".length);
}

/** Reads `ARG BUN_VERSION=<version>` from a Dockerfile. */
export function parseDockerfileBunVersion(dockerfile: string): string {
	const match = /^ARG BUN_VERSION=(\S+)\s*$/m.exec(dockerfile);
	if (!match?.[1]) {
		throw new Error("Dockerfile must declare ARG BUN_VERSION=<version>");
	}
	return match[1];
}

export function mismatches(pins: Pin[]): string[] {
	const [first, ...rest] = pins;
	if (!first) return [];
	return rest
		.filter((pin) => pin.version !== first.version)
		.map(
			(pin) =>
				`${pin.source} has Bun ${pin.version}, but ${first.source} has ${first.version}`,
		);
}

if (import.meta.main) {
	const pkg = await Bun.file(
		new URL("../package.json", import.meta.url),
	).json();
	const pins: Pin[] = [
		{ source: "flake (running Bun)", version: Bun.version },
		{
			source: "package.json packageManager",
			version: parsePackageManager(pkg.packageManager),
		},
		{
			source: "Dockerfile BUN_VERSION",
			version: parseDockerfileBunVersion(
				await Bun.file(new URL("../Dockerfile", import.meta.url)).text(),
			),
		},
	];

	const problems = mismatches(pins);
	for (const p of problems) console.error(`✗ ${p}`);
	if (problems.length === 0)
		console.log(
			`✓ Bun ${Bun.version} everywhere (${pins.map((p) => p.source).join(", ")})`,
		);
	process.exit(problems.length === 0 ? 0 : 1);
}
