"use client";

import Link from "next/link";
import { useMock } from "@/mockup/store";
import { lastResetToken } from "@/mockup/admin";
import { AdminEnvProvider } from "@/app/admin/_components/env";
import { AdminForgotForm } from "@/app/admin/esqueci-senha/AdminForgotForm";
import { DEMO_ADMIN_BASE, useDemoAdminEnv } from "../_demo";

export default function DemoAdminEsqueci() {
  const env = useDemoAdminEnv();
  const { state } = useMock();
  const token = lastResetToken(state);
  return (
    <AdminEnvProvider env={env}>
      <AdminForgotForm
        mailReady
        demoExtra={
          token ? (
            <Link href={`${DEMO_ADMIN_BASE}/redefinir-senha?token=${token}`} className="font-semibold underline">
              Abrir o link que chegaria por e-mail
            </Link>
          ) : null
        }
      />
    </AdminEnvProvider>
  );
}
