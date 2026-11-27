import type { Metadata } from "next";
import { Suspense } from "react";
import { ToastProvider } from "@/components/ui";
import { MockStoreProvider } from "@/mockup/store";

export const metadata: Metadata = {
  title: { absolute: "Jett", template: "%s · Jett" },
  description: "Telas públicas da demonstração do Jett.",
  icons: { icon: "/jett-icon.svg" },
};

/** Telas públicas do mockup (sem o menu da equipe), na identidade Jett como /mockup. Usam os mesmos dados fictícios guardados no navegador. */
export default function MockupPublicoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-ui="v2" data-skin="jett" className="min-h-screen">
      <ToastProvider>
        <MockStoreProvider>
          <Suspense fallback={<p className="p-6 text-sm text-ink-3">Carregando…</p>}>{children}</Suspense>
        </MockStoreProvider>
      </ToastProvider>
    </div>
  );
}
