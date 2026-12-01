/**
 * Supabase: fecha a API pública automática (PostgREST) para as tabelas do Jett.
 * O Jett conecta direto no banco (papel "postgres", que não passa pelo RLS); a API pública do Supabase
 * não é usada e, aberta, deixaria qualquer pessoa com a chave pública ler os dados.
 * - liga RLS (sem nenhuma política) em todas as tabelas do esquema public;
 * - retira os privilégios dos papéis anon e authenticated, inclusive para tabelas futuras.
 * Rode depois de cada `prisma db push` no Supabase:
 *   set -a; . ./.env.supabase; set +a; npx prisma db push && npx tsx --conditions=react-server scripts/supabase-lockdown.ts
 */
import { Client } from "pg";

async function main() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("Defina DIRECT_URL (conexão do Supabase).");
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    const roles = (await c.query<{ rolname: string }>("SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')")).rows.map((r) => r.rolname);
    const { rows } = await c.query<{ tablename: string; rowsecurity: boolean }>("SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'");
    let enabled = 0;
    for (const t of rows) {
      if (!t.rowsecurity) {
        await c.query(`ALTER TABLE public."${t.tablename}" ENABLE ROW LEVEL SECURITY`);
        enabled++;
      }
    }
    if (roles.length) {
      const list = roles.join(", ");
      await c.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${list}`);
      await c.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${list}`);
      await c.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM ${list}`);
      await c.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM ${list}`);
    }
    console.log(`Tabelas: ${rows.length}. RLS ligado agora em ${enabled}. Acesso retirado de: ${roles.join(", ") || "(papéis do Supabase não encontrados)"}.`);
  } finally {
    await c.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
