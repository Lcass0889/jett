/**
 * Cria uma organização REAL vazia e o primeiro administrador.
 *   npm run org:create -- --nome "Minha Loja" --slug minha-loja --admin-nome "Maria Silva" --admin-email maria@minhaloja.com.br [--deposito "Loja"]
 * A senha temporária é exibida uma única vez neste terminal; no primeiro acesso a pessoa define a própria senha.
 */
import { prisma } from "../src/server/db";
import { createOrganization } from "../src/server/services/accounts";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const input = { name: arg("nome"), slug: arg("slug"), adminName: arg("admin-nome"), adminEmail: arg("admin-email"), warehouse: arg("deposito") };
  if (!input.name || !input.slug || !input.adminName || !input.adminEmail) {
    console.error('Uso: npm run org:create -- --nome "Minha Loja" --slug minha-loja --admin-nome "Maria Silva" --admin-email maria@minhaloja.com.br [--deposito "Loja"]');
    process.exit(1);
  }
  const r = await createOrganization({ name: input.name, slug: input.slug, adminName: input.adminName, adminEmail: input.adminEmail, ...(input.warehouse ? { warehouse: input.warehouse } : {}) });
  console.log(`\nOrganização criada: ${r.org.name} (${r.org.slug})`);
  console.log(`Administrador: ${r.adminEmail}`);
  if (r.tempPassword) console.log(`Senha temporária (anote agora; não será mostrada de novo): ${r.tempPassword}`);
  else console.log("Esse e-mail já tinha conta; ele entra com a senha que já usa.");
  console.log("No primeiro acesso o sistema pede uma nova senha.\n");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
