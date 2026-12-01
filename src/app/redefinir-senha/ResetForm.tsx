"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, CardBody, Field, Input, Notice } from "@/components/ui";
import { api } from "@/lib/api";

export function ResetForm({ token }: { token: string }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw !== pw2) return setError("As senhas não conferem.");
    setLoading(true);
    try {
      await api("/api/auth/reset", { body: { token, password: pw } });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível trocar a senha.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <h1 className="text-2xl font-semibold text-ink">Criar nova senha</h1>
      <Card className="mt-6">
        <CardBody>
          {!token ? (
            <Notice tone="warning">
              Link incompleto. Abra o link do e-mail de novo ou peça outro em{" "}
              <Link href="/esqueci-senha" className="font-semibold underline">
                Esqueci minha senha
              </Link>
              .
            </Notice>
          ) : done ? (
            <div className="space-y-4">
              <Notice tone="success" title="Senha trocada">
                Por segurança, encerramos os acessos abertos em outros aparelhos.
              </Notice>
              <Link href="/login" className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-600">
                Entrar com a nova senha
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <Field label="Nova senha" htmlFor="r-pw" hint="Pelo menos 10 caracteres, com letras e números. Com 20 ou mais, vale qualquer combinação.">
                <Input id="r-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
              </Field>
              <Field label="Repita a nova senha" htmlFor="r-pw2">
                <Input id="r-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
              </Field>
              {error && <Notice tone="danger">{error}</Notice>}
              <Button type="submit" className="w-full" loading={loading}>
                Salvar nova senha
              </Button>
            </form>
          )}
        </CardBody>
      </Card>
    </>
  );
}
