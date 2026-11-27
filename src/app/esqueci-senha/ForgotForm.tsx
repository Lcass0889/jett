"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, CardBody, Field, Input, Notice } from "@/components/ui";
import { api } from "@/lib/api";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api("/api/auth/forgot", { body: { email } });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <h1 className="text-2xl font-semibold text-ink">Esqueci minha senha</h1>
      <p className="mt-1 text-sm text-ink-3">Informe o e-mail que você usa para entrar. Enviamos um link para criar uma nova senha.</p>
      <Card className="mt-6">
        <CardBody>
          {sent ? (
            <Notice tone="success" title="Confira seu e-mail">
              Se houver uma conta com esse e-mail, o link chega em alguns minutos. Ele vale por 1 hora. Confira também a caixa de spam.
            </Notice>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <Field label="E-mail" htmlFor="f-email">
                <Input id="f-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </Field>
              {error && <Notice tone="danger">{error}</Notice>}
              <Button type="submit" className="w-full" loading={loading}>
                Enviar link
              </Button>
            </form>
          )}
        </CardBody>
      </Card>
      <p className="mt-4 text-center text-sm text-ink-3">
        <Link href="/login" className="font-medium text-brand-700 hover:underline">
          Voltar para entrar
        </Link>
      </p>
    </>
  );
}
