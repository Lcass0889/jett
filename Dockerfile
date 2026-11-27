# Imagem de produção do Jett (banco PostgreSQL externo, ex.: Supabase). Alternativa à Vercel.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
# scripts de instalação desligados por segurança
RUN npm ci --ignore-scripts

FROM deps AS build
COPY . .
RUN npx prisma generate && npx next build

FROM node:22-bookworm-slim AS run
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/package.json /app/next.config.ts ./
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src ./src
COPY --from=build /app/tsconfig.json ./
USER node
EXPOSE 3000
# Prisma 7: o endereço do banco vem de DATABASE_URL via prisma.config.ts.
# Aplica mudanças de esquema não destrutivas pela DIRECT_URL (o Prisma recusa sozinho as que perderiam dados) e inicia.
CMD ["sh", "-c", "npx prisma db push && npx next start -p ${PORT}"]
