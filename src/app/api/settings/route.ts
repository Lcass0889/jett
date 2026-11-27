import { z } from "zod";
import { route, body } from "@/server/http";
import { publicChatSettingsSchema, companySettingsSchema, crmSettingsSchema, getOrg, inventorySettingsSchema, updateSettings } from "@/server/services/settings";

export const GET = route(async ({ session }) => {
  const org = await getOrg(session.orgId);
  return { name: org.name, timezone: org.timezone, settings: { ...org.parsed, metrics: undefined } };
});

const patchSchema = z.object({
  company: companySettingsSchema.partial().optional(),
  publicChat: publicChatSettingsSchema.partial().optional(),
  inventory: inventorySettingsSchema.partial().optional(),
  crm: crmSettingsSchema.partial().optional(),
  referenceDate: z.string().nullable().optional(),
  dataMode: z.enum(["DEMO", "PILOTO", "REAL"]).optional(),
});

export const PUT = route(async ({ req, session }) => {
  const p = await body(req, patchSchema);
  const next = await updateSettings(session, p as Parameters<typeof updateSettings>[1]);
  return { settings: { ...next, metrics: undefined } };
});
