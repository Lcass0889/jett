import { z } from "zod";
import { body } from "@/server/http";
import { adminRoute } from "@/server/admin/http";
import { forbidden } from "@/server/errors";
import { platformCommand, runPlatformCommand } from "@/server/billing/platform";
import { adminCreateStore, adminResetStoreOwnerPassword, changeAdminPassword, createAdminUser, savePlatformSettings, setAdminActive } from "@/server/admin/service";

const own = z.discriminatedUnion("type", [
  z.object({ type: z.literal("createStore"), store: z.unknown() }),
  z.object({ type: z.literal("resetOwnerPassword"), orgId: z.string(), email: z.string() }),
  z.object({ type: z.literal("saveSettings"), settings: z.unknown() }),
  z.object({ type: z.literal("createAdmin"), admin: z.unknown() }),
  z.object({ type: z.literal("setAdminActive"), id: z.string(), active: z.boolean() }),
  z.object({ type: z.literal("changePassword"), current: z.string().min(1, "Informe a senha atual").max(200), next: z.string().min(1).max(200) }),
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
      case "changePassword":
        await changeAdminPassword(admin, c.current, c.next);
        return { ok: true, message: "Senha trocada. Entre de novo com a senha nova." };
    }
  }
  return runPlatformCommand({ email: admin.email }, platformCommand.parse(raw));
});
