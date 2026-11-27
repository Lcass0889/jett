import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/server/db";
import { syncSubscription } from "@/server/billing/service";

/**
 * Prazos da assinatura de todas as lojas: aviso de fim do teste, renovação (fatura nova), atraso e suspensão.
 * Chamar uma vez por dia (ex.: 8h) com "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET, fica desligado.
 * Os mesmos prazos também são aplicados quando a loja usa o sistema; o agendador garante os e-mails de aviso.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || secret.length < 24 || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const orgs = await prisma.organization.findMany({ select: { id: true } });
  const result: Record<string, number> = {};
  for (const o of orgs) {
    try {
      const s = await syncSubscription(o.id);
      result[s.status] = (result[s.status] ?? 0) + 1;
    } catch (e) {
      console.error("[cron/billing] falhou para", o.id, e);
      result.ERRO = (result.ERRO ?? 0) + 1;
    }
  }
  return NextResponse.json({ ok: true, lojas: orgs.length, situacao: result });
}

/** A Vercel Cron chama por GET com o mesmo cabeçalho Authorization: Bearer <CRON_SECRET>. */
export const GET = POST;
