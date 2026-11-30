import { z } from "zod";
import { cookies } from "next/headers";
import { route, body } from "@/server/http";
import { AppError } from "@/server/errors";
import { assertWritable } from "@/server/billing/service";
import { connectWithKeys, disconnectStore, getStoreStatus, OAUTH_COOKIE, publishProducts, setStorePaused, simulateEvent, startOAuth, syncNow, updateStoreOptions } from "@/server/stores/engine";

/** Situação da loja virtual, plataformas disponíveis e histórico. */
export const GET = route(async ({ session }) => getStoreStatus(session), { allowLocked: true });

const fields = z.record(z.string(), z.string().max(400)).default({});

/**
 * Ações da tela Configurações → Loja virtual. Conectar funciona com a conta aguardando pagamento
 * (passo do cadastro), mas nada é sincronizado até a liberação.
 */
export const POST = route(
  async ({ req, session }) => {
    const i = await body(
      req,
      z.discriminatedUnion("action", [
        z.object({ action: z.literal("conectar"), platform: z.string(), fields, options: z.unknown().optional() }),
        z.object({ action: z.literal("autorizar"), platform: z.string(), fields, options: z.unknown().optional() }),
        z.object({ action: z.literal("opcoes"), options: z.record(z.string(), z.unknown()) }),
        z.object({ action: z.literal("pausar") }),
        z.object({ action: z.literal("retomar") }),
        z.object({ action: z.literal("desconectar") }),
        z.object({ action: z.literal("sincronizar") }),
        z.object({ action: z.literal("publicar"), productIds: z.array(z.string()).min(1).max(50) }),
        z.object({ action: z.literal("simular"), kind: z.enum(["PEDIDO", "SEM_SALDO", "ENVIO", "DEVOLUCAO", "CANCELAMENTO", "CARRINHO", "AJUSTE_LOJA"]) }),
      ]),
    );
    // a conta de demonstração pública só conecta a loja de teste
    if (session.isDemo && (i.action === "conectar" || i.action === "autorizar") && i.platform !== "SIMULACAO") {
      throw new AppError(403, "Na conta de demonstração só a loja de teste pode ser conectada.", "DEMO");
    }
    switch (i.action) {
      case "conectar":
        return connectWithKeys(session, i.platform, i.fields, i.options);
      case "autorizar": {
        const r = await startOAuth(session, i.platform, i.fields, i.options);
        (await cookies()).set(OAUTH_COOKIE, r.cookie, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/lojas/oauth", maxAge: 15 * 60 });
        return { url: r.url };
      }
      case "opcoes":
        return updateStoreOptions(session, i.options);
      case "pausar":
      case "retomar":
        return setStorePaused(session, i.action === "pausar");
      case "desconectar":
        return disconnectStore(session);
      case "sincronizar":
        return syncNow(session);
      case "publicar":
        await assertWritable(session.orgId);
        return publishProducts(session, i.productIds);
      case "simular":
        return simulateEvent(session, i.kind);
    }
  },
  { allowLocked: true },
);
