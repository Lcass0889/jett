"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { useAdminEnv } from "../_components/env";
import { AdminAuthFrame } from "../_components/AdminAuthFrame";

export function AdminResetForm({ token }: { token: string }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const env = useAdminEnv();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw !== pw2) return setError("As senhas não conferem.");
    setLoading(true);
    try {
      await env.call("/api/admin/auth/reset", { token, password: pw });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível trocar a senha.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <AdminAuthFrame title="Criar nova senha">
      {!token ? (
        <Notice tone="warning" className="mt-5">
          Link incompleto. Abra o link do e-mail de novo ou peça outro em{" "}
          <Link href={`${env.base}/esqueci-senha`} className="font-semibold underline">
            Esqueci minha senha
          </Link>
          .
        </Notice>
      ) : done ? (
        <div className="mt-5 space-y-4">
          <Notice tone="success" title="Senha trocada">
            Por segurança, encerramos os acessos abertos ao painel.
          </Notice>
          <Link href={`${env.base}/entrar`} className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-600">
            Entrar com a nova senha
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-4">
          <Field label="Nova senha" htmlFor="ar-pw" hint="Pelo menos 10 caracteres, com letras e números. Com 20 ou mais, vale qualquer combinação.">
            <Input id="ar-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
          </Field>
          <Field label="Repita a nova senha" htmlFor="ar-pw2">
            <Input id="ar-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
          </Field>
          {error && <Notice tone="danger">{error}</Notice>}
          <Button type="submit" className="w-full" loading={loading}>
            Salvar nova senha
          </Button>
        </form>
      )}
    </AdminAuthFrame>
  );
}
