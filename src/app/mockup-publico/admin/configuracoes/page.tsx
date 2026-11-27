"use client";

import { useMock } from "@/mockup/store";
import { readAdmin, settingsData } from "@/mockup/admin";
import { SettingsView } from "@/app/admin/(painel)/configuracoes/SettingsView";
import { DemoAdminFrame } from "../_demo";

export default function DemoAdminConfiguracoes() {
  const { state } = useMock();
  const d = settingsData(state);
  return (
    <DemoAdminFrame>
      <SettingsView key={JSON.stringify(d.settings)} d={d} meId={readAdmin(state).session?.adminId ?? ""} />
    </DemoAdminFrame>
  );
}
