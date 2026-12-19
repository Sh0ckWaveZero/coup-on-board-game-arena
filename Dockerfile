FROM oven/bun:1-alpine AS builder
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

FROM oven/bun:1-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3211
ENV HOST=::
ENV BASE_PATH=/coup

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server/server.js ./server.js

EXPOSE 3211
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3211/health || exit 1

CMD ["bun", "server.js"]
