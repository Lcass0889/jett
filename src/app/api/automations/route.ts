import { z } from "zod";
import { route, body } from "@/server/http";
import { AUTO_ORDER, type AutoId } from "@/lib/automations";
import { approveAutomationText, resetAutomationSteps, saveAutomationSteps, setAutomationMode, setAutomationParam } from "@/server/automations/core";
import { checkStockNow, retrySync, sendDigestNow } from "@/server/automations/run";

const key = z.enum(AUTO_ORDER as [AutoId, ...AutoId[]]);
const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("mode"), key, mode: z.enum(["DESLIGADA", "LIGADA", "RASCUNHO", "REGRA"]) }),
  z.object({ type: z.literal("param"), key, value: z.number().int() }),
  z.object({ type: z.literal("steps"), key, steps: z.array(z.object({ subject: z.string().max(200), body: z.string().max(5000) })).max(5) }),
  z.object({ type: z.literal("approve"), key }),
  z.object({ type: z.literal("reset"), key }),
  z.object({ type: z.literal("digestNow") }),
  z.object({ type: z.literal("checkStock"), key: z.enum(["ESTOQUE_ACABANDO", "ESTOQUE_PARADO"]) }),
  z.object({ type: z.literal("retrySync") }),
]);

/** Ações da aba Agentes › Automações. Cada uma devolve a frase que a tela mostra. */
export const POST = route(async ({ req, session }) => {
  const c = await body(req, command);
  let message: string;
  switch (c.type) {
    case "mode":
      message = await setAutomationMode(session, c.key, c.mode);
      break;
    case "param":
      message = await setAutomationParam(session, c.key, c.value);
      break;
    case "steps":
      message = await saveAutomationSteps(session, c.key, c.steps);
      break;
    case "approve":
      message = await approveAutomationText(session, c.key);
      break;
    case "reset":
      message = await resetAutomationSteps(session, c.key);
      break;
    case "digestNow":
      message = await sendDigestNow(session);
      break;
    case "checkStock":
      message = await checkStockNow(session, c.key);
      break;
    case "retrySync":
      message = await retrySync(session);
      break;
  }
  return { message };
});
