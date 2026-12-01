import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, verifyCredentials } from "@/server/auth/session";
import { errorResponse } from "@/server/http";
import { prisma } from "@/server/db";
import { PASSWORD_MAX, PASSWORD_MAX_MSG } from "@/server/auth/password";

// Limites em memória (uma instância). Por e-mail: 5 erros → 1 min de espera. Por IP: 30 erros → 15 min.
const attempts = new Map<string, { n: number; until: number }>();
const ipAttempts = new Map<string, { n: number; first: number }>();
const IP_WINDOW = 15 * 60_000;

function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

export async function POST(req: Request) {
  try {
    const { email, password } = z.object({ email: z.string().trim().email("E-mail inválido"), password: z.string().min(1, "Informe a senha").max(PASSWORD_MAX, PASSWORD_MAX_MSG) }).parse(await req.json());
    const key = email.toLowerCase();
    const ip = clientIp(req);
    const ia = ipAttempts.get(ip);
    if (ia && Date.now() - ia.first < IP_WINDOW && ia.n >= 30) return NextResponse.json({ error: "Muitas tentativas a partir desta rede. Tente mais tarde." }, { status: 429 });
    const a = attempts.get(key);
    if (a && a.until > Date.now()) return NextResponse.json({ error: "Muitas tentativas. Aguarde um minuto." }, { status: 429 });
    const user = await verifyCredentials(email, password);
    if (!user) {
      const n = (a?.n ?? 0) + 1;
      attempts.set(key, { n, until: n >= 5 ? Date.now() + 60_000 : 0 });
      ipAttempts.set(ip, ia && Date.now() - ia.first < IP_WINDOW ? { n: ia.n + 1, first: ia.first } : { n: 1, first: Date.now() });
      if (ipAttempts.size > 10_000) ipAttempts.clear();
      return NextResponse.json({ error: "E-mail ou senha incorretos." }, { status: 401 });
    }
    attempts.delete(key);
    const m = user.memberships[0];
    // nunca registrar a senha; auditoria guarda só o evento
    await createSession(user.id, m.organizationId);
    await prisma.auditEvent.create({ data: { organizationId: m.organizationId, actorType: "USER", actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
