# Stage 1: Build
FROM node:22-alpine AS builder
WORKDIR /app

# Set dummy DATABASE_URL during build for Prisma code generation
ENV DATABASE_URL="postgresql://postgres:postgres@localhost:5432/lenterabelajar?schema=public"

# Install dependencies
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# Copy source code and Prisma configuration
COPY . .

# Generate Prisma Client & Build Next.js standalone application
RUN npx prisma generate
RUN npm run build

# Stage 2: Migrator (Unprivileged database migration execution)
FROM node:22-alpine AS migrator
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=nextjs:nodejs /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json

USER nextjs
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

# Stage 3: Runner
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy static assets and standalone server
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./
COPY --from=builder /app/package.json ./package.json
COPY --from=builder --chown=nextjs:nodejs /app/scripts/cbt-worker.cjs ./scripts/cbt-worker.cjs
COPY --from=builder --chown=nextjs:nodejs /app/scripts/cluster-server.cjs ./scripts/cluster-server.cjs

# Setup uploads directory
RUN mkdir -p /app/uploads && chown -R nextjs:nodejs /app/uploads

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "scripts/cluster-server.cjs"]
