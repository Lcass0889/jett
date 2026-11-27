"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bot, Send, Sparkles, X } from "lucide-react";
import { Button, cx, usePresence } from "@/components/ui";

export type AssistantMsg = { id: string; role: "user" | "assistant"; text: string; links?: { label: string; href: string }[] };

export function AssistantPanel({
  messages,
  onSend,
  suggestions,
  loading,
  modeLabel,
  className,
}: {
  messages: AssistantMsg[];
  onSend: (text: string) => void;
  suggestions: string[];
  loading?: boolean;
  modeLabel: string;
  className?: string;
}) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // rola só a lista de mensagens (nunca a página inteira) e só quando há conversa
    const el = list.current;
    if (!el || (messages.length === 0 && !loading)) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, loading]);
  const send = (t: string) => {
    if (!t.trim() || loading) return;
    onSend(t.trim());
    setText("");
  };
  return (
    <div className={cx("flex min-h-0 flex-col", className)}>
      <div ref={list} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 scroll-thin" aria-live="polite">
        {messages.length === 0 && (
          <div className="rounded-xl border border-dashed border-brand-100 bg-brand-50/50 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-brand-700">
              <Sparkles className="size-4" aria-hidden /> Em que posso ajudar?
            </p>
            <p className="mt-1 text-[13px] text-ink-3">Ela consulta só o que o seu perfil pode ver, explica os números calculados pelo sistema e sugere próximos passos. Nada é executado sem passar pelas regras e aprovações.</p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={cx("flex gap-2", m.role === "user" && "justify-end")}>
            {m.role === "assistant" && (
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden>
                <Bot className="size-4" />
              </span>
            )}
            <div className={cx("max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm", m.role === "user" ? "bg-brand text-white" : "border border-line bg-surface text-ink")}>
              <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
              {m.links && m.links.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {m.links.map((l) => (
                    <Link key={l.href} href={l.href} className="rounded-md bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100">
                      {l.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && <p className="pl-9 text-xs text-ink-3">Consultando dados…</p>}
        <div ref={end} />
      </div>
      <div className="border-t border-line-2 p-3">
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 scroll-thin">
          {suggestions.map((s) => (
            <button key={s} onClick={() => send(s)} className="shrink-0 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink-2 hover:border-brand/40 hover:text-brand-700">
              {s}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className="flex gap-2"
        >
          <label htmlFor="assistente-input" className="sr-only">
            Mensagem para o assistente
          </label>
          <input
            id="assistente-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Pergunte sobre estoque, clientes ou vendas…"
            autoComplete="off"
            className="h-10 min-w-0 flex-1 rounded-lg border border-line px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          <Button type="submit" aria-label="Enviar" icon={<Send className="size-4" />} disabled={!text.trim() || loading} />
        </form>
        <p className="mt-1.5 text-[11px] text-ink-3">{modeLabel}</p>
      </div>
    </div>
  );
}

export function AssistantDrawer({ open, onClose, children, title = "Assistente Jett" }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string }) {
  const { mounted } = usePresence(open, 260);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    // fechado: fica invisível só depois que o painel termina de sair (antes sumia na hora, sem animação de saída)
    <div
      className={cx(
        "fixed inset-0 z-50 overflow-hidden",
        open ? "visible [transition:visibility_0s]" : "pointer-events-none invisible [transition:visibility_0s_linear_260ms]",
      )}
      aria-hidden={!open}
    >
      <div className={cx("absolute inset-0 bg-ink/30 transition-opacity duration-200 ease-[var(--ease-out)]", open ? "opacity-100" : "opacity-0")} onClick={onClose} />
      <aside
        role="dialog"
        aria-label={title}
        className={cx("absolute inset-y-0 right-0 flex w-full max-w-md flex-col overscroll-contain bg-canvas shadow-[var(--shadow-pop)] transition-transform ease-[var(--ease-drawer)]", open ? "translate-x-0 duration-300" : "translate-x-full duration-[260ms]")}
      >
        <div className="flex h-16 items-center justify-between border-b border-line bg-surface px-4">
          <p className="flex items-center gap-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-brand text-white">
              <Sparkles className="size-4" />
            </span>
            {title}
          </p>
          <button onClick={onClose} className="rounded-md p-1.5 text-ink-3 hover:bg-line-2" aria-label="Fechar assistente">
            <X className="size-5" />
          </button>
        </div>
        {/* o conteúdo continua visível enquanto o painel sai */}
        {mounted && children}
      </aside>
    </div>
  );
}
