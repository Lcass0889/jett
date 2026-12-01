"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, CardBody, Field, Input, Notice } from "@/components/ui";
import { api } from "@/lib/api";

export function InviteForm({ token, info }: { token: string; info: { name: string; email: string; role: string; orgName: string } }) {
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
      await api("/api/auth/convite", { body: { token, password: pw } });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível aceitar o convite.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <h1 className="text-2xl font-semibold text-ink">Boas-vindas à equipe da {info.orgName}</h1>
      <p className="mt-2 text-sm text-ink-2">
        Olá, {info.name}! Você recebeu um convite para entrar como <strong>{info.role}</strong>. Crie a sua senha para começar.
      </p>
      <Card className="mt-6">
        <CardBody>
          {done ? (
            <div className="space-y-4">
              <Notice tone="success" title="Pronto, sua conta foi criada">
                Entre com {info.email} e a senha que você acabou de criar.
              </Notice>
              <Link href="/login" className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-600">
                Entrar no Jett
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <Field label="E-mail de acesso" htmlFor="c-email">
                <Input id="c-email" value={info.email} readOnly />
              </Field>
              <Field label="Crie uma senha" htmlFor="c-pw" hint="Pelo menos 10 caracteres, com letras e números. Com 20 ou mais, vale qualquer combinação.">
                <Input id="c-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
              </Field>
              <Field label="Repita a senha" htmlFor="c-pw2">
                <Input id="c-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
              </Field>
              {error && <Notice tone="danger">{error}</Notice>}
              <Button type="submit" className="w-full" loading={loading}>
                Criar senha e entrar
              </Button>
            </form>
          )}
        </CardBody>
      </Card>
    </>
  );
}
