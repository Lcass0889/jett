"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { AdminAuthFrame } from "../_components/AdminAuthFrame";

export function AdminForgotForm({ mailReady }: { mailReady: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api("/api/admin/auth/forgot", { body: { email } });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <AdminAuthFrame title="Esqueci minha senha" subtitle="Informe o e-mail do seu acesso ao painel. Enviamos um link para criar uma senha nova.">
      {!mailReady && (
        <Notice tone="warning" className="mt-4">
          O envio de e-mails do sistema ainda não está configurado, então o link pode não chegar. Nesse caso, outra pessoa do painel (ou o suporte técnico) gera uma senha temporária para você.
        </Notice>
      )}
      {sent ? (
        <Notice tone="success" title="Confira seu e-mail" className="mt-5">
          Se esse e-mail tiver acesso ao painel, o link chega em alguns minutos. Ele vale por 1 hora. Confira também a caixa de spam.
        </Notice>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-4">
          <Field label="E-mail" htmlFor="af-email">
            <Input id="af-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          {error && <Notice tone="danger">{error}</Notice>}
          <Button type="submit" className="w-full" loading={loading}>
            Enviar link
          </Button>
        </form>
      )}
      <p className="mt-5 text-center text-sm">
        <Link href="/admin/entrar" className="font-medium text-brand-700 hover:underline">
          Voltar para entrar
        </Link>
      </p>
    </AdminAuthFrame>
  );
}
