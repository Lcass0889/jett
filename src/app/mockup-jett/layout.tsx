import type { Metadata } from "next";
import { Suspense } from "react";
import { ToastProvider } from "@/components/ui";
import { MockStoreProvider } from "@/mockup/store";
import { MockShell } from "@/mockup/MockShell";
import { MockRoute } from "@/mockup/skin";

export const metadata: Metadata = {
  title: { absolute: "Jett", template: "%s · Jett" },
  icons: { icon: "/jett-icon.svg" },
  description:
    "Demonstração do Jett: vendas, atendimento, clientes, estoque e e-mail com dados fictícios.",
};

/** Versão separada da demonstração na identidade Jett (marinho, azul e branco), polida com a skill impeccable (mesmas telas e dados de /mockup). */
export default function MockupJettLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-ui="v2" data-skin="jett" className="min-h-screen">
      <MockRoute base="/mockup-jett" skin="jett">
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
