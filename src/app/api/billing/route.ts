import { z } from "zod";
import { route, body } from "@/server/http";
import { billingPage, cancelSubscription, choosePlan, keepSubscription, setPaymentInfo, simulatePayment, subscribe } from "@/server/billing/service";

/** Tela "Plano e cobrança". Funciona mesmo com a conta suspensa (é por aqui que ela é regularizada). */
export const GET = route(async ({ session }) => billingPage(session));

const cmd = z.discriminatedUnion("type", [
  z.object({ type: z.literal("plan"), plan: z.string(), cycle: z.string() }),
  z.object({ type: z.literal("payment"), method: z.string().optional(), billingEmail: z.string().email("E-mail de cobrança inválido").max(160).nullable().optional().or(z.literal("")), billingDocument: z.string().max(20).nullable().optional() }),
  z.object({ type: z.literal("subscribe") }),
  z.object({ type: z.literal("cancel"), reason: z.string().max(200).nullable().optional() }),
  z.object({ type: z.literal("keep") }),
  z.object({ type: z.literal("simulatePay"), invoiceId: z.string() }),
]);

export const POST = route(
  async ({ req, session }) => {
    const c = await body(req, cmd);
    switch (c.type) {
      case "plan":
        return choosePlan(session, c.plan, c.cycle);
      case "payment":
        await setPaymentInfo(session, { method: c.method, billingEmail: c.billingEmail === "" ? null : c.billingEmail, billingDocument: c.billingDocument });
        return { ok: true };
      case "subscribe":
        return subscribe(session);
      case "cancel":
        await cancelSubscription(session, c.reason ?? null);
        return { ok: true };
      case "keep":
        await keepSubscription(session);
        return { ok: true };
      case "simulatePay":
        await simulatePayment(session, c.invoiceId);
        return { ok: true };
    }
  },
  { allowLocked: true, blockDemo: true },
);
