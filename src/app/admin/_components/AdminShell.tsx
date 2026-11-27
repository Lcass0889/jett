"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Building2, CreditCard, LayoutDashboard, LogOut, Menu, Settings, X } from "lucide-react";
import { JettWordmark } from "@/components/brand/JettLogo";
import { ToastProvider, cx } from "@/components/ui";
import { useAdminEnv } from "./env";

const NAV = [
  { href: "", label: "Visão geral", icon: LayoutDashboard },
  { href: "/lojas", label: "Lojas", icon: Building2 },
  { href: "/pagamentos", label: "Pagamentos", icon: CreditCard },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
];

export function AdminShell({ name, email, pendingPayments, children }: { name: string; email: string; pendingPayments: number; children: React.ReactNode }) {
  const path = usePathname();
  const env = useAdminEnv();
  const base = env.base;
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "" ? path === base : path.startsWith(`${base}${href}`));
  const logout = () => env.call("/api/admin/auth/logout", {}).finally(() => env.go(`${base}/entrar`));
  const nav = (
    <nav className="flex flex-1 flex-col gap-1 px-3">
      {NAV.map((n) => (
        <Link
          key={n.href}
          href={`${base}${n.href}`}
          onClick={() => setOpen(false)}
          className={cx("flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] font-medium transition-colors", active(n.href) ? "bg-white/[0.1] text-white" : "text-sidebar-text hover:bg-white/[0.06] hover:text-white")}
        >
          <n.icon className="size-[18px]" aria-hidden />
          <span className="flex-1">{n.label}</span>
          {n.href === "/pagamentos" && pendingPayments > 0 && <span className="rounded-full bg-[var(--jett-sky)] px-1.5 text-[11px] font-semibold text-white">{pendingPayments}</span>}
        </Link>
      ))}
    </nav>
  );
  const footer = (
    <div className="border-t border-white/10 p-4">
      <p className="truncate text-sm font-medium text-white">{name}</p>
      <p className="truncate text-xs text-sidebar-text">{email}</p>
      <button onClick={logout} className="mt-3 flex items-center gap-2 text-xs font-medium text-sidebar-text hover:text-white">
        <LogOut className="size-3.5" /> Sair do painel
      </button>
    </div>
  );
  return (
    <ToastProvider>
      <div className="min-h-screen bg-canvas">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-sidebar lg:flex">
          <div className="flex h-16 items-center gap-2 px-6">
            <JettWordmark className="h-8 w-auto text-white" />
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-sidebar-text">Admin</span>
          </div>
          {nav}
          {footer}
        </aside>
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-sidebar px-4 lg:hidden">
          <span className="flex items-center gap-2">
            <JettWordmark className="h-7 w-auto text-white" />
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-sidebar-text">Admin</span>
          </span>
          <button onClick={() => setOpen(true)} aria-label="Abrir menu" className="rounded-md p-2 text-white">
            <Menu className="size-5" />
          </button>
        </header>
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} aria-hidden />
            <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-sidebar">
              <div className="flex h-14 items-center justify-between px-5">
                <JettWordmark className="h-7 w-auto text-white" />
                <button onClick={() => setOpen(false)} aria-label="Fechar menu" className="p-2 text-white">
                  <X className="size-5" />
                </button>
              </div>
              {nav}
              {footer}
            </aside>
          </div>
        )}
        <main className="min-w-0 px-4 py-6 sm:px-6 lg:ml-60 lg:px-10 lg:py-8">
          <div className="mx-auto max-w-[1200px]">{children}</div>
        </main>
      </div>
    </ToastProvider>
  );
}
