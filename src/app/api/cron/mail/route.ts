import { NextResponse } from "next/server";
import { cronAuthorized } from "@/server/cron-auth";
import { prisma } from "@/server/db";
import { processScheduled } from "@/server/services/mailx";
import { systemCtx } from "@/server/context";

/**
 * Processa e-mails e campanhas agendados de todas as organizações. Chamado por um agendador da hospedagem
 * (ex.: a cada 5 min) com o cabeçalho "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET, fica desligado.
 */
export async function POST(req: Request) {
  if (!(await cronAuthorized(req))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const orgs = await prisma.organization.findMany({ select: { id: true, timezone: true } });
  let processed = 0;
  for (const o of orgs) processed += (await processScheduled(systemCtx(o.id, o.timezone))).length;
  return NextResponse.json({ ok: true, processed });
}

/** A Vercel Cron chama por GET com o mesmo cabeçalho Authorization: Bearer <CRON_SECRET>. */
export const GET = POST;
