/**
 * Agendador gratuito das automações: o próprio Supabase (pg_cron + pg_net) chama
 * <APP_URL>/api/cron/automacoes a cada 10 minutos, com o CRON_SECRET guardado no cofre do Supabase (Vault).
 * Sem custo: não precisa do plano pago da Vercel (que só permite tarefas uma vez por dia).
 *
 * Uso (uma vez, depois de publicar a versão com as automações):
 *   set -a; . ./.env.supabase; set +a; CRON_SECRET=... APP_URL=https://jett-lovat.vercel.app npx tsx --conditions=react-server scripts/supabase-agendador.ts
 * Rodar de novo só atualiza o segredo e o endereço. Para desligar: --desligar
 */
import { Client } from "pg";

const JOB = "jett-automacoes";

async function main() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("Defina DIRECT_URL (conexão do Supabase).");
  const off = process.argv.includes("--desligar");
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    if (off) {
      await c.query("SELECT cron.unschedule($1) FROM cron.job WHERE jobname = $1", [JOB]);
      console.log("Agendador desligado.");
      return;
    }
    const secret = process.env.CRON_SECRET ?? "";
    const app = (process.env.APP_URL ?? "").replace(/\/$/, "");
    if (secret.length < 24) throw new Error("Defina CRON_SECRET (o mesmo cadastrado na Vercel, com 24+ caracteres).");
    if (!/^https:\/\//.test(app)) throw new Error("Defina APP_URL com https:// (endereço do Jett no ar).");
    await c.query("CREATE EXTENSION IF NOT EXISTS pg_cron");
    await c.query("CREATE EXTENSION IF NOT EXISTS pg_net");
    // segredo no cofre do Supabase: não fica no texto da tarefa nem nos logs
    for (const [name, value] of [["jett_cron_secret", secret], ["jett_app_url", app]] as const) {
      const exists = await c.query("SELECT id FROM vault.secrets WHERE name = $1", [name]);
      if (exists.rowCount) await c.query("SELECT vault.update_secret($1, $2)", [exists.rows[0].id, value]);
      else await c.query("SELECT vault.create_secret($1, $2)", [value, name]);
    }
    const command = `
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'jett_app_url') || '/api/cron/automacoes',
        headers := jsonb_build_object('Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'jett_cron_secret')),
        timeout_milliseconds := 60000
      );`;
    await c.query("SELECT cron.unschedule($1) FROM cron.job WHERE jobname = $1", [JOB]);
    await c.query("SELECT cron.schedule($1, '*/10 * * * *', $2)", [JOB, command]);
    console.log(`Agendador ligado: ${app}/api/cron/automacoes a cada 10 minutos.`);
  } finally {
    await c.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
