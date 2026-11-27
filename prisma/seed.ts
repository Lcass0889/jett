/**
 * Seed demonstrativo idempotente: se a organização já existir, nada é recriado ou apagado.
 * A loja fictícia principal vem de prisma/demo-store.ts (a mesma da conta de demonstração pública).
 */
import { prisma } from "../src/server/db";
import type { Ctx } from "../src/server/context";
import { hashPassword } from "../src/server/auth/session-core";
import { orgSettingsSchema } from "../src/server/services/settings";
import { createProduct } from "../src/server/services/inventory";
import { createOrder, confirmOrder } from "../src/server/services/sales";
import { saveCustomer } from "../src/server/services/crm";
import { ensureMetricsFresh } from "../src/server/services/intelligence";
import { seedDemoStore } from "./demo-store";

const PASSWORD = "xiters123";

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    console.error("Seed de demonstração bloqueado em produção (cria contas com senha conhecida). Use npm run org:create.");
    process.exit(1);
  }
  let host = "localhost";
  try {
    host = new URL(process.env.DATABASE_URL ?? "postgresql://localhost").hostname;
  } catch {}
  if (!["localhost", "127.0.0.1", "::1"].includes(host) && process.env.ALLOW_DEMO_SEED !== "true") {
    console.error(`Seed de demonstração recusado: o banco não é local (${host}). Ele cria contas com senha conhecida.`);
    process.exit(1);
  }
  const existing = await prisma.organization.findUnique({ where: { slug: "loja-movimento" } });
  if (existing) {
    console.log("Seed já aplicado (organização existente). Nada foi alterado. Para recriar: npm run db:reset");
    return;
  }
  const pw = await hashPassword(PASSWORD);
  await seedDemoStore({ slug: "loja-movimento", orgName: "Loja Movimento (fictícia)", emails: { admin: "admin@xiters.local", gestor: "gestor@xiters.local", operador: "operador@xiters.local" }, passwordHashFor: () => pw });

  // ---------------- segunda organização (isolamento)
  const org2 = await prisma.organization.create({ data: { name: "Distribuidora Horizonte (fictícia)", slug: "distribuidora-horizonte", settings: JSON.stringify(orgSettingsSchema.parse({ dataMode: "DEMO" })) } });
  await prisma.subscription.create({ data: { organizationId: org2.id, plan: "PROFISSIONAL", status: "CORTESIA", method: "PIX" } });
  const u2 = await prisma.user.create({ data: { name: "Bruno Teixeira", email: "admin@horizonte.local", passwordHash: pw } });
  await prisma.membership.create({ data: { organizationId: org2.id, userId: u2.id, role: "ADMIN" } });
  const B: Ctx = { orgId: org2.id, userId: u2.id, role: "ADMIN", actorType: "USER", tz: org2.timezone };
  await prisma.warehouse.create({ data: { organizationId: org2.id, name: "CD Horizonte", isDefault: true } });
  const p2 = await createProduct(B, { sku: "CX-PAPEL-A4", name: "Caixa de papel A4", category: "Papelaria", priceCents: 24990, minQuantity: 10, initialQuantity: 40, initialUnitCostCents: 15000 });
  const c2 = await saveCustomer(B, null, { name: "Escritório Central (fictício)", email: "compras@escritorio.example", type: "PJ", marketingAllowed: false } as never);
  const { order: o2 } = await createOrder(B, { customerId: c2.id, channel: "B2B", items: [{ productId: p2.id, quantity: 5 }] });
  await confirmOrder(B, o2.id);

  await ensureMetricsFresh(org2.id, true);
  console.log(`Seed concluído. Contas locais (senha "${PASSWORD}"): admin@xiters.local, gestor@xiters.local, operador@xiters.local; outra organização: admin@horizonte.local`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
