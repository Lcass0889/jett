"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Building2, Check, MailCheck, Rocket, Store, UserRound } from "lucide-react";
import { Button, Card, CardBody, Checkbox, Field, Input, Notice, Select, cx } from "@/components/ui";
import { passwordProblems } from "@/mockup/extra-real";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { formatBRL } from "@/lib/money";
import { PLANS, planOf, PLAN_IDS, TRIAL_DAYS, addDays, fmtDate, priceOf, startTrial, type Cycle, type PlanId } from "@/mockup/billing";
import { today } from "@/mockup/logic";
import { PasswordRules, PublicFrame, SimHint } from "../_components/PublicFrame";
import { StoreConnectFlow } from "@/mockup/StoreConnect";
import { STORE_PLATFORMS, readStore } from "@/mockup/extra-loja";

const STEPS = [
  { label: "Empresa", icon: Building2 },
  { label: "Seu acesso", icon: UserRound },
  { label: "Confirmar e-mail", icon: MailCheck },
  { label: "Sua loja", icon: Store },
  { label: "Pronto", icon: Rocket },
];

export default function CadastroPage() {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [co, setCo] = useState({ name: "", segment: "Varejo", cnpj: "", tz: "America/Sao_Paulo" });
  const [me, setMe] = useState({ name: "", email: "", password: "", confirm: "", terms: false });
  const [code] = useState(() => String(100000 + Math.floor(Math.random() * 900000)));
  const [typed, setTyped] = useState("");
  const problems = passwordProblems(me.password, me.email || undefined);
  const { state, run } = useMock();
  const [planParam] = useQueryParam("plano", "UNICO");
  const [cycleParam] = useQueryParam("ciclo", "MENSAL");
  const [plan, setPlan] = useState<PlanId>(PLAN_IDS.includes(planParam as PlanId) ? (planParam as PlanId) : "UNICO");
  const [cycle, setCycle] = useState<Cycle>(cycleParam === "ANUAL" ? "ANUAL" : "MENSAL");
  const trialEnd = fmtDate(addDays(today(state), TRIAL_DAYS));
  const storeLink = readStore(state);
  const [storeDone, setStoreDone] = useState(false);
  const LAST = STEPS.length - 1;

  const next = () => {
    setError(null);
    if (step === 0) {
      if (co.name.trim().length < 2) return setError("Informe o nome da empresa.");
      if (co.cnpj && co.cnpj.replace(/\D/g, "").length !== 14) return setError("O CNPJ precisa ter 14 números (ou deixe em branco).");
    }
    if (step === 1) {
      if (me.name.trim().length < 2) return setError("Informe seu nome.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(me.email)) return setError("E-mail inválido.");
      if (problems.length) return setError(`A senha precisa de: ${problems.join(", ")}.`);
      if (me.password !== me.confirm) return setError("As senhas não conferem.");
      if (!me.terms) return setError("Aceite os termos de uso e a política de privacidade.");
    }
    if (step === 2 && typed.trim() !== code) return setError("Código incorreto.");
    if (step === 2) run((d) => startTrial(d, plan, cycle));
    setStep(step + 1);
  };

  return (
    <PublicFrame brand="xiters">
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-semibold text-ink">Criar a conta da sua empresa</h1>
        <p className="mt-1 text-sm text-ink-3">Leva poucos minutos. Você vira o administrador e depois convida a equipe.</p>
      </div>

      {step < 3 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-ink">
              {TRIAL_DAYS} dias grátis no plano {planOf(plan).name}
            </p>
            <p className="text-xs text-ink-3">
              Sem cartão. Depois, {formatBRL(priceOf(plan, cycle))}/{cycle === "ANUAL" ? "ano" : "mês"} se você continuar.{" "}
              <Link href="/mockup-publico/planos" className="font-medium text-brand-700 hover:underline">
                Comparar planos
              </Link>
            </p>
          </div>
          <div className="flex gap-2">
            <Select aria-label="Plano" value={plan} onChange={(e) => setPlan(e.target.value as PlanId)} className="!w-40">
              {PLAN_IDS.map((id) => (
                <option key={id} value={id}>
                  {planOf(id).name}
                </option>
              ))}
            </Select>
            <Select aria-label="Cobrança" value={cycle} onChange={(e) => setCycle(e.target.value as Cycle)} className="!w-32">
              <option value="MENSAL">Mensal</option>
              <option value="ANUAL">Anual</option>
            </Select>
          </div>
        </div>
      )}

      <ol className="mb-6 grid grid-cols-5 gap-2" aria-label="Etapas">
        {STEPS.map((s, i) => (
          <li key={s.label} className="flex flex-col items-center gap-1.5 text-center">
            <span className={cx("grid size-8 place-items-center rounded-full border text-xs font-semibold", i < step ? "border-ok bg-ok text-white" : i === step ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-3")} aria-current={i === step ? "step" : undefined}>
              {i < step ? <Check className="size-4" aria-hidden /> : <s.icon className="size-4" aria-hidden />}
            </span>
            <span className={cx("text-[11px] sm:text-xs", i === step ? "font-semibold text-ink" : "text-ink-3")}>{s.label}</span>
          </li>
        ))}
      </ol>

      <Card>
        <CardBody className="space-y-4">
          {step === 0 && (
            <>
              <Field label="Nome da empresa" htmlFor="c-nome" required hint="Aparece para os clientes no chat e nos e-mails.">
                <Input id="c-nome" value={co.name} onChange={(e) => setCo({ ...co, name: e.target.value })} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Segmento" htmlFor="c-seg">
                  <Select id="c-seg" value={co.segment} onChange={(e) => setCo({ ...co, segment: e.target.value })}>
                    {["Varejo", "Moda e calçados", "Artigos esportivos", "Alimentos e bebidas", "Distribuidora / atacado", "Serviços", "Outro"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="CNPJ" htmlFor="c-cnpj" hint="Opcional.">
                  <Input id="c-cnpj" inputMode="numeric" value={co.cnpj} onChange={(e) => setCo({ ...co, cnpj: e.target.value })} />
                </Field>
              </div>
              <Field label="Fuso horário" htmlFor="c-tz" hint="Usado em prazos, vencimentos e relatórios do dia.">
                <Select id="c-tz" value={co.tz} onChange={(e) => setCo({ ...co, tz: e.target.value })}>
                  <option value="America/Sao_Paulo">Brasília (São Paulo, Rio, Sul, Nordeste)</option>
                  <option value="America/Manaus">Amazonas</option>
                  <option value="America/Cuiaba">Mato Grosso</option>
                  <option value="America/Rio_Branco">Acre</option>
                  <option value="America/Noronha">Fernando de Noronha</option>
                </Select>
              </Field>
            </>
          )}

          {step === 1 && (
            <>
              <Field label="Seu nome" htmlFor="u-nome" required>
                <Input id="u-nome" autoComplete="name" value={me.name} onChange={(e) => setMe({ ...me, name: e.target.value })} />
              </Field>
              <Field label="Seu e-mail de trabalho" htmlFor="u-email" required>
                <Input id="u-email" type="email" autoComplete="email" value={me.email} onChange={(e) => setMe({ ...me, email: e.target.value })} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Senha" htmlFor="u-pw" required>
                  <Input id="u-pw" type="password" autoComplete="new-password" value={me.password} onChange={(e) => setMe({ ...me, password: e.target.value })} />
                </Field>
                <Field label="Repita a senha" htmlFor="u-pw2" required>
                  <Input id="u-pw2" type="password" autoComplete="new-password" value={me.confirm} onChange={(e) => setMe({ ...me, confirm: e.target.value })} />
                </Field>
              </div>
              <PasswordRules problems={problems} typed={me.password.length > 0} />
              <Checkbox
                checked={me.terms}
                onChange={(v) => setMe({ ...me, terms: v })}
                label={
                  <>
                    Li e aceito os{" "}
                    <Link href="/mockup-publico/termos" target="_blank" className="text-brand-700 underline">
                      termos de uso
                    </Link>{" "}
                    e a{" "}
                    <Link href="/mockup-publico/privacidade" target="_blank" className="text-brand-700 underline">
                      política de privacidade
                    </Link>
                  </>
                }
              />
            </>
          )}

          {step === 2 && (
            <>
              <p className="text-sm text-ink-2">
                Enviamos um código de 6 números para <strong>{me.email}</strong>. Ele vale por 10 minutos.
              </p>
              <Field label="Código" htmlFor="u-code">
                <Input id="u-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={typed} onChange={(e) => setTyped(e.target.value)} className="max-w-40 text-center font-mono text-lg tracking-[0.3em]" />
              </Field>
              <SimHint>Na demonstração nenhum e-mail sai. O código seria {code}.</SimHint>
            </>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-ink">Conecte a sua loja virtual</h2>
                <p className="mt-0.5 text-sm text-ink-3">Opcional, leva um minuto. Se a empresa não vende pela internet, pule este passo.</p>
              </div>
              {storeLink && !storeDone ? (
                <Notice tone="success" title={`Loja já conectada: ${STORE_PLATFORMS[storeLink.platform].name}`}>
                  {storeLink.storeUrl}. Para trocar, use Configurações → Integrações.
                </Notice>
              ) : (
                <StoreConnectFlow onDone={() => setStoreDone(true)} onSkip={() => setStep(LAST)} skipLabel="Não tenho loja virtual / conectar depois" />
              )}
            </div>
          )}

          {step === LAST && (
            <div className="space-y-4">
              <Notice tone="success" title={`${co.name || "Sua empresa"} está criada`}>
                Você é o administrador. O teste grátis do plano {planOf(plan).name} vai até {trialEnd}. Nenhuma cobrança antes disso; avisamos por e-mail 3 dias antes. O plano fica em Configurações → Plano e cobrança.
              </Notice>
              <ol className="space-y-2 text-sm text-ink-2">
                <li>1. Convidar a equipe (cada pessoa cria a própria senha).</li>
                <li>
                  2.{" "}
                  {storeLink
                    ? `Loja virtual conectada (${STORE_PLATFORMS[storeLink.platform].name}): produtos, estoque, pedidos e clientes já estão chegando.`
                    : "Conectar a loja virtual (Configurações → Integrações) ou importar produtos, saldos e clientes por planilha."}
                </li>
                <li>3. Publicar a política de privacidade.</li>
                <li>4. Conectar a IA e o envio de e-mail.</li>
                <li>5. Abrir o chat para os clientes.</li>
              </ol>
              <SimHint>Na demonstração a empresa não é criada de verdade: o botão abaixo leva para a Loja Movimento de demonstração.</SimHint>
            </div>
          )}

          {error && <Notice tone="danger">{error}</Notice>}

          {(step !== 3 || storeDone || storeLink) && (
          <div className="flex items-center justify-between gap-2 border-t border-line-2 pt-4">
            {step > 0 && step < 3 ? (
              <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => setStep(step - 1)}>
                Voltar
              </Button>
            ) : (
              <span />
            )}
            {step < LAST ? (
              <Button onClick={next}>
                {step === 2 ? "Confirmar" : "Continuar"} <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Link href="/mockup/uso-real" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
                Ir para o painel <ArrowRight className="size-4" />
              </Link>
            )}
          </div>
          )}
        </CardBody>
      </Card>
      <p className="mt-4 text-center text-sm text-ink-3">
        Já tem conta?{" "}
        <Link href="/mockup-publico/entrar" className="font-medium text-brand-700 hover:underline">
          Entrar
        </Link>
      </p>
    </PublicFrame>
  );
}
