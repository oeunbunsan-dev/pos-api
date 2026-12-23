# ---- Base ----
FROM oven/bun:1.4-alpine AS base
WORKDIR /app

# ---- Dependencies ----
FROM base AS deps
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile --production

# ---- Runtime ----
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

RUN addgroup -S pos && adduser -S pos -G pos

COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json drizzle.config.ts ./
COPY drizzle ./drizzle
COPY src ./src

RUN mkdir -p /app/uploads/items /app/uploads/avatars /app/uploads/profiles /app/uploads/general \
  && chown -R pos:pos /app/uploads \
  && printf '#!/bin/sh\nset -e\nmkdir -p /app/uploads/items /app/uploads/avatars /app/uploads/profiles /app/uploads/general\nchown -R pos:pos /app/uploads\nsu -s /bin/sh pos -c "bun src/db/migrate.ts"\nexec su -s /bin/sh pos -c "exec bun src/index.ts"\n' > /usr/local/bin/docker-entrypoint.sh \
  && chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/health || exit 1

CMD ["/usr/local/bin/docker-entrypoint.sh"]
