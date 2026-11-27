"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LogIn, MailCheck } from "lucide-react";
import { Button, Card, CardBody, Field, Input, Notice } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { forgotPassword, isUserActive } from "@/mockup/extra-real";
import { PublicFrame, SimHint } from "../_components/PublicFrame";

export default function EntrarPage() {
  const { state, run } = useMock();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "esqueci" | "enviado">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const [resetLink, setResetLink] = useState<string | null>(null);

  const login = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const key = email.trim().toLowerCase();
    if ((attempts[key] ?? 0) >= 5) return setError("Muitas tentativas. Aguarde alguns minutos ou use “Esqueci minha senha”.");
    const u = state.users.find((x) => x.email.toLowerCase() === key);
    if (!u || password.length < 1) {
      setAttempts({ ...attempts, [key]: (attempts[key] ?? 0) + 1 });
      return setError("E-mail ou senha incorretos.");
    }
    if (!isUserActive(state, u.id)) return setError("Seu acesso foi bloqueado pelo administrador da empresa.");
    run((d) => (d.currentUserId = u.id), `Bem-vindo(a), ${u.name.split(" ")[0]}.`);
    router.push("/mockup");
  };

  const forgot = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const r = run((d) => forgotPassword(d, email));
    if (r === undefined) return;
    setResetLink(r ? `/mockup-publico/redefinir/${r.id}` : null);
    setMode("enviado");
  };

  return (
    <PublicFrame brand="xiters">
      <div className="mx-auto max-w-sm">
        {mode === "login" && (
          <>
            <h1 className="text-2xl font-semibold text-ink">Entrar</h1>
            <p className="mt-1 text-sm text-ink-3">Use o e-mail e a senha que você criou pelo convite.</p>
            <Card className="mt-6">
              <CardBody>
                <form onSubmit={login} className="space-y-4">
                  <Field label="E-mail" htmlFor="l-email">
                    <Input id="l-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </Field>
                  <Field label="Senha" htmlFor="l-pw">
                    <Input id="l-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  </Field>
                  {error && <Notice tone="danger">{error}</Notice>}
                  <Button type="submit" className="w-full" icon={<LogIn className="size-4" />}>
                    Entrar
                  </Button>
                  <button type="button" onClick={() => (setMode("esqueci"), setError(null))} className="block w-full text-center text-sm font-medium text-brand-700 hover:underline">
                    Esqueci minha senha
                  </button>
                </form>
              </CardBody>
            </Card>
            <SimHint className="mt-4">Na demonstração a senha não é conferida: use um e-mail da equipe (ex.: gestor@jett.local) e qualquer senha. No uso real, a tela não mostra contas de teste.</SimHint>
            <p className="mt-4 text-center text-sm text-ink-3">
              Empresa nova?{" "}
              <Link href="/mockup-publico/cadastro" className="font-medium text-brand-700 hover:underline">
                Criar conta
              </Link>
            </p>
          </>
        )}

        {mode === "esqueci" && (
          <>
            <button onClick={() => setMode("login")} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink">
              <ArrowLeft className="size-4" /> Voltar
            </button>
            <h1 className="text-2xl font-semibold text-ink">Esqueci minha senha</h1>
            <p className="mt-1 text-sm text-ink-3">Enviamos um link para você criar uma senha nova.</p>
            <Card className="mt-6">
              <CardBody>
                <form onSubmit={forgot} className="space-y-4">
                  <Field label="E-mail" htmlFor="f-email">
                    <Input id="f-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </Field>
                  <Button type="submit" className="w-full">
                    Enviar link
                  </Button>
                </form>
              </CardBody>
            </Card>
          </>
        )}

        {mode === "enviado" && (
          <>
            <MailCheck className="size-10 text-brand" aria-hidden />
            <h1 className="mt-3 text-2xl font-semibold text-ink">Confira seu e-mail</h1>
            <p className="mt-2 text-sm text-ink-2">Se existir uma conta com {email.trim()}, ela vai receber um link válido por 1 hora. Por segurança, não dizemos se o e-mail tem cadastro.</p>
            <SimHint className="mt-4">
              {resetLink ? (
                <>
                  Na demonstração nenhum e-mail sai. O link seria:{" "}
                  <Link href={resetLink} className="font-medium underline">
                    criar nova senha
                  </Link>
                  .
                </>
              ) : (
                "Na demonstração: esse e-mail não pertence a ninguém da equipe (ou o acesso está bloqueado), então nenhum link seria enviado."
              )}
            </SimHint>
            <Button variant="secondary" className="mt-6" onClick={() => setMode("login")}>
              Voltar para entrar
            </Button>
          </>
        )}
      </div>
    </PublicFrame>
  );
}
