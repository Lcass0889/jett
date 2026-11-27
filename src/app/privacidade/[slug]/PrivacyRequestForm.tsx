"use client";

import { useState } from "react";
import { Input } from "@/components/ui";

const TYPES: [string, string][] = [
  ["ACESSO", "Quero uma cópia dos meus dados"],
  ["CORRECAO", "Quero corrigir meus dados"],
  ["EXCLUSAO", "Quero que apaguem meus dados"],
  ["REVOGAR_MARKETING", "Não quero mais receber marketing"],
  ["OUTRO", "Outro assunto sobre meus dados"],
];

export function PrivacyRequestForm({ slug }: { slug: string }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", type: "ACESSO", details: "", website: "" });
  const [state, setState] = useState<{ busy: boolean; error: string | null; done: { number: number; responseDays: number } | null }>({ busy: false, error: null, done: null });
  if (state.done)
    return (
      <p role="status" className="rounded-lg border border-line bg-canvas px-3 py-3 text-sm text-ink">
        Pedido nº {state.done.number} registrado. A loja vai confirmar a sua identidade e responder em até {state.done.responseDays} dias, pelo e-mail informado.
      </p>
    );
  const input = "h-10 w-full rounded-lg border border-line px-3 text-sm outline-none focus:border-brand";
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setState({ busy: true, error: null, done: null });
        const r = await fetch(`/api/public/privacy/${encodeURIComponent(slug)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) }).catch(() => null);
        const j = r ? await r.json().catch(() => ({})) : {};
        if (r?.ok) setState({ busy: false, error: null, done: j as { number: number; responseDays: number } });
        else setState({ busy: false, error: (j as { error?: string }).error ?? "Não foi possível registrar. Tente de novo.", done: null });
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <Input aria-label="Seu nome" placeholder="Seu nome *" required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </div>
        <div>
          <Input aria-label="E-mail usado na loja" type="email" placeholder="E-mail usado na loja *" required maxLength={160} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </div>
        <input aria-label="Telefone (opcional)" placeholder="Telefone (opcional)" maxLength={30} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={input} />
        <select aria-label="O que você quer" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} className={input}>
          {TYPES.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <input tabIndex={-1} aria-hidden autoComplete="off" name="website" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} className="absolute -left-[9999px] h-0 w-0" />
      <textarea aria-label="Detalhes (opcional)" placeholder="Detalhes (opcional)" maxLength={2000} rows={3} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} className="w-full resize-none rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-brand" />
      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={state.busy} className="h-10 rounded-lg bg-brand px-4 text-sm font-medium text-white disabled:opacity-50">
        {state.busy ? "Enviando…" : "Enviar pedido"}
      </button>
    </form>
  );
}
