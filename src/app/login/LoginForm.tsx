"use client";

import Link from "next/link";
import { useState } from "react";
import { FlaskConical, LogIn } from "lucide-react";
import { Button, Field, Input, Notice, ToastProvider } from "@/components/ui";
import { api } from "@/lib/api";
import { JettWordmark } from "@/components/brand/JettLogo";

const DEMO = [
  { email: "admin@xiters.local", role: "Administrador", name: "Ana Souza" },
  { email: "gestor@xiters.local", role: "Gestor", name: "Gustavo Lima" },
  { email: "operador@xiters.local", role: "Operador/vendedor", name: "Olívia Ramos" },
  { email: "admin@horizonte.local", role: "Admin de outra organização", name: "Bruno Teixeira" },
];

export function LoginForm({ next, demo }: { next: string; demo: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submit = async (e?: React.FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api("/api/auth/login", { body: creds ?? { email, password } });
      window.location.href = next;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao entrar.");
      setLoading(false);
    }
  };
  return (
    <ToastProvider>
      <div className="grid min-h-screen lg:grid-cols-2">
        <div className="hidden flex-col justify-between bg-[#1b78b5] p-10 text-white lg:flex">
          <JettWordmark className="h-14 w-auto self-start text-white" />
          <div>
            <h1 className="max-w-md text-3xl font-semibold leading-tight">Vendas, atendimento, estoque e relacionamento em um só lugar.</h1>
            <p className="mt-3 max-w-md text-white/85">IA com regras claras: consulta dados autorizados, propõe ações e deixa o responsável no controle. Cálculos feitos pelo motor determinístico, não pelo modelo.</p>
          </div>
          <p className="text-xs text-white/75">{demo ? "Ambiente de demonstração — dados fictícios." : "Acesso da equipe da loja."}</p>
        </div>
        <div className="flex items-center justify-center p-6">
          <div className="w-full max-w-sm">
            {/* no celular o painel escuro some: o logo vem para cima do formulário */}
            <JettWordmark className="mb-8 h-10 w-auto text-[#1b78b5] lg:hidden" />
            <h2 className="text-2xl font-semibold">Entrar</h2>
            <p className="mt-1 text-sm text-ink-3">Use sua conta da organização.</p>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <Field label="E-mail" htmlFor="email">
                <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </Field>
              <Field label="Senha" htmlFor="password">
                <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
              {error && <Notice tone="danger">{error}</Notice>}
              <Button type="submit" className="w-full !bg-[#1b78b5] !text-white hover:!bg-[#2186c7]" loading={loading} icon={<LogIn className="size-4" />}>
                Entrar
              </Button>
              <Link href="/esqueci-senha" className="block text-center text-sm font-medium text-[#1b78b5] hover:underline">
                Esqueci minha senha
              </Link>
            </form>
            <p className="mt-6 border-t border-line-2 pt-5 text-center text-sm text-ink-3">
              Sua loja ainda não usa o Jett?{" "}
              <Link href="/planos" className="font-semibold text-[#1b78b5] hover:underline">
                Conheça os planos
              </Link>
            </p>
            {demo && (
              <div className="mt-8 rounded-xl border border-amber-200 bg-warn-50 p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-warn">
                  <FlaskConical className="size-4" /> Modo local de demonstração
                </p>
                <p className="mt-1 text-xs text-warn">Contas fictícias criadas pelo seed (senha <code>xiters123</code>). Desativado em produção (DEMO_LOGIN).</p>
                <div className="mt-3 space-y-1.5">
                  {DEMO.map((d) => (
                    <button key={d.email} type="button" disabled={loading} onClick={() => submit(undefined, { email: d.email, password: "xiters123" })} className="flex w-full items-center justify-between rounded-lg bg-surface px-3 py-2 text-left text-sm hover:bg-canvas disabled:opacity-50">
                      <span>
                        <span className="block font-medium text-ink">{d.name}</span>
                        <span className="block text-xs text-ink-3">{d.email}</span>
                      </span>
                      <span className="text-xs text-ink-3">{d.role}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ToastProvider>
  );
}
