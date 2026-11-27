import { z } from "zod";
import { route, body } from "@/server/http";
import { createWarehouse } from "@/server/services/inventory";

export const POST = route(async ({ req, session }) => createWarehouse(session, (await body(req, z.object({ name: z.string().max(80) }))).name));
