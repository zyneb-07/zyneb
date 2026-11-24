# syntax=docker/dockerfile:1.7
#
# Ledgerly production image (OPS-02).
#
#   docker build -t ledgerly:local .
#   docker run --rm -p 3000:3000 --env-file .env ledgerly:local
#
# Supply-chain baseline:
#   - base image is version-pinned; pass --build-arg NODE_IMAGE=node:22.18.0-alpine3.22@sha256:... to pin a digest;
#   - pnpm is pinned, and installs from the committed pnpm-lock.yaml only;
#   - runtime keeps production dependencies only (prisma + tsx are runtime tools
#     for the locked migration job and the TypeScript worker);
#   - runs as UID/GID 1001, read-only root filesystem compatible (writable:
#     /app/data and /tmp), all capabilities dropped by the chart;
#   - no .env, source maps, tests or fixtures are copied (see .dockerignore).

ARG NODE_IMAGE=node:22.18.0-alpine3.22

# ---------------------------------------------------------------
# Stage 1: dependencies
# ---------------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN apk add --no-cache libc6-compat openssl \
 && npm install -g pnpm@12.16.1 --no-fund --no-audit

COPY package.json pnpm-lock.yaml .npmrc ./
# postinstall needs the Prisma schema and the asset-copy script.
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json next.config.mjs ./
COPY scripts ./scripts
COPY lib/db-url.ts ./lib/db-url.ts
# The lockfile is trusted and frozen. Allow the native build scripts the app
# needs and explicitly deny the optional file watcher.
RUN pnpm install --frozen-lockfile \
      --allow-build=prisma \
      --allow-build=@prisma/engines \
      --allow-build=@swc/core \
      --allow-build=better-sqlite3 \
      --allow-build=esbuild \
      --allow-build='!@parcel/watcher'

# ---------------------------------------------------------------
# Stage 2: build + prune
# ---------------------------------------------------------------
FROM deps AS builder
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Build-time only: the schema is PostgreSQL, so lib/db must select the pg
# adapter while pages are collected. These values never reach the runtime stage
# and are not usable secrets.
ENV DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build?schema=public&sslmode=disable" \
    AUTH_SECRET="build-time-only-not-a-secret-0123456789abcdef" \
    NEXT_PUBLIC_APP_URL="http://localhost:3000"
# Prisma generates into ./generated (gitignored); the build script also runs it.
RUN pnpm prisma generate && pnpm build
# Drop dev dependencies so the runtime layer ships only what it executes.
RUN pnpm prune --prod

# ---------------------------------------------------------------
# Stage 3: runtime (non-root, minimal)
# ---------------------------------------------------------------
FROM ${NODE_IMAGE} AS runner
WORKDIR /app

RUN apk add --no-cache libc6-compat openssl tini \
 && addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 --ingroup nodejs nextjs \
 && mkdir -p /app/data /app/.next /tmp/ledgerly \
 && chown -R nextjs:nodejs /app /tmp/ledgerly

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/generated ./generated
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json
COPY --from=builder --chown=nextjs:nodejs /app/next.config.mjs ./next.config.mjs
COPY --from=builder --chown=nextjs:nodejs /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=nextjs:nodejs /app/tsconfig.json ./tsconfig.json

EXPOSE 3000
USER 1001:1001

# Node's built-in fetch avoids shipping curl in the image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
# Migrations run in the dedicated locked Job (OPS-06), not on app boot.
CMD ["node", "scripts/start.mjs"]
