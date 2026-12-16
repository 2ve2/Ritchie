import { z } from "zod";

const envSchema = z.object({
	DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
	NEON_LOCAL_PROXY: z.string().min(1).optional(),
	PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
	/** Per-salon WhatsApp session files (spec 002). A Docker volume in production. */
	WHATSAPP_DATA_DIR: z.string().min(1).default("./data/whatsapp"),
	/** One key for every salon (spec 003, FR-13). Without it the assistant never replies. */
	GEMINI_API_KEY: z.string().min(1).optional(),
	GEMINI_MODEL: z
		.string()
		.regex(/^[a-z0-9.-]+$/, "a Gemini model id, e.g. gemini-4-hydrogen")
		.default("gemini-4-hydrogen"),
	NODE_ENV: z
		.enum(["development", "test", "production"])
		.default("development"),
});

export type Env = z.infer<typeof envSchema>;

export type EnvResult =
	{ ok: true; env: Env } | { ok: false; problems: string[] };

/** Validates every variable at once, so one run lists everything that is wrong. */
export function parseEnv(
	source: Record<string, string | undefined>,
): EnvResult {
	// Treat empty strings as unset: `NEON_LOCAL_PROXY=` means "not set".
	const cleaned = Object.fromEntries(
		Object.entries(source).filter(([, value]) => value !== ""),
	);
	const result = envSchema.safeParse(cleaned);
	if (result.success) return { ok: true, env: result.data };
	return {
		ok: false,
		problems: result.error.issues.map(
			(issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
		),
	};
}

/** Parses process.env, or prints every problem and exits with code 1. */
export function loadEnv(): Env {
	const result = parseEnv(process.env);
	if (result.ok) return result.env;

	console.error("✗ Invalid environment. See .env.example.");
	for (const problem of result.problems) console.error(`  - ${problem}`);
	process.exit(1);
}
