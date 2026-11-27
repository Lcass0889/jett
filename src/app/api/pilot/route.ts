import { z } from "zod";
import { route, body } from "@/server/http";
import { addPilotMeasurement } from "@/server/services/dashboard";

export const POST = route(async ({ req, session }) =>
  addPilotMeasurement(session, await body(req, z.object({ taskName: z.string().max(120), condition: z.enum(["ANTES", "DEPOIS"]), durationSec: z.number().positive(), errors: z.number().int().min(0).optional() }))),
);
