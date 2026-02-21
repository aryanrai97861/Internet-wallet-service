FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY knexfile.ts ./
COPY src/ ./src/

RUN npx tsc

# ─── Production Stage ─────────────────────────────────────────
FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY knexfile.ts ./
COPY src/migrations ./src/migrations
COPY src/seeds ./src/seeds

# Install ts-node for migrations/seeds at runtime
RUN npm install ts-node typescript

EXPOSE 3000

CMD ["sh", "-c", "echo \"DB URL present: $(if [ -n \"$DATABASE_URL\" ]; then echo YES; else echo NO; fi)\" && npx knex migrate:latest --knexfile knexfile.ts && npx knex seed:run --knexfile knexfile.ts && node dist/index.js"]
