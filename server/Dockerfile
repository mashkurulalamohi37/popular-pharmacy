FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci || npm install

COPY . .
RUN npm run build

FROM node:20-alpine AS runner

WORKDIR /app

RUN apk add --no-cache curl \
  && addgroup -S -g 1001 nodejs \
  && adduser -S -u 1001 -G nodejs nodejs

COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/migrations ./migrations
COPY --from=builder /app/bootstrap-database.mjs ./bootstrap-database.mjs
COPY --from=builder /app/entrypoint.sh ./entrypoint.sh
COPY --from=builder /app/supabase_migrations ./supabase_migrations

RUN chmod +x ./entrypoint.sh && chown -R nodejs:nodejs /app

USER nodejs

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD curl -f http://localhost:3001/api/health || exit 1

ENTRYPOINT ["./entrypoint.sh"]
