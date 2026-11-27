/**
 * Conta de demonstração pública: uma loja fictícia completa ("Loja Movimento") para mostrar o Jett no site normal.
 *   npm run demo:account                    (banco do .env; cria se não existir)
 *   npm run demo:account -- --recriar       (apaga a loja de demonstração e cria de novo, com datas de hoje)
 *   npm run demo:account:supabase -- [--recriar] [--email demo@jett.example] [--senha jettdemo]
 *
 * Protegida no sistema (settings.demoAccount): e-mails sempre simulados, sem trocar senha, equipe ou plano.
 * Só a loja com o slug "demonstracao" e a marca demoAccount é apagada; nenhuma outra organização é tocada.
 */
import { randomBytes } from "node:crypto";
import { prisma } from "../src/server/db";
import { hashPassword } from "../src/server/auth/session-core";
import { parseSettings } from "../src/server/services/settings";
import { seedDemoStore } from "../prisma/demo-store";

const SLUG = "demonstracao";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Apaga todos os registros de uma organização (sem cascata no esquema: repete até as dependências saírem). */
async function deleteOrganization(orgId: string) {
  const tables = await prisma.$queryRaw<{ table_name: string }[]>`
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND column_name = 'organizationId' AND table_name <> 'Organization'`;
  // tabelas filhas sem organizationId
  const children = [
    `DELETE FROM "OrderItem" WHERE "orderId" IN (SELECT id FROM "Order" WHERE "organizationId" = $1)`,
    `DELETE FROM "PurchaseItem" WHERE "purchaseId" IN (SELECT id FROM "Purchase" WHERE "organizationId" = $1)`,
    `DELETE FROM "Message" WHERE "conversationId" IN (SELECT id FROM "Conversation" WHERE "organizationId" = $1)`,
  ];
  let pending = [...children, ...tables.map((t) => `DELETE FROM "${t.table_name}" WHERE "organizationId" = $1`)];
  for (let pass = 0; pending.length && pass < 30; pass++) {
    const failed: string[] = [];
    for (const sql of pending) {
      try {
        await prisma.$executeRawUnsafe(sql, orgId);
      } catch {
        failed.push(sql); // ainda há registros dependentes em outra tabela; tenta na próxima volta
      }
    }
    pending = failed;
  }
  if (pending.length) throw new Error(`Não foi possível apagar a loja de demonstração (restou: ${pending.join("; ")}).`);
  await prisma.organization.delete({ where: { id: orgId } });
}

async function main() {
  const email = (arg("email") ?? "demo@jett.example").toLowerCase();
  const password = arg("senha") ?? "jettdemo";
  const recreate = process.argv.includes("--recriar");

  const existing = await prisma.organization.findUnique({ where: { slug: SLUG } });
  if (existing) {
    if (!parseSettings(existing.settings).demoAccount) throw new Error(`Já existe uma loja com o endereço "${SLUG}" que não é a de demonstração. Nada foi alterado.`);
    if (!recreate) {
      console.log(`A conta de demonstração já existe. Entre com ${email}. Para recriar com dados novos: --recriar`);
      return;
    }
    const members = await prisma.membership.findMany({ where: { organizationId: existing.id }, select: { userId: true } });
    await deleteOrganization(existing.id);
    // usuários que só pertenciam à demonstração
    for (const { userId } of members) {
      const other = await prisma.membership.count({ where: { userId } });
      if (!other) {
        await prisma.session.deleteMany({ where: { userId } });
        await prisma.passwordReset.deleteMany({ where: { userId } });
        await prisma.user.delete({ where: { id: userId } });
      }
    }
    console.log("Loja de demonstração anterior apagada.");
  }

  const emails = { admin: email, gestor: `gestor.${email}`, operador: `operador.${email}` };
  const taken = await prisma.user.findFirst({ where: { email: { in: Object.values(emails) } } });
  if (taken) throw new Error(`O e-mail ${taken.email} já é usado por outra conta. Escolha outro com --email.`);

  // só a conta principal tem senha conhecida; gestor e operador existem para o histórico, com senha aleatória
  const hashes: Record<string, string> = {
    [emails.admin]: await hashPassword(password),
    [emails.gestor]: await hashPassword(randomBytes(24).toString("base64url")),
    [emails.operador]: await hashPassword(randomBytes(24).toString("base64url")),
  };
  console.log("Criando a loja de demonstração (leva alguns segundos)…");
  await seedDemoStore({ slug: SLUG, orgName: "Loja Movimento (demonstração)", emails, passwordHashFor: (e) => hashes[e], demoAccount: true });
  console.log(`\nConta de demonstração pronta.\n  E-mail: ${email}\n  Senha:  ${password}\nE-mails ficam simulados; senha, equipe e plano não podem ser alterados por ela.\n`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
