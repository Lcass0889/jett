/**
 * Cria uma pessoa do painel de administração do Jett (/admin).
 *   npm run admin:create -- --nome "Seu Nome" --email voce@exemplo.com
 * A senha temporária aparece UMA vez neste terminal; no primeiro acesso o painel pede uma senha nova.
 * Depois da primeira pessoa, as outras podem ser criadas pelo próprio painel (Configurações).
 */
import { prisma } from "../src/server/db";
import { createAdminUser } from "../src/server/admin/service";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const name = arg("nome");
  const email = arg("email");
  if (!name || !email) {
    console.error('Uso: npm run admin:create -- --nome "Seu Nome" --email voce@exemplo.com');
    process.exit(1);
  }
  const r = await createAdminUser({ name, email });
  console.log(`\nAcesso ao painel criado para ${r.email}.`);
  console.log(`Senha temporária (anote agora; não será mostrada de novo): ${r.tempPassword}`);
  console.log("Entre em /admin/entrar; no primeiro acesso o painel pede uma senha nova.\n");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
