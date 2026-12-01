import { z } from "zod";
import { body } from "@/server/http";
import { adminRoute } from "@/server/admin/http";
import { forbidden } from "@/server/errors";
import { platformCommand, runPlatformCommand } from "@/server/billing/platform";
import { adminSetChat, removePlatformAiKey, savePlatformAiKey, testPlatformAi, testPlatformMail } from "@/server/admin/services";
import { removeStoreApp, runTickNow, saveGeneralConfig, saveMailConfig, saveStoreApp, turnOffScheduler, turnOnScheduler } from "@/server/platform/admin-config";
import { adminCreateStore, adminResetStoreOwnerPassword, changeAdminPassword, createAdminUser, savePlatformSettings, setAdminActive } from "@/server/admin/service";
import { PASSWORD_MAX, PASSWORD_MAX_MSG } from "@/server/auth/password";

const own = z.discriminatedUnion("type", [
  z.object({ type: z.literal("createStore"), store: z.unknown() }),
  z.object({ type: z.literal("resetOwnerPassword"), orgId: z.string(), email: z.string() }),
  z.object({ type: z.literal("saveSettings"), settings: z.unknown() }),
  z.object({ type: z.literal("createAdmin"), admin: z.unknown() }),
  z.object({ type: z.literal("setAdminActive"), id: z.string(), active: z.boolean() }),
  z.object({ type: z.literal("testAi") }),
  z.object({ type: z.literal("saveAiKey"), ai: z.unknown() }),
  z.object({ type: z.literal("removeAiKey") }),
  z.object({ type: z.literal("testMail") }),
  z.object({ type: z.literal("setChat"), orgId: z.string(), chat: z.unknown() }),
  z.object({ type: z.literal("changePassword"), current: z.string().min(1, "Informe a senha atual").max(PASSWORD_MAX, PASSWORD_MAX_MSG), next: z.string().min(1, "Crie a nova senha").max(PASSWORD_MAX, PASSWORD_MAX_MSG) }),
  z.object({ type: z.literal("saveGeneral"), general: z.unknown() }),
  z.object({ type: z.literal("saveMail"), mail: z.unknown() }),
  z.object({ type: z.literal("saveStoreApp"), app: z.enum(["SHOPIFY", "NUVEMSHOP", "TRAY", "LOJA_INTEGRADA"]), values: z.unknown() }),
  z.object({ type: z.literal("removeStoreApp"), app: z.enum(["SHOPIFY", "NUVEMSHOP", "TRAY", "LOJA_INTEGRADA"]) }),
  z.object({ type: z.literal("schedulerOn") }),
  z.object({ type: z.literal("schedulerOff") }),
  z.object({ type: z.literal("runTick") }),
]);

/** Todas as ações do painel /admin (uma rota, comandos tipados). */
export const POST = adminRoute(async ({ req, admin }) => {
  const raw = await body(req, z.object({ type: z.string() }).passthrough());
  // senha temporária: só a troca de senha é permitida
  if (admin.mustChangePassword && raw.type !== "changePassword") throw forbidden("Defina uma nova senha para continuar.");
  const mine = own.safeParse(raw);
  if (mine.success) {
    const c = mine.data;
    switch (c.type) {
      case "createStore":
        return { ok: true, ...(await adminCreateStore(admin, c.store)) };
      case "resetOwnerPassword":
        return { ok: true, ...(await adminResetStoreOwnerPassword(c.orgId, c.email)) };
      case "saveSettings":
        await savePlatformSettings(admin.email, c.settings);
        return { ok: true, message: "Configurações salvas." };
      case "createAdmin":
        return { ok: true, ...(await createAdminUser(c.admin)) };
      case "setAdminActive":
        await setAdminActive(admin, c.id, c.active);
        return { ok: true, message: c.active ? "Acesso reativado." : "Acesso desativado." };
      case "testAi":
        return { ok: true, message: await testPlatformAi() };
      case "saveAiKey":
        return { ok: true, message: await savePlatformAiKey(admin.email, c.ai) };
      case "removeAiKey":
        return { ok: true, message: await removePlatformAiKey() };
      case "testMail":
        return { ok: true, message: await testPlatformMail(admin.email) };
      case "setChat":
        return { ok: true, message: await adminSetChat(admin.email, c.orgId, c.chat) };
      case "saveGeneral":
        return { ok: true, message: await saveGeneralConfig(admin.email, c.general) };
      case "saveMail":
        return { ok: true, message: await saveMailConfig(admin.email, c.mail) };
      case "saveStoreApp":
        return { ok: true, message: await saveStoreApp(admin.email, c.app, c.values) };
      case "removeStoreApp":
        return { ok: true, message: await removeStoreApp(admin.email, c.app) };
      case "schedulerOn":
        return { ok: true, message: await turnOnScheduler(admin.email) };
      case "schedulerOff":
        return { ok: true, message: await turnOffScheduler(admin.email) };
      case "runTick":
        return { ok: true, message: await runTickNow(admin.email) };
      case "changePassword":
        await changeAdminPassword(admin, c.current, c.next);
        return { ok: true, message: "Senha trocada. Entre de novo com a senha nova." };
    }
  }
  return runPlatformCommand({ email: admin.email }, platformCommand.parse(raw));
});
