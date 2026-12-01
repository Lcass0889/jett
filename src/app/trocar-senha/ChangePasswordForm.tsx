"use client";

import Link from "next/link";
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Button, Field, Input, Notice, ToastProvider } from "@/components/ui";
import { api } from "@/lib/api";

export function ChangePasswordForm({ firstAccess, name }: { firstAccess: boolean; name: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next !== confirm) return setError("A confirmação não é igual à nova senha.");
    setLoading(true);
    try {
      await api("/api/account/password", { body: { current, next } });
      setDone(true);
      setTimeout(() => (window.location.href = "/"), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível trocar a senha.");
      setLoading(false);
    }
  };
  return (
    <ToastProvider>
      <main className="flex min-h-screen items-center justify-center bg-canvas p-6">
        <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-100 text-brand-700">
            <KeyRound className="size-5" aria-hidden />
          </span>
          <h1 className="mt-4 text-xl font-semibold">{firstAccess ? `Olá, ${name}! Crie a sua senha` : "Trocar senha"}</h1>
          <p className="mt-1 text-sm text-ink-3">
            {firstAccess ? "Você entrou com uma senha temporária. Defina uma senha só sua para continuar." : "Ao trocar, as suas outras sessões abertas são encerradas."}
          </p>
          <form onSubmit={submit} className="mt-5 space-y-4">
            <Field label={firstAccess ? "Senha temporária" : "Senha atual"} htmlFor="current">
              <Input id="current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </Field>
            <Field label="Nova senha" htmlFor="next" hint="Pelo menos 10 caracteres, misturando letras com números ou símbolos. Com 20 ou mais, vale qualquer combinação.">
              <Input id="next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={10} />
            </Field>
            <Field label="Repita a nova senha" htmlFor="confirm">
              <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </Field>
            {error && <Notice tone="danger">{error}</Notice>}
            {done && <Notice tone="success">Senha alterada. Abrindo o sistema…</Notice>}
            <Button type="submit" className="w-full" disabled={loading || done}>
              {loading ? "Salvando…" : "Salvar nova senha"}
            </Button>
          </form>
          {!firstAccess && (
            <Link href="/" className="mt-4 block text-center text-sm text-ink-3 hover:text-ink">
              Voltar sem trocar
            </Link>
          )}
          {firstAccess && (
            <button
              onClick={() => api("/api/auth/logout", { method: "POST", body: {} }).finally(() => (window.location.href = "/login"))}
              className="mt-4 block w-full text-center text-sm text-ink-3 hover:text-ink"
            >
              Sair
            </button>
          )}
        </div>
      </main>
    </ToastProvider>
  );
}
