"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Building2, Check, MailCheck, Rocket, Store, UserRound } from "lucide-react";
import { Button, Card, CardBody, Checkbox, Field, Input, Notice, Select, cx } from "@/components/ui";
import { passwordProblems } from "@/mockup/extra-real";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { formatBRL } from "@/lib/money";
import { planOf, PLAN_IDS, fmtDate, priceOf, readBilling, startPending, type PlanId } from "@/mockup/billing";
import { readAdmin } from "@/mockup/admin";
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
  const plan: PlanId = PLAN_IDS.includes(planParam as PlanId) ? (planParam as PlanId) : "UNICO";
  const firstInvoice = readBilling(state).invoices.find((i) => i.state === "ABERTA");
  const pix = readAdmin(state).settings;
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
      if (state.users.some((u) => u.email.toLowerCase() === me.email.trim().toLowerCase())) return setError("Já existe uma conta com esse e-mail. Use “Entrar”.");
      if (!me.terms) return setError("Aceite os termos de uso e a política de privacidade.");
    }
    if (step === 2 && typed.trim() !== code) return setError("Código incorreto.");
    if (step === 2)
      run((d) => {
        startPending(d, plan);
        // quem assina vira administrador(a) e já entra no sistema
        const id = `u_${Date.now().toString(36)}`;
        d.users.push({ id, name: me.name.trim(), email: me.email.trim().toLowerCase(), role: "ADMIN" });
        d.currentUserId = id;
        d.signedOut = false;
      });
    setStep(step + 1);
  };

  return (
    <PublicFrame brand="xiters">
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-semibold text-ink">Assinar o Jett</h1>
        <p className="mt-1 text-sm text-ink-3">Leva poucos minutos. Você vira o administrador e depois convida a equipe.</p>
      </div>

      {step < 3 && (
        <div className="mb-6 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          <p className="font-semibold text-ink">
            Plano {planOf(plan).name}: {formatBRL(priceOf(plan, "MENSAL"))}/mês
          </p>
          <p className="text-xs text-ink-3">
            Depois de criar a conta você paga por Pix; o sistema é liberado quando o pagamento for confirmado.{" "}
            <Link href="/mockup-publico/planos" className="font-medium text-brand-700 hover:underline">
              Ver o plano
            </Link>
          </p>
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
              <Notice tone="warning" title={`${co.name || "Sua empresa"} está criada: falta o pagamento`}>
                A conta fica aguardando o pagamento da primeira mensalidade. Assim que o Pix for confirmado, o sistema é liberado para você e sua equipe.
              </Notice>
              {firstInvoice && (
                <div className="rounded-xl border border-brand bg-surface p-4 text-sm text-ink-2">
                  <p>
                    Fatura <strong className="font-mono text-ink">{firstInvoice.number}</strong>: <strong className="font-figures text-ink">{formatBRL(firstInvoice.amountCents)}</strong>, vence em {fmtDate(firstInvoice.dueDate)}.
                  </p>
                  <p className="mt-2">
                    Chave Pix: <code className="font-mono text-ink">{pix.pixKey}</code> ({pix.pixHolder})
                  </p>
                  <p className="mt-1 text-xs text-ink-3">A fatura e a chave Pix também chegam por e-mail. Dúvidas: {pix.contact}.</p>
                </div>
              )}
              <p className="text-sm font-medium text-ink">Depois de liberada:</p>
              <ol className="space-y-2 text-sm text-ink-2">
                <li>1. Convidar a equipe (cada pessoa cria a própria senha).</li>
                <li>
                  2.{" "}
                  {storeLink
                    ? `Loja virtual conectada (${STORE_PLATFORMS[storeLink.platform].name}): produtos, estoque, pedidos e clientes já estão chegando.`
                    : "Conectar a loja virtual (Configurações → Integrações) ou importar produtos, saldos e clientes por planilha."}
                </li>
                <li>3. Publicar a política de privacidade.</li>
                <li>4. Pedir à equipe do Jett para ligar o chat do site (IA e e-mail já vêm prontos).</li>
              </ol>
              <SimHint>
                Na demonstração a empresa não é criada de verdade: você entra como administrador(a) da Loja Movimento, que passa a aguardar o pagamento. Depois de sair, dá para entrar de novo com {me.email.trim().toLowerCase()}. Para liberar, entre no{" "}
                <Link href="/mockup-publico/admin" className="font-semibold underline">
                  painel de administração
                </Link>{" "}
                e confirme o Pix (como a equipe do Jett faz), ou simule o pagamento em Configurações → Plano e cobrança.
              </SimHint>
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
              <Link href="/mockup/configuracoes?tab=plano" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
                Ver como pagar <ArrowRight className="size-4" />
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
