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

/** Demonstração principal, na identidade Jett (marinho, azul #2E9CDE e branco, logo da usuária), igual a /mockup-jett. */
export default function MockupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-ui="v2" data-skin="jett" className="min-h-screen">
      <MockRoute base="/mockup" skin="jett">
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
