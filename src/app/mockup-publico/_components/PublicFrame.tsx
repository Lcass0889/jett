"use client";

import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { cx } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { JettWordmark } from "@/mockup/JettLogo";

/** Logo Jett da usuária, em marinho sobre o cabeçalho branco. */
function XitersMark() {
  return <JettWordmark className="h-10 w-auto text-sidebar" />;
}

export function StoreMark({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white" aria-hidden>
        {name.slice(0, 1).toUpperCase()}
      </span>
      <span className="truncate whitespace-nowrap text-[15px] font-semibold text-ink">{name}</span>
    </span>
  );
}

/**
 * Moldura das telas públicas.
 * - `xiters`: telas da equipe antes de entrar (cadastro, login, convite).
 * - `loja`: telas que o cliente da loja vê (chat, descadastro, privacidade) — com a marca da loja.
 */
export function PublicFrame({ brand, children, wide, footer = true }: { brand: "xiters" | "loja"; children: React.ReactNode; wide?: boolean; footer?: boolean }) {
  const { state } = useMock();
  const store = state.settings.company.displayName;
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line-2 bg-surface">
        <div className={cx("mx-auto flex h-14 items-center justify-between gap-3 px-4 sm:px-6", wide ? "max-w-5xl" : "max-w-3xl")}>
          {brand === "xiters" ? <XitersMark /> : <StoreMark name={store} />}
          <span className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-warn-50 px-2.5 py-1 text-[11px] font-medium text-warn">
              <FlaskConical className="size-3.5" aria-hidden /> Demonstração<span className="hidden sm:inline"> · nada é enviado</span>
            </span>
            <Link href="/mockup/uso-real" className="text-xs font-medium text-ink-3 hover:text-ink">
              Área da equipe
            </Link>
          </span>
        </div>
      </header>
      <main className={cx("mx-auto w-full min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-10", wide ? "max-w-5xl" : "max-w-3xl")}>{children}</main>
      {footer && (
        <footer className="border-t border-line-2 bg-surface">
          <div className={cx("mx-auto flex flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-ink-3 sm:px-6", wide ? "max-w-5xl" : "max-w-3xl")}>
            <span>{brand === "loja" ? `${store} · atendimento com tecnologia Jett` : "Jett · vendas, atendimento e estoque"}</span>
            <span className="flex gap-4">
              {brand === "xiters" && (
                <>
                  <Link href="/mockup-publico/planos" className="hover:text-ink">
                    Planos
                  </Link>
                  <Link href="/mockup-publico/termos" className="hover:text-ink">
                    Termos de uso
                  </Link>
                </>
              )}
              <Link href="/mockup-publico/privacidade" className="hover:text-ink">
                Privacidade
              </Link>
              <Link href="/mockup/uso-real" className="hover:text-ink">
                Voltar à área da equipe
              </Link>
            </span>
          </div>
        </footer>
      )}
    </div>
  );
}

export function SimHint({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cx("flex items-start gap-1.5 rounded-lg border border-dashed border-amber-300 bg-warn-50 px-3 py-2 text-xs text-warn", className)}>
      <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span>{children}</span>
    </p>
  );
}

export function PasswordRules({ problems, typed }: { problems: string[]; typed: boolean }) {
  const rules = ["pelo menos 10 caracteres", "letras e números", "não usar senhas comuns", "não conter o seu e-mail"];
  return (
    <ul className="mt-1 grid gap-0.5 text-xs sm:grid-cols-2">
      {rules.map((r) => {
        const ok = typed && !problems.includes(r);
        return (
          <li key={r} className={ok ? "text-ok" : "text-ink-3"}>
            {ok ? "✓" : "○"} {r}
          </li>
        );
      })}
    </ul>
  );
}
