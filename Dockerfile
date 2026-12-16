# One image runs the API and serves the built web app (spec 000, FR-9/FR-10).
#
#   docker build -t ritchie .
#   docker run -e DATABASE_URL=... -v ritchie-data:/app/data -p 3000:3000 ritchie
#   docker run -e DATABASE_URL=... ritchie bun packages/db/src/migrate.ts
#
# BUN_VERSION must match package.json "packageManager" and the flake;
# scripts/check-versions.ts enforces this in CI.
ARG BUN_VERSION=1.4.5
ARG BUN_IMAGE=oven/bun:${BUN_VERSION}-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643

# --- dependencies: only manifests, so this layer caches until they change
FROM ${BUN_IMAGE} AS deps
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --ignore-scripts

# --- build: the web app's static files
FROM deps AS build
COPY . .
RUN bun run build

# --- runtime: production dependencies, API source, built web app
FROM ${BUN_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000 WHATSAPP_DATA_DIR=/app/data/whatsapp

COPY --from=deps /app/package.json /app/bun.lock ./
COPY --from=deps /app/apps/api/package.json apps/api/
COPY --from=deps /app/apps/web/package.json apps/web/
COPY --from=deps /app/packages/db/package.json packages/db/
COPY --from=deps /app/packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --ignore-scripts --production --filter @ritchie/api

COPY tsconfig.base.json ./
COPY apps/api/src apps/api/src
COPY packages/db/src packages/db/src
COPY packages/db/migrations packages/db/migrations
COPY packages/shared/src packages/shared/src
COPY --from=build /app/apps/web/dist apps/web/dist

# WhatsApp sessions live here; mount a volume (-v ritchie-data:/app/data).
RUN mkdir -p /app/data/whatsapp && chown -R bun:bun /app/data

USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT ?? 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["bun", "apps/api/src/index.ts"]
