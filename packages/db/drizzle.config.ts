import { defineConfig } from "drizzle-kit";

// Used by `bun run db:generate` only. Migrations are applied by src/migrate.ts
// with the runtime driver, so no credentials are needed here.
export default defineConfig({
	dialect: "postgresql",
	schema: "./src/schema.ts",
	out: "./migrations",
	casing: "snake_case",
});
