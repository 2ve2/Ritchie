import type { UserFacingSocketConfig } from "baileys";

type ILogger = NonNullable<UserFacingSocketConfig["logger"]>;

const LEVELS = ["trace", "debug", "info", "warn", "error"] as const;
type Level = (typeof LEVELS)[number];

/** Phone numbers and LIDs are runs of digits; mask them before logging. */
const redact = (text: string) => text.replace(/\d{6,}/g, "•••");

/** The error text Baileys attaches, if any. Its other fields (message keys, sender, nodes) carry customer numbers. */
function errorText(obj: unknown): string {
	const err =
		obj instanceof Error
			? obj
			: obj && typeof obj === "object" && "err" in obj
				? obj.err
				: undefined;
	if (err instanceof Error) return redact(err.message);
	return typeof err === "string" ? redact(err) : "";
}

/**
 * Baileys expects a pino-style logger. This one prints warnings and errors
 * to the console with the salon id, and drops the rest: Baileys logs every
 * frame at debug, which would flood the server log. It keeps only the
 * message and error text, with numbers masked, so customer numbers never
 * reach the server log.
 */
export function baileysLogger(
	bindings: Record<string, unknown> = {},
	level: Level = "warn",
): ILogger {
	const enabled = (l: Level) => LEVELS.indexOf(l) >= LEVELS.indexOf(level);
	const log =
		(l: Level, out: (...args: unknown[]) => void) =>
		(obj: unknown, msg?: string) => {
			if (!enabled(l)) return;
			const text = typeof obj === "string" ? obj : (msg ?? "");
			const err = errorText(obj);
			out(`[whatsapp ${l}]`, bindings, redact(text), ...(err ? [err] : []));
		};
	return {
		level,
		child: (more: Record<string, unknown>) =>
			baileysLogger({ ...bindings, ...more }, level),
		trace: log("trace", console.debug),
		debug: log("debug", console.debug),
		info: log("info", console.info),
		warn: log("warn", console.warn),
		error: log("error", console.error),
	};
}
