/**
 * Reserva do "Esqueci minha senha" do painel (quando o e-mail não chega ou não está configurado):
 *   npm run admin:reset -- --email voce@exemplo.com
 * Gera uma senha temporária (aparece UMA vez); no próximo acesso o painel pede uma senha nova.
 */
import { prisma } from "../src/server/db";
import { adminTemporaryPassword } from "../src/server/admin/password-reset";

const i = process.argv.indexOf("--email");
const email = i >= 0 ? process.argv[i + 1] : undefined;

async function main() {
  if (!email) {
    console.error("Uso: npm run admin:reset -- --email voce@exemplo.com");
    process.exit(1);
  }
  const r = await adminTemporaryPassword(email);
  console.log(`\nNova senha temporária para ${r.email} (anote agora; não será mostrada de novo): ${r.tempPassword}`);
  console.log("No próximo acesso a /admin/entrar o painel pede uma senha nova. As sessões abertas foram encerradas.\n");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
