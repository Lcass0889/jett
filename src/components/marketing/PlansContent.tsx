"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Bot, Boxes, Check, MessagesSquare, Minus, ShoppingCart } from "lucide-react";
import { Card, CardBody, Segmented, cx } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { PLANS, PLAN_IDS, type Cycle, type PlanId } from "@/lib/plans";

export type PlansLinks = { signup: (plan: PlanId, cycle: Cycle) => string; demo?: string; terms: string };

const FEATURES = [
  { icon: MessagesSquare, title: "Atendimento com IA", text: "Chat no site da loja que responde preço, estoque, prazo e pedido com os dados reais. Quando não sabe, chama uma pessoa." },
  { icon: Bot, title: "Agentes da loja", text: "Atendimento, Vendas e Pós-venda, cada um com seu jeito de falar, limites de desconto e horário. Você testa tudo antes no laboratório." },
  { icon: ShoppingCart, title: "Vendas e clientes", text: "Pedidos, orçamentos e histórico de cada cliente no mesmo lugar, com e-mails que só saem depois de aprovados." },
  { icon: Boxes, title: "Estoque que avisa", text: "Mostra o que está parado, o que vai faltar e prepara o pedido de reposição para o fornecedor." },
];

const money = (c: number) => formatBRL(c).replace(",00", "");

const FAQ: [string, string][] = [
  ["Como começo a usar?", "Escolha o plano, crie a conta da loja e pague a primeira mensalidade por Pix. Assim que o pagamento é confirmado (em até 1 dia útil), o sistema é liberado para você e sua equipe."],
  ["Posso trocar de plano ou cancelar?", "Sim, a qualquer momento, pelo próprio sistema. Subir de plano vale na hora; descer ou cancelar vale no fim do período já pago. Não há multa."],
  ["A IA responde sozinha para os meus clientes?", "Só se você quiser. Cada agente pode responder sozinho, escrever um rascunho para a equipe aprovar, ou deixar tudo com uma pessoa."],
  ["O que acontece com meus dados se eu cancelar?", "Você pode baixar seus dados antes. Depois do cancelamento eles ficam guardados por 30 dias para você voltar, e então são apagados."],
  ["Como fica a LGPD?", "O sistema registra os consentimentos dos clientes, atende pedidos de acesso e exclusão e mostra a política de privacidade da sua loja no chat."],
  ["Quais formas de pagamento?", "Pix. Boleto e cartão de crédito chegam em breve. No plano anual o valor por mês é 17% menor."],
];

/** Página de venda com os planos (a mesma no sistema real e na demonstração). */
export function PlansContent({ links }: { links: PlansLinks }) {
  const [cycle, setCycle] = useState<Cycle>("MENSAL");
  return (
    <>
      {/* abertura */}
      <section className="mx-auto max-w-3xl pb-10 pt-2 text-center sm:pb-14">
        <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-[40px]">Vendas, atendimento com IA e estoque da sua loja em um só lugar</h1>
        <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-2">O Jett responde seus clientes, organiza pedidos e avisa o que fazer com o estoque. Você decide o que a IA pode fazer sozinha.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href={links.signup("PROFISSIONAL", cycle)} className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600">
            Assinar o Jett <ArrowRight className="size-4" />
          </Link>
          {links.demo && (
            <Link href={links.demo} className="inline-flex h-11 items-center rounded-lg border border-line bg-surface px-5 text-sm font-semibold text-ink hover:bg-canvas">
              Ver o sistema por dentro
            </Link>
          )}
        </div>
        <p className="mt-3 text-xs text-ink-3">Pagamento por Pix. Cancele quando quiser, sem multa.</p>
      </section>

      {/* o que faz */}
      <section aria-labelledby="o-que-faz" className="pb-12 sm:pb-16">
        <h2 id="o-que-faz" className="sr-only">
          O que o Jett faz
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <Card key={f.title}>
              <CardBody className="flex gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand">
                  <f.icon className="size-5" aria-hidden />
                </span>
                <div>
                  <h3 className="font-semibold text-ink">{f.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{f.text}</p>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      </section>

      {/* planos */}
      <section aria-labelledby="planos" className="scroll-mt-24 pb-12 sm:pb-16" id="precos">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="planos" className="text-2xl font-semibold text-ink">
              Planos
            </h2>
            <p className="mt-1 text-sm text-ink-3">Os preços não mudam com o número de produtos ou clientes. Sem taxa de adesão.</p>
          </div>
          <Segmented
            label="Forma de cobrança"
            value={cycle}
            onChange={(k) => setCycle(k as Cycle)}
            options={[
              { key: "MENSAL", label: "Mensal" },
              { key: "ANUAL", label: "Anual · 17% menor" },
            ]}
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {PLAN_IDS.map((id) => (
            <PlanCard key={id} id={id} cycle={cycle} links={links} />
          ))}
        </div>
        <Comparison />
      </section>

      {/* perguntas */}
      <section aria-labelledby="duvidas" className="pb-12 sm:pb-16">
        <h2 id="duvidas" className="mb-4 text-2xl font-semibold text-ink">
          Perguntas frequentes
        </h2>
        <div className="divide-y divide-line-2 rounded-2xl border border-line bg-surface">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-ink [&::-webkit-details-marker]:hidden">
                {q}
                <span className="text-ink-3 transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-sidebar px-6 py-10 text-center text-white sm:px-10">
        <h2 className="text-2xl font-semibold">Comece hoje</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-white/70">Crie a conta da loja em poucos minutos, pague por Pix e, liberado o acesso, convide a equipe e importe seus produtos por planilha.</p>
        <Link href={links.signup("PROFISSIONAL", cycle)} className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--jett-sky)] px-5 text-sm font-semibold text-white hover:opacity-90">
          Assinar agora <ArrowRight className="size-4" />
        </Link>
        <p className="mt-4 text-xs text-white/60">
          Ao criar a conta você aceita os{" "}
          <Link href={links.terms} className="underline">
            termos de uso
          </Link>
          .
        </p>
      </section>
    </>
  );
}

