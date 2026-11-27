"use client";

import Link from "next/link";
import { useState } from "react";
import { LogIn, ShieldCheck } from "lucide-react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { useAdminEnv } from "../_components/env";
import { JettWordmark } from "@/components/brand/JettLogo";

export function AdminLoginForm({ changed, demoHint }: { changed: boolean; demoHint?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const env = useAdminEnv();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await env.call("/api/admin/auth/login", { email, password });
      env.go(env.base);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar.");
      setLoading(false);
    }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar p-6">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-7 shadow-[var(--shadow-pop)]">
        <div className="mb-6 flex items-center gap-2">
          <JettWordmark className="h-9 w-auto text-sidebar" />
          <span className="rounded-md bg-sidebar px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">Admin</span>
        </div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-ink">
          <ShieldCheck className="size-5 text-brand" aria-hidden /> Painel de administração
        </h1>
        <p className="mt-1 text-sm text-ink-3">Acesso só da equipe do Jett.</p>
        {changed && <Notice tone="success" className="mt-4">Senha trocada. Entre com a senha nova.</Notice>}
        {demoHint && <Notice tone="warning" className="mt-4">{demoHint}</Notice>}
        <form onSubmit={submit} className="mt-5 space-y-4">
          <Field label="E-mail" htmlFor="a-email">
            <Input id="a-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Senha" htmlFor="a-pw">
            <Input id="a-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          {error && <Notice tone="danger">{error}</Notice>}
          <Button type="submit" className="w-full" loading={loading} icon={<LogIn className="size-4" />}>
            Entrar
          </Button>
          <Link href={`${env.base}/esqueci-senha`} className="block text-center text-sm font-medium text-brand-700 hover:underline">
            Esqueci minha senha
          </Link>
        </form>
      </div>
    </div>
  );
}
