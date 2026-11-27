"use client";

import Link from "next/link";
import { ArrowRight, Bot, Boxes, Check, MessagesSquare, ShoppingCart } from "lucide-react";
import { Card, CardBody } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { PLAN, type Cycle, type PlanId } from "@/lib/plans";

export type PlansLinks = { signup: (plan: PlanId, cycle: Cycle) => string; demo?: string; terms: string };

const FEATURES = [
  { icon: MessagesSquare, title: "Atendimento com IA", text: "Chat no site da loja que responde preço, estoque, prazo e pedido com os dados reais. Quando não sabe, chama uma pessoa." },
  { icon: Bot, title: "Agentes da loja", text: "Atendimento, Vendas e Pós-venda, cada um com seu jeito de falar, limites de desconto e horário. Você testa tudo antes no laboratório." },
  { icon: ShoppingCart, title: "Vendas e clientes", text: "Pedidos, orçamentos e histórico de cada cliente no mesmo lugar, com e-mails que só saem depois de aprovados." },
  { icon: Boxes, title: "Estoque que avisa", text: "Mostra o que está parado, o que vai faltar e prepara o pedido de reposição para o fornecedor." },
];

const money = (c: number) => formatBRL(c).replace(",00", "");

const FAQ: [string, string][] = [
  ["Como começo a usar?", "Crie a conta da loja e pague a primeira mensalidade por Pix. Assim que o pagamento é confirmado (em até 1 dia útil), o sistema é liberado para você e sua equipe."],
  ["Tem algum recurso que fica de fora?", "Não. É um plano só, com tudo o que o Jett faz: vendas, estoque, clientes, chat com IA, agentes e laboratório. Sem taxa de adesão."],
  ["Posso cancelar quando quiser?", "Sim, pelo próprio sistema e sem multa. O cancelamento vale no fim do mês já pago."],
  ["A IA responde sozinha para os meus clientes?", "Só se você quiser. Cada agente pode responder sozinho, escrever um rascunho para a equipe aprovar, ou deixar tudo com uma pessoa."],
  ["O que acontece com meus dados se eu cancelar?", "Você pode baixar seus dados antes. Depois do cancelamento eles ficam guardados por 30 dias para você voltar, e então são apagados."],
  ["Como fica a LGPD?", "O sistema registra os consentimentos dos clientes, atende pedidos de acesso e exclusão e mostra a política de privacidade da sua loja no chat."],
  ["Quais formas de pagamento?", "Pix, todo mês. Boleto e cartão de crédito chegam em breve."],
];

/** Página de venda com os planos (a mesma no sistema real e na demonstração). */
export function PlansContent({ links }: { links: PlansLinks }) {
  const signup = links.signup(PLAN.id, "MENSAL");
  return (
    <>
      {/* abertura */}
      <section className="mx-auto max-w-3xl pb-10 pt-2 text-center sm:pb-14">
        <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-[40px]">Vendas, atendimento com IA e estoque da sua loja em um só lugar</h1>
        <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-2">O Jett responde seus clientes, organiza pedidos e avisa o que fazer com o estoque. Você decide o que a IA pode fazer sozinha.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href={signup} className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600">
            Assinar o Jett <ArrowRight className="size-4" />
          </Link>
          {links.demo && (
            <Link href={links.demo} className="inline-flex h-11 items-center rounded-lg border border-line bg-surface px-5 text-sm font-semibold text-ink hover:bg-canvas">
              Ver o sistema por dentro
            </Link>
          )}
        </div>
        <p className="mt-3 text-xs text-ink-3">{money(PLAN.monthlyCents)} por mês, por Pix. Cancele quando quiser, sem multa.</p>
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

      {/* preço */}
      <section aria-labelledby="planos" className="scroll-mt-24 pb-12 sm:pb-16" id="precos">
        <h2 id="planos" className="text-2xl font-semibold text-ink">
          Preço
        </h2>
        <p className="mt-1 text-sm text-ink-3">Um plano só, com tudo incluído. O preço não muda com o número de produtos ou clientes. Sem taxa de adesão.</p>
        <PlanCard href={signup} />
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
        <Link href={signup} className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--jett-sky)] px-5 text-sm font-semibold text-white hover:opacity-90">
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

function PlanCard({ href }: { href: string }) {
  const p = PLAN;
  const included = [
    p.users === null ? "Equipe sem limite de pessoas" : `Até ${p.users} pessoas na equipe`,
    "Vendas, pedidos e orçamentos",
    "Clientes e histórico de compras",
    "Estoque parado e reposição",
    "Chat no site com IA",
    `${p.aiConversations.toLocaleString("pt-BR")} conversas com IA por mês`,
    "Agentes e laboratório de testes da IA",
    `${p.emails.toLocaleString("pt-BR")} e-mails por mês`,
    `Suporte ${p.support.charAt(0).toLowerCase()}${p.support.slice(1)}`,
  ];
  return (
    <div className="mt-6 grid gap-6 rounded-2xl border border-brand bg-surface p-6 ring-1 ring-brand sm:p-8 md:grid-cols-[minmax(0,15rem)_1fr] md:gap-10">
      <div className="flex flex-col">
        <h3 className="text-lg font-semibold text-ink">Plano {p.name}</h3>
        <p className="mt-1 text-sm text-ink-3">{p.tagline}</p>
        <p className="mt-5 flex items-baseline gap-1">
          <span className="font-figures text-4xl font-semibold text-ink">{money(p.monthlyCents)}</span>
          <span className="text-sm text-ink-3">/mês</span>
        </p>
        <p className="text-xs text-ink-3">Cobrado todo mês, por Pix</p>
        <Link href={href} className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600">
          Assinar o Jett <ArrowRight className="size-4" />
        </Link>
      </div>
      <ul className="grid content-start gap-x-6 gap-y-2.5 text-sm text-ink-2 sm:grid-cols-2">
        {included.map((t) => (
          <li key={t} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
