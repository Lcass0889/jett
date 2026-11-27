import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Scripts de linha de comando (seed, org:create): o Prisma 7 não lê mais o .env; o Next já lê.
if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile();
  } catch {
    // sem .env: usa o banco local padrão
  }
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Prisma 7 + PostgreSQL pelo adaptador pg. No Supabase, DATABASE_URL é o pooler de transações (porta 6543):
 * poucas conexões por instância, porque cada instância do servidor (ou função na Vercel) abre o próprio grupo.
 */
const connectionString = process.env.DATABASE_URL || "postgresql://localhost:5432/jett_dev"; // sem .env: banco local padrão
const adapter = new PrismaPg({ connectionString, max: Number(process.env.DATABASE_POOL_MAX ?? 5) });

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.PRISMA_LOG === "1" ? ["query", "warn", "error"] : ["warn", "error"],
    transactionOptions: { maxWait: 15_000, timeout: 30_000 },
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export type Tx = Prisma.TransactionClient;
export type Db = PrismaClient | Tx;
