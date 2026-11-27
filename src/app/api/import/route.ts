import { z } from "zod";
import { route, body } from "@/server/http";
import { commitImport, previewImport } from "@/server/services/importer";

/** { action: "preview", kind, text, fileName } → prévia persistida; { action: "commit", batchId } → importa linhas válidas (idempotente). */
export const POST = route(async ({ req, session }) => {
  const i = await body(
    req,
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("preview"), kind: z.enum(["produtos", "compras", "saldos"]), text: z.string(), fileName: z.string().optional() }),
      z.object({ action: z.literal("commit"), batchId: z.string().min(1) }),
    ]),
  );
  if (i.action === "preview") return previewImport(session, i);
  return commitImport(session, i.batchId);
});
