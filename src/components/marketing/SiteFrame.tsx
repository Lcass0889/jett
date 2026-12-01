import Link from "next/link";
import { JettWordmark } from "@/components/brand/JettLogo";

/** Moldura das páginas públicas do Jett (planos, cadastro, termos, senha). */
export function SiteFrame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  const w = wide ? "max-w-5xl" : "max-w-3xl";
  const cx = (...c: string[]) => c.join(" ");
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line-2 bg-surface">
        <div className={cx("mx-auto flex h-14 items-center justify-between gap-3 px-4 sm:px-6", w)}>
          <Link href="/planos" aria-label="Jett — planos">
            <JettWordmark className="h-9 w-auto text-sidebar" />
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/planos" className="hidden font-medium text-ink-2 hover:text-ink sm:inline">
              Planos
            </Link>
            <Link href="/login" className="font-medium text-ink-2 hover:text-ink">
              Entrar
            </Link>
          </nav>
        </div>
      </header>
      <main className={cx("mx-auto w-full min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-10", w)}>{children}</main>
      <footer className="border-t border-line-2 bg-surface">
        <div className={cx("mx-auto flex flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-ink-3 sm:px-6", w)}>
          <span>Jett · vendas, atendimento e estoque</span>
          <span className="flex gap-4">
            <Link href="/planos" className="hover:text-ink">
              Planos
            </Link>
            <Link href="/termos" className="hover:text-ink">
              Termos de uso
            </Link>
            <Link href="/privacidade" className="hover:text-ink">
              Privacidade
            </Link>
            <Link href="/login" className="hover:text-ink">
              Entrar
            </Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
