"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, MailCheck } from "lucide-react";
import { Button, Card, CardBody, Checkbox, Field, Input, Notice, Select, ToastProvider } from "@/components/ui";
import { api } from "@/lib/api";
import { formatBRL } from "@/lib/money";
import { PLAN } from "@/lib/plans";

const SEGMENTS = ["Roupas e acessórios", "Calçados", "Esporte e lazer", "Beleza e cuidados", "Casa e decoração", "Eletrônicos e informática", "Alimentos e bebidas", "Pet shop", "Papelaria e presentes", "Outro"];
const TIMEZONES: [string, string][] = [
  ["America/Sao_Paulo", "Brasília (SP, RJ, MG, Sul, GO, DF)"],
  ["America/Bahia", "Bahia"],
  ["America/Fortaleza", "Ceará, RN, PB, PI, MA"],
  ["America/Recife", "Pernambuco, Alagoas, Sergipe"],
  ["America/Belem", "Pará, Amapá, Tocantins"],
  ["America/Manaus", "Amazonas, Roraima"],
  ["America/Cuiaba", "Mato Grosso, Mato Grosso do Sul"],
  ["America/Porto_Velho", "Rondônia"],
  ["America/Rio_Branco", "Acre"],
  ["America/Noronha", "Fernando de Noronha"],
];

export function SignupForm() {
  const plan = PLAN.id;
  const cycle = "MENSAL";
  const [f, setF] = useState({ company: "", segment: "", document: "", timezone: "America/Sao_Paulo", name: "", email: "", password: "", confirm: "", terms: false, website: "" });
  const [pending, setPending] = useState<{ id: string; email: string; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.password !== f.confirm) return setError("As senhas não conferem.");
    setLoading(true);
    try {
      const r = await api<{ id: string; email: string; devCode?: string }>("/api/public/signup/start", { body: { company: f.company, segment: f.segment, document: f.document, timezone: f.timezone, name: f.name, email: f.email, password: f.password, plan, cycle, terms: f.terms, website: f.website } });
      setPending(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível continuar.");
    } finally {
      setLoading(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending) return;
    setError(null);
    setLoading(true);
    try {
      await api("/api/public/signup/verify", { body: { id: pending.id, code } });
      // passo opcional do cadastro: conectar a loja virtual; de lá a pessoa segue para o pagamento
      window.location.href = "/configuracoes?tab=loja&inicio=1";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Código incorreto.");
      setLoading(false);
    }
  };

  return (
    <ToastProvider>
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-semibold text-ink">Assinar o Jett</h1>
        <p className="mt-1 text-sm text-ink-3">Leva poucos minutos. Você vira o administrador e depois adiciona a equipe.</p>
      </div>

      <div className="mb-5 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
        <p className="font-semibold text-ink">Plano {PLAN.name}: {formatBRL(PLAN.monthlyCents)}/mês, com tudo incluído</p>
        <p className="text-xs text-ink-3">
          Depois de criar a conta você paga por Pix; o sistema é liberado quando o pagamento for confirmado.{" "}
          <Link href="/planos" className="font-medium text-brand-700 hover:underline">
            Ver o que está incluído
          </Link>
        </p>
      </div>

      <Card>
        <CardBody>
          {!pending ? (
            <form onSubmit={start} className="space-y-4" noValidate>
              <Field label="Nome da loja" htmlFor="s-company" required hint="Aparece para os clientes no chat e nos e-mails.">
                <Input id="s-company" autoComplete="organization" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} required />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="O que a loja vende" htmlFor="s-seg" hint="Ajuda a IA a falar do jeito da loja.">
                  <Select id="s-seg" value={f.segment} onChange={(e) => setF({ ...f, segment: e.target.value })}>
                    <option value="">Escolha…</option>
                    {SEGMENTS.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="CNPJ ou CPF" htmlFor="s-doc" hint="Opcional. Vai na fatura.">
                  <Input id="s-doc" inputMode="numeric" value={f.document} onChange={(e) => setF({ ...f, document: e.target.value })} />
                </Field>
              </div>
              <Field label="Fuso horário da loja" htmlFor="s-tz" hint="Usado no horário dos avisos e dos relatórios.">
                <Select id="s-tz" value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>
                  {TIMEZONES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Seu nome" htmlFor="s-name" required>
                  <Input id="s-name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
                </Field>
                <Field label="Seu e-mail" htmlFor="s-email" required hint="Enviamos um código para confirmar.">
                  <Input id="s-email" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Senha" htmlFor="s-pw" required hint="Pelo menos 10 caracteres, com letras e números. Com 20 ou mais, vale qualquer combinação.">
                  <Input id="s-pw" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
                </Field>
                <Field label="Repita a senha" htmlFor="s-pw2" required>
                  <Input id="s-pw2" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required />
                </Field>
              </div>
              {/* armadilha para robôs: invisível para pessoas */}
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
              <Checkbox
                checked={f.terms}
                onChange={(v) => setF({ ...f, terms: v })}
                label={
                  <>
                    Li e aceito os{" "}
                    <Link href="/termos" target="_blank" className="text-brand-700 underline">
                      termos de uso
                    </Link>{" "}
                    e a{" "}
                    <Link href="/privacidade" target="_blank" className="text-brand-700 underline">
                      política de privacidade
                    </Link>
                  </>
                }
              />
              {error && <Notice tone="danger">{error}</Notice>}
              <div className="flex justify-end border-t border-line-2 pt-4">
                <Button type="submit" loading={loading}>
                  Continuar <ArrowRight className="size-4" />
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={verify} className="space-y-4">
              <p className="flex items-start gap-2 text-sm text-ink-2">
                <MailCheck className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                <span>
                  Enviamos um código de 6 números para <strong>{pending.email}</strong>. Ele vale por 15 minutos. Confira também a caixa de spam.
                </span>
              </p>
              <Field label="Código" htmlFor="s-code">
                <Input id="s-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="max-w-40 text-center font-mono text-lg tracking-[0.3em]" autoFocus />
              </Field>
              {pending.devCode && <Notice tone="warning">Ambiente de desenvolvimento: o e-mail não é enviado de verdade. O código é {pending.devCode}.</Notice>}
              {error && <Notice tone="danger">{error}</Notice>}
              <div className="flex items-center justify-between gap-2 border-t border-line-2 pt-4">
                <Button type="button" variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => (setPending(null), setCode(""), setError(null))}>
                  Corrigir dados
                </Button>
                <Button type="submit" loading={loading} disabled={code.length !== 6}>
                  Criar a conta e ver o pagamento
                </Button>
              </div>
            </form>
          )}
        </CardBody>
      </Card>
      <p className="mt-4 text-center text-sm text-ink-3">
        Já tem conta?{" "}
        <Link href="/login" className="font-medium text-brand-700 hover:underline">
          Entrar
        </Link>
      </p>
    </ToastProvider>
  );
}
