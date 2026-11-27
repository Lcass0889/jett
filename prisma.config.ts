/**
 * Configuração do Prisma 7. O Prisma não lê mais o .env sozinho: carregamos aqui (sem sobrescrever variáveis já
 * definidas, como as dos testes).
 *
 * Comandos de esquema (db push) usam DIRECT_URL quando existe: no Supabase, a conexão direta/sessão (porta 5432).
 * O sistema em funcionamento usa DATABASE_URL (no Supabase, o pooler de transações, porta 6543).
 */
import path from "node:path";
import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile();
} catch {
  // sem .env (produção usa variáveis do ambiente)
}

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || "postgresql://localhost:5432/jett_dev" },
});
