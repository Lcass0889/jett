"use client";

/** Ambiente das telas do painel /admin dentro da demonstração: endereço /mockup-publico/admin e dados fictícios do navegador. */
import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { useMock } from "@/mockup/store";
import { MockError } from "@/mockup/logic";
import { pendingPaymentsCount, readAdmin, runAdminCommand } from "@/mockup/admin";
import { AdminEnvProvider, type AdminEnv } from "@/app/admin/_components/env";
import { AdminShell } from "@/app/admin/_components/AdminShell";

export const DEMO_ADMIN_BASE = "/mockup-publico/admin";

export function useDemoAdminEnv(): AdminEnv {
  const { run } = useMock();
  const router = useRouter();
  return useMemo<AdminEnv>(
    () => ({
      base: DEMO_ADMIN_BASE,
      demo: true,
      call: async <T,>(path: string, body: Record<string, unknown>) => {
        const r = run((d) => {
          try {
            return { ok: runAdminCommand(d, path, body) };
          } catch (e) {
            return { err: e instanceof Error ? e : new MockError("Erro na demonstração.") };
          }
        });
        if (r && "err" in r && r.err) throw r.err;
        return (r && "ok" in r ? r.ok : {}) as T;
      },
      go: (href) => router.push(href),
    }),
    [run, router],
  );
}

/** Aviso fixo de que o painel da demonstração usa dados fictícios. */
export function DemoNote({ children }: { children?: React.ReactNode }) {
  return (
    <p className="mb-5 flex items-start gap-1.5 rounded-lg border border-dashed border-amber-300 bg-warn-50 px-3 py-2 text-xs text-warn">
      <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{children ?? "Demonstração do painel do dono do Jett: lojas, faturas e pagamentos fictícios. Nada é cobrado nem enviado."}</span>
    </p>
  );
}

/** Moldura das telas internas do painel na demonstração (exige "entrar" antes). */
export function DemoAdminFrame({ children }: { children: React.ReactNode }) {
  const { state } = useMock();
  const env = useDemoAdminEnv();
  const router = useRouter();
  const a = readAdmin(state);
  const me = a.session ? a.admins.find((x) => x.id === a.session!.adminId) : null;
  useEffect(() => {
    if (!me) router.replace(`${DEMO_ADMIN_BASE}/entrar`);
  }, [me, router]);
  if (!me) return null;
  return (
    <AdminEnvProvider env={env}>
      <AdminShell name={me.name} email={me.email} pendingPayments={pendingPaymentsCount(state)}>
        <DemoNote />
        {children}
      </AdminShell>
    </AdminEnvProvider>
  );
}
