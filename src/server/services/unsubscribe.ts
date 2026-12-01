/** Descadastro de marketing por link assinado (sem login). Idempotente e auditado. */
import { prisma } from "../db";
import { audit } from "../audit/audit";
import { verifyUnsubscribeToken } from "../mail/unsubscribe";

async function resolve(token: string) {
  const id = token.split(".")[0];
  if (!id || id.length > 40) return null;
  const c = await prisma.customer.findUnique({ where: { id }, select: { id: true, organizationId: true, name: true, marketingAllowed: true } });
  if (!c) return null;
  return verifyUnsubscribeToken(token, (cid) => (cid === c.id ? c.organizationId : null)) ? c : null;
}

export async function unsubscribeInfo(token: string) {
  const c = await resolve(token);
  if (!c) return null;
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: c.organizationId } });
  let name = org.name;
  try {
    name = JSON.parse(org.settings)?.company?.displayName || org.name;
  } catch {}
  return { storeName: name, firstName: c.name.split(" ")[0], subscribed: c.marketingAllowed, slug: org.slug };
}

export async function unsubscribe(token: string) {
  const c = await resolve(token);
  if (!c) return { ok: false as const };
  if (c.marketingAllowed) {
    await prisma.customer.update({ where: { id: c.id }, data: { marketingAllowed: false, marketingUpdatedAt: new Date() } });
    await audit(prisma, { orgId: c.organizationId, userId: null, actorType: "CUSTOMER" }, "cliente.descadastro", "Customer", c.id, { origem: "link do e-mail" });
    const { recordConsent } = await import("./privacy-policy");
    await recordConsent(prisma, c.organizationId, { customerId: c.id, kind: "MARKETING_NAO", source: "DESCADASTRO" });
  }
  return { ok: true as const };
}
