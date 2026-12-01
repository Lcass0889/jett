import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Jett", template: "%s · Jett" },
  description: "Plataforma de gestão comercial integrada com IA — MVP local.",
  icons: { icon: "/jett-icon.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1b78b5" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      {/* identidade Jett em todo o site (sistema real e demonstração): cores em globals.css, [data-skin="jett"] */}
      <body data-skin="jett" className="min-h-screen">
        {children}
      </body>
    </html>
  );
}
