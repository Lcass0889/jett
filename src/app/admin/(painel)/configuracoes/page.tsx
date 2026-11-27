import { plain } from "@/server/page";
import { getAdminSession } from "@/server/admin/auth";
import { adminSettings } from "@/server/admin/service";
import { SettingsView } from "./SettingsView";

export const metadata = { title: "Configurações" };

export default async function AdminConfiguracoes() {
  const [d, me] = await Promise.all([adminSettings(), getAdminSession()]);
  return <SettingsView d={plain(d) as unknown as Parameters<typeof SettingsView>[0]["d"]} meId={me?.adminId ?? ""} />;
}
