import { z } from "zod";
import { route, body } from "@/server/http";
import { knowledgeInput, saveKnowledge, setKnowledgeActive } from "@/server/services/admin";

export const PUT = route<{ id: string }>(async ({ req, session, params }) => saveKnowledge(session, params.id, await body(req, knowledgeInput)));

export const PATCH = route<{ id: string }>(async ({ req, session, params }) => {
  const { active } = await body(req, z.object({ active: z.boolean() }));
  await setKnowledgeActive(session, params.id, active);
  return { ok: true };
});
