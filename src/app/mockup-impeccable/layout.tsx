import type { Metadata } from "next";
import { Suspense } from "react";
import { ToastProvider } from "@/components/ui";
import { MockStoreProvider } from "@/mockup/store";
import { MockShell } from "@/mockup/MockShell";
import { MockRoute } from "@/mockup/skin";

export const metadata: Metadata = {
  title: { absolute: "Jett", template: "%s · Jett" },
  description:
    "Demonstração do Jett: vendas, atendimento, clientes, estoque e e-mail com dados fictícios.",
};

/** Versão separada da demonstração com o acabamento das skills impeccable (impeccable.style) e Emil Kowalski (emilkowalski/skills) (mesmas telas e dados de /mockup). */
export default function MockupImpeccableLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-ui="v2" data-skin="impeccable" className="min-h-screen">
      <MockRoute base="/mockup-impeccable" skin="impeccable">
        <ToastProvider>
          <MockStoreProvider>
            <MockShell>
              <Suspense
                fallback={<p className="text-sm text-ink-3">Carregando…</p>}
              >
                {children}
              </Suspense>
            </MockShell>
          </MockStoreProvider>
        </ToastProvider>
      </MockRoute>
    </div>
  );
}
