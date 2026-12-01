import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/server/http";
import { clientIp, hit } from "@/server/rate-limit";
import { createAdminSession, verifyAdminCredentials } from "@/server/admin/auth";
import { PASSWORD_MAX, PASSWORD_MAX_MSG } from "@/server/auth/password";

/** Login do painel /admin. Limite: 5 tentativas por e-mail em 15 min e 20 por rede. */
export async function POST(req: Request) {
  try {
    const { email, password } = z.object({ email: z.string().trim().email("E-mail inválido"), password: z.string().min(1, "Informe a senha").max(PASSWORD_MAX, PASSWORD_MAX_MSG) }).parse(await req.json());
    const ip = clientIp(req);
    if (!hit(`admin:login:${email.toLowerCase()}`, 5, 15 * 60_000) || !hit(`admin:login:ip:${ip}`, 20, 15 * 60_000)) {
      return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos." }, { status: 429 });
    }
    const admin = await verifyAdminCredentials(email, password);
    if (!admin) return NextResponse.json({ error: "E-mail ou senha incorretos." }, { status: 401 });
    await createAdminSession(admin.id);
    return NextResponse.json({ ok: true, mustChangePassword: admin.mustChangePassword });
  } catch (e) {
    return errorResponse(e);
  }
}
