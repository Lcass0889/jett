import { z } from "zod";
import { route, body } from "@/server/http";
import { OUT_KINDS, FEEDBACK_INFO } from "@/lib/smart-stock";
import { endPromotion, requestOffer, requestPromotion } from "@/server/services/stock-promotions";
import { clearOrdered, countProduct, endLearning, markOrdered, markWrong, quickOut, setMuted, snooze, updateSmartSettings } from "@/server/services/smart-stock";

const id = z.string().min(1).max(64);
const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("count"), productId: id, counted: z.number().int().min(0), reason: z.string().max(200).default("") }),
  z.object({ type: z.literal("out"), productId: id, qty: z.number().int().positive(), kind: z.enum(Object.keys(OUT_KINDS) as [keyof typeof OUT_KINDS, ...(keyof typeof OUT_KINDS)[]]) }),
  z.object({ type: z.literal("ordered"), productId: id, qty: z.number().int().positive(), etaDays: z.number().int().min(0).max(120) }),
  z.object({ type: z.literal("notOrdered"), productId: id }),
  z.object({ type: z.literal("snooze"), productId: id, days: z.union([z.literal(7), z.literal(30)]) }),
  z.object({ type: z.literal("mute"), productId: id, muted: z.boolean() }),
  z.object({ type: z.literal("wrong"), productId: id, reason: z.enum(Object.keys(FEEDBACK_INFO) as [keyof typeof FEEDBACK_INFO, ...(keyof typeof FEEDBACK_INFO)[]]) }),
  z.object({ type: z.literal("settings"), safetyDays: z.number().int().optional(), buyForDays: z.number().int().optional(), defaultLeadDays: z.number().int().optional() }),
  z.object({ type: z.literal("endLearning") }),
  z.object({ type: z.literal("promo"), productId: id, pct: z.number().int().min(5).max(60), days: z.union([z.literal(7), z.literal(15), z.literal(30)]) }),
  z.object({ type: z.literal("endPromo"), productId: id }),
  z.object({ type: z.literal("offer"), productId: id }),
]);

/** Ações da aba "Avisos de estoque". Cada uma devolve a frase que a tela mostra. */
export const POST = route(async ({ req, session }) => {
  const c = await body(req, command);
  let message: string | null;
  switch (c.type) {
    case "count":
      message = await countProduct(session, c.productId, c.counted, c.reason);
      break;
    case "out":
      message = await quickOut(session, c.productId, c.qty, c.kind);
      break;
    case "ordered":
      message = await markOrdered(session, c.productId, c.qty, c.etaDays);
      break;
    case "notOrdered":
      message = await clearOrdered(session, c.productId);
      break;
    case "snooze":
      message = await snooze(session, c.productId, c.days);
      break;
    case "mute":
      message = await setMuted(session, c.productId, c.muted);
      break;
    case "wrong":
      message = await markWrong(session, c.productId, c.reason);
      break;
    case "settings":
      message = await updateSmartSettings(session, { safetyDays: c.safetyDays, buyForDays: c.buyForDays, defaultLeadDays: c.defaultLeadDays });
      break;
    case "endLearning":
      message = await endLearning(session);
      break;
    case "promo":
      message = await requestPromotion(session, c.productId, c.pct, c.days);
      break;
    case "endPromo":
      message = await endPromotion(session, c.productId);
      break;
    case "offer":
      message = await requestOffer(session, c.productId);
      break;
  }
  return { message };
});
