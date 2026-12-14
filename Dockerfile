FROM node:22-alpine AS builder

WORKDIR /app
RUN apk add --no-cache openssl

COPY package.json package-lock.json ./
# Prisma's postinstall hook loads this schema while npm ci installs dependencies.
COPY src/prisma/ ./src/prisma/
RUN npm ci

COPY tsconfig.json ./
COPY src/ ./src/

RUN npm run prisma:generate
RUN npm run build

FROM node:22-alpine AS runner

WORKDIR /app
RUN apk add --no-cache openssl

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 express

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src/prisma ./src/prisma
COPY package.json ./

RUN mkdir -p /app/uploads && chown -R express:nodejs /app/uploads /app/node_modules

USER express

EXPOSE 3000

ENV NODE_ENV=production

CMD ["sh", "-c", "npm run prisma:migrate && npm run seed:demo && if [ -n \"$BOOTSTRAP_SUPERADMIN_EMAIL\" ]; then npm run admin:bootstrap || echo 'Initial superadmin bootstrap failed; starting API anyway.'; fi && node dist/server.js"]
