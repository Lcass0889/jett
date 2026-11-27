import { z } from "zod";
import { route, body } from "@/server/http";
import { createSupplier } from "@/server/services/inventory";

export const POST = route(async ({ req, session }) =>
  createSupplier(session, await body(req, z.object({ name: z.string().max(120), contact: z.string().max(160).nullable().optional() }))),
);
