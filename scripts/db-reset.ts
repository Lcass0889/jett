/**
 * Recria o banco LOCAL do zero e roda o seed de demonstração. Recusa qualquer banco que não seja local
 * (proteção contra apagar o banco de produção por engano, ex.: .env apontando para o Supabase).
 *   npm run db:reset
 */
import { execSync } from "node:child_process";

try {
  process.loadEnvFile();
} catch {}
const url = process.env.DATABASE_URL || "postgresql://localhost:5432/jett_dev";
const host = (() => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
})();
if (!["localhost", "127.0.0.1", "::1", ""].includes(host) || process.env.NODE_ENV === "production") {
  console.error(`Recusado: db:reset só funciona com banco local (DATABASE_URL aponta para "${host}").`);
  process.exit(1);
}
execSync("npx prisma db push --force-reset", { stdio: "inherit", env: { ...process.env, DIRECT_URL: url } });
execSync("npx tsx --conditions=react-server prisma/seed.ts", { stdio: "inherit" });
