"use client";

import { useQueryParam } from "@/mockup/hooks";
import { AdminEnvProvider } from "@/app/admin/_components/env";
import { AdminResetForm } from "@/app/admin/redefinir-senha/AdminResetForm";
import { useDemoAdminEnv } from "../_demo";

export default function DemoAdminRedefinir() {
  const env = useDemoAdminEnv();
  const [token] = useQueryParam("token", "");
  return (
    <AdminEnvProvider env={env}>
      <AdminResetForm token={token} />
    </AdminEnvProvider>
  );
}
