import type { AppType } from "@ritchie/api";
import { hc } from "hono/client";

/**
 * Typed API client. Route paths, params, and response bodies come from the
 * API's types, so an API change that the web app does not follow fails
 * `bun run typecheck`.
 */
export const api = hc<AppType>("/");
