"use client";

import { useQueryParam } from "@/mockup/hooks";
import { useMock } from "@/mockup/store";
import { readAdmin } from "@/mockup/admin";
import { AdminEnvProvider } from "@/app/admin/_components/env";
import { AdminLoginForm } from "@/app/admin/entrar/AdminLoginForm";
import { useDemoAdminEnv } from "../_demo";

export default function DemoAdminEntrar() {
  const env = useDemoAdminEnv();
  const { state } = useMock();
  const [trocada] = useQueryParam("trocada", "");
  const email = readAdmin(state).admins.find((a) => a.active)?.email;
  return (
    <AdminEnvProvider env={env}>
      <AdminLoginForm changed={!!trocada} demoHint={`Demonstração: entre com ${email} e qualquer senha.`} />
    </AdminEnvProvider>
  );
}