function PlanCard({ id, cycle, links }: { id: PlanId; cycle: Cycle; links: PlansLinks }) {
  const p = PLANS[id];
  const hot = id === "PROFISSIONAL";
  const perMonth = cycle === "ANUAL" ? p.yearlyMonthlyCents : p.monthlyCents;
  const items = [
    p.users === null ? "Equipe sem limite de pessoas" : `Até ${p.users} pessoas na equipe`,
    `${p.aiConversations.toLocaleString("pt-BR")} conversas com IA por mês`,
    `${p.emails.toLocaleString("pt-BR")} e-mails por mês`,
    p.agents ? "Agentes e laboratório de testes" : "Assistente de atendimento",
    `Suporte ${p.support.charAt(0).toLowerCase()}${p.support.slice(1)}`,
    ...(p.onboarding ? ["Implantação feita com você"] : []),
  ];
  return (
    <div className={cx("flex flex-col rounded-2xl border bg-surface p-6", hot ? "border-brand ring-1 ring-brand" : "border-line")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-ink">{p.name}</h3>
        {hot && <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">Mais escolhido</span>}
      </div>
      <p className="mt-1 min-h-10 text-sm text-ink-3">{p.tagline}</p>
      <p className="mt-4 flex items-baseline gap-1">
        <span className="font-figures text-3xl font-semibold text-ink">{money(perMonth)}</span>
        <span className="text-sm text-ink-3">/mês</span>
      </p>
      <p className="min-h-5 text-xs text-ink-3">{cycle === "ANUAL" ? `${money(perMonth * 12)} cobrados uma vez por ano` : "Cobrado todo mês"}</p>
      <ul className="mt-5 flex-1 space-y-2 text-sm text-ink-2">
        {items.map((t) => (
          <li key={t} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
      <Link
        href={links.signup(id, cycle)}
        className={cx("mt-6 inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-semibold", hot ? "bg-brand text-white hover:bg-brand-600" : "border border-line text-ink hover:bg-canvas")}
      >
        Assinar o {p.name}
      </Link>
    </div>
  );
}

function Comparison() {
  const rows: [string, (id: PlanId) => React.ReactNode][] = [
    ["Pessoas na equipe", (id) => (PLANS[id].users === null ? "Sem limite" : `Até ${PLANS[id].users}`)],
    ["Conversas com IA por mês", (id) => PLANS[id].aiConversations.toLocaleString("pt-BR")],
    ["E-mails por mês", (id) => PLANS[id].emails.toLocaleString("pt-BR")],
    ["Vendas, pedidos e orçamentos", () => true],
    ["Clientes e histórico", () => true],
    ["Estoque parado e reposição", () => true],
    ["Chat no site com IA", () => true],
    ["Agentes (Atendimento, Vendas, Pós-venda)", (id) => PLANS[id].agents],
    ["Laboratório de testes da IA", (id) => PLANS[id].agents],
    ["Implantação feita com você", (id) => PLANS[id].onboarding],
    ["Suporte", (id) => PLANS[id].support],
  ];
  return (
    <div className="mt-8 overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[620px] text-sm">
        <caption className="sr-only">Comparação dos planos</caption>
        <thead>
          <tr className="border-b border-line-2 text-left">
            <th scope="col" className="px-5 py-3 font-medium text-ink-3">
              Compare
            </th>
            {PLAN_IDS.map((id) => (
              <th key={id} scope="col" className="px-4 py-3 font-semibold text-ink">
                {PLANS[id].name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, get]) => (
            <tr key={label} className="border-b border-line-2 last:border-0">
              <th scope="row" className="px-5 py-2.5 text-left font-normal text-ink-2">
                {label}
              </th>
              {PLAN_IDS.map((id) => {
                const v = get(id);
                return (
                  <td key={id} className="px-4 py-2.5 text-ink">
                    {v === true ? <Check className="size-4 text-ok" aria-label="Incluído" /> : v === false ? <Minus className="size-4 text-ink-3" aria-label="Não incluído" /> : v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

