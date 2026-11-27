import { ShieldCheck } from "lucide-react";
import { JettWordmark } from "@/components/brand/JettLogo";

/** Moldura das telas de acesso do painel (entrar, esqueci a senha, nova senha). */
export function AdminAuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar p-6">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-7 shadow-[var(--shadow-pop)]">
        <div className="mb-6 flex items-center gap-2">
          <JettWordmark className="h-9 w-auto text-sidebar" />
          <span className="rounded-md bg-sidebar px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">Admin</span>
        </div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-ink">
          <ShieldCheck className="size-5 text-brand" aria-hidden /> {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-ink-3">{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}
