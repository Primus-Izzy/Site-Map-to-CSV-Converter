# Multi-stage build producing a minimal standalone Next.js server.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV BUILD_STANDALONE=true

# NEXT_PUBLIC_* values are inlined into the client bundle at build time, so they
# must arrive as build args. Docker discards an argument the Dockerfile does not
# declare, with only a warning, so these ARG lines are what make the documented
# --build-arg actually take effect. Unset ones fall back to the app's defaults.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_BASE_PATH
ARG NEXT_PUBLIC_MAX_FILE_SIZE
ARG NEXT_PUBLIC_MAX_SITEMAPS
ARG NEXT_PUBLIC_MAX_ENTRIES
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH}
ENV NEXT_PUBLIC_MAX_FILE_SIZE=${NEXT_PUBLIC_MAX_FILE_SIZE}
ENV NEXT_PUBLIC_MAX_SITEMAPS=${NEXT_PUBLIC_MAX_SITEMAPS}
ENV NEXT_PUBLIC_MAX_ENTRIES=${NEXT_PUBLIC_MAX_ENTRIES}

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
# The standalone server listens on $HOSTNAME, which Docker sets to the
# container ID. That resolves to the container's own address only, so the
# health check below, which calls 127.0.0.1, could never connect.
ENV HOSTNAME=0.0.0.0

# Run as a non-root user.
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
