"use client";

import { useState } from "react";
import { Button, Card, CardBody, CardHeader, Field, Input, Notice } from "@/components/ui";
import { useAdminEnv } from "./env";

/** Troca da senha do painel. `forced`: primeiro acesso com senha temporária (nada mais abre antes). */
export function ChangePassword({ forced }: { forced?: boolean }) {
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const env = useAdminEnv();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.next !== f.confirm) return setError("As senhas novas não conferem.");
    setLoading(true);
    try {
      await env.call("/api/admin/command", { type: "changePassword", current: f.current, next: f.next });
      env.go(`${env.base}/entrar?trocada=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível trocar a senha.");
      setLoading(false);
    }
  };
  return (
    <Card className={forced ? "mx-auto max-w-md" : undefined}>
      <CardHeader title={forced ? "Crie a sua senha" : "Trocar a minha senha"} subtitle={forced ? "Você entrou com uma senha temporária. Defina a sua para usar o painel." : undefined} />
      <CardBody>
        <form onSubmit={submit} className="space-y-4">
          <Field label={forced ? "Senha temporária" : "Senha atual"} htmlFor="cp-cur">
            <Input id="cp-cur" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required />
          </Field>
          <Field label="Nova senha" htmlFor="cp-new" hint="Pelo menos 10 caracteres, com letras e números. Com 20 ou mais, vale qualquer combinação.">
            <Input id="cp-new" type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required />
          </Field>
          <Field label="Repita a nova senha" htmlFor="cp-new2">
            <Input id="cp-new2" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required />
          </Field>
          {error && <Notice tone="danger">{error}</Notice>}
          <Button type="submit" loading={loading}>
            Salvar senha
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
