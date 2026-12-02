# syntax=docker/dockerfile:1
#
# DATUM on one always-on Node server (Fly.io, Railway, any Docker host).
#
# The image keeps the full install (sources, tsx, drizzle) rather than Next's standalone
# output, so the one-off admin tasks work over `fly ssh console`:
#   npm run db:migrate            (also runs on every boot, see scripts/fly/start.mjs)
#   npm run db:seed:content       (exercise library + programs, once, on an empty database)
#   npx tsx --conditions=react-server scripts/make-admin.ts <email> <password> [name]
# The cost is a bigger image (~700 MB); for a single small machine that does not matter.

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- dependencies (cached while package-lock.json is unchanged) ----
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---- build ----
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# `next build` opens the SQLite client while compiling; point it at a throwaway file so the
# real database (on the volume at runtime) is never touched at build time.
RUN mkdir -p data && DATABASE_URL=file:./data/build.db npm run build && rm -rf data

# ---- runtime ----
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_URL=file:/data/strng.db \
    UPLOAD_DIR=/data/uploads
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build /app ./
# /data is the persistent volume: the SQLite file (WAL mode) and uploads live there.
# Runs as root because mounted volumes are root-owned; the app itself never shells out.
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD curl -fsS http://127.0.0.1:3000/login >/dev/null || exit 1
CMD ["node", "scripts/fly/start.mjs"]
