import { z } from "zod";
import { route, body } from "@/server/http";
import { policyInput, publishPrivacyPolicy, savePrivacyPolicy } from "@/server/services/privacy-policy";

export const POST = route(
  async ({ req, session }) => {
    const b = await body(req, policyInput.extend({ action: z.enum(["salvar", "publicar"]) }));
    const { action, ...rest } = b;
    return { message: action === "publicar" ? await publishPrivacyPolicy(session) : await savePrivacyPolicy(session, rest) };
  },
  { blockDemo: true },
);
