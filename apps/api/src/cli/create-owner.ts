/**
 * Creates the platform owner account. Run once, on the server or locally:
 *
 *   bun run owner:create
 *   docker run -it --rm -e DATABASE_URL=… ritchie bun apps/api/src/cli/create-owner.ts
 */
import { closeDb, createDb } from "@ritchie/db";
import { MIN_PASSWORD_LENGTH } from "@ritchie/shared";
import { createOwner } from "../accounts/create-owner.ts";
import { loadEnv } from "../env.ts";

const env = loadEnv();
const db = createDb({
	url: env.DATABASE_URL,
	localProxy: env.NEON_LOCAL_PROXY,
});

// Piped input (for example on a server: printf "name\npass\npass\n" | …)
// is read line by line; a terminal gets a prompt and hidden password input.
const pipedLines = process.stdin.isTTY ? null : readLines();

try {
	const username = (await ask("Owner username: ")).trim();
	const password = await ask(
		`Password (at least ${MIN_PASSWORD_LENGTH} characters): `,
		{ hidden: true },
	);
	const confirm = await ask("Repeat password: ", { hidden: true });
	if (password !== confirm) fail("passwords do not match");

	const result = await createOwner(db, { username, password });
	if (result.ok) {
		console.log(`✓ platform owner "${result.username}" created`);
	} else if (result.reason === "owner_exists") {
		fail("a platform owner already exists");
	} else if (result.reason === "username_taken") {
		fail("that username is taken");
	} else {
		fail(result.problems.join("; "));
	}
} finally {
	await closeDb(db);
}

function fail(message: string): never {
	console.error(`✗ ${message}`);
	process.exit(1);
}

async function ask(question: string, { hidden = false } = {}): Promise<string> {
	if (pipedLines) {
		process.stdout.write(`${question}\n`);
		const next = await pipedLines.next();
		return next.done ? "" : next.value;
	}
	return hidden ? readHidden(question) : (prompt(question) ?? "");
}

async function* readLines(): AsyncGenerator<string> {
	let buffer = "";
	for await (const chunk of process.stdin) {
		buffer += String(chunk);
		let newline = buffer.indexOf("\n");
		while (newline !== -1) {
			yield buffer.slice(0, newline).replace(/\r$/, "");
			buffer = buffer.slice(newline + 1);
			newline = buffer.indexOf("\n");
		}
	}
	if (buffer !== "") yield buffer;
}

/** Reads a line from the terminal without echoing it. */
async function readHidden(question: string): Promise<string> {
	process.stdout.write(question);
	const stdin = process.stdin;
	stdin.setRawMode(true);
	stdin.resume();
	let value = "";
	try {
		for await (const chunk of stdin) {
			for (const char of String(chunk)) {
				if (char === "\r" || char === "\n") return value;
				if (char === "\u0003") fail("cancelled");
				if (char === "\u007f") value = value.slice(0, -1);
				else value += char;
			}
		}
		return value;
	} finally {
		stdin.setRawMode(false);
		stdin.pause();
		process.stdout.write("\n");
	}
}
