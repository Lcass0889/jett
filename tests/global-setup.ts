import { execSync } from "node:child_process";
import os from "node:os";
import { Client } from "pg";

/**
 * Banco de testes no PostgreSQL local (jett_test): aplica o esquema e esvazia todas as tabelas antes da suíte.
 * Por segurança, só aceita banco local cujo nome termina em "_test" (nunca o de desenvolvimento ou produção).
 */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL || `postgresql://${os.userInfo().username}@localhost:5432/jett_test`;
  const u = new URL(url);
  if (!["localhost", "127.0.0.1", "::1"].includes(u.hostname) || !u.pathname.endsWith("_test")) {
    throw new Error(`Banco de testes recusado (${u.hostname}${u.pathname}): use um banco local terminado em _test.`);
  }
  execSync("npx prisma db push", { stdio: "ignore", env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url } });
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    const { rows } = await c.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
    if (rows.length) await c.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} CASCADE`);
  } finally {
    await c.end();
  }
}
