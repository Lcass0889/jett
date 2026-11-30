"use client";

import { BRAND } from "@/mockup/brand";
import { useSkin } from "@/mockup/skin";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, RotateCcw, UserCog, Workflow } from "lucide-react";
import { AppShell, type NavEntry, type SearchResult } from "@/components/shell/AppShell";
import {
  AssistantDrawer,
  AssistantPanel,
  type AssistantMsg,
} from "@/components/assistant/AssistantPanel";
import { ConfirmDialog, cx } from "@/components/ui";
import { ROLE_LABEL, ORDER_STATUS_LABEL } from "@/lib/constants";
import { STAFF_SUGGESTIONS, normalize } from "@/lib/ai-intents";
import { formatBRL } from "@/lib/money";
import { useMock } from "./store";
import { aiAssistant } from "./ai";
import { can, customerName } from "./logic";
import { readReal } from "./extra-real";
import { readBilling } from "./billing";
import { openSyncIssues } from "./extra-automacoes";
import { currentSearch } from "./hooks";

export { B } from "./base";
import { B, withBase } from "./base";

type AssistantCtx = {
  messages: AssistantMsg[];
  send: (t: string) => void;
  clear: () => void;
};
const ACtx = createContext<AssistantCtx | null>(null);
export const useMockAssistant = () => useContext(ACtx)!;

/** Módulos que só existem na demonstração. */
const EXTRA_NAV: NavEntry[] = [
  { href: "/agentes", label: "Agentes", icon: Workflow, after: "/atendimento" },
];

/** Sem sessão, a demonstração leva para a tela de entrar (e depois volta para onde a pessoa ia). */
export function MockShell({ children }: { children: ReactNode }) {
  const { state, run } = useMock();
  const router = useRouter();
  const pathname = usePathname();
  const leaving = useRef(false);
  useEffect(() => {
    if (!state.signedOut) {
      leaving.current = false;
      return;
    }
    if (leaving.current) return;
    router.replace(`/mockup-publico/entrar?voltar=${encodeURIComponent(pathname + currentSearch())}`);
  }, [state.signedOut, pathname, router]);
  if (state.signedOut) return null;
  const signOut = () => {
    leaving.current = true;
    router.replace("/mockup-publico/entrar");
    run((d) => (d.signedOut = true), "Você saiu da sua conta.");
  };
  return <SignedInShell onSignOut={signOut}>{children}</SignedInShell>;
}

function SignedInShell({ children, onSignOut }: { children: ReactNode; onSignOut: () => void }) {
  const { state, run, reset } = useMock();
  const pathname = usePathname();
  const [messages, setMessages] = useState<AssistantMsg[]>([]);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const user = state.users.find((u) => u.id === state.currentUserId)!;
  const skin = useSkin();
  const jett = skin === "jett";

  const send = useCallback(
    (text: string) => {
      const ctx: { customerId?: string; productId?: string } = {};
      const mc = pathname.match(/\/crm\/clientes\/([^/]+)/);
      if (mc) ctx.customerId = mc[1];
      const mp = pathname.match(/\/inventario\/sku\/([^/]+)/);
      if (mp) ctx.productId = mp[1];
      const reply = run((d) => aiAssistant(d, text, ctx));
      setMessages((m) => [
        ...m,
        { id: `u${Date.now()}`, role: "user", text },
        reply
          ? {
              id: `a${Date.now()}`,
              role: "assistant",
              text: reply.text,
              links: reply.links,
            }
          : {
              id: `a${Date.now()}`,
              role: "assistant",
              text: "Não foi possível processar a solicitação.",
            },
      ]);
    },
    [run, pathname],
  );

  const onSearch = useCallback(
    (q: string): SearchResult[] => {
      const n = normalize(q);
      const out: SearchResult[] = [];
      for (const c of state.customers)
        if (
          normalize(
            `${c.name} ${c.email ?? ""} ${c.companyName ?? ""}`,
          ).includes(n)
        )
          out.push({
            group: "Cliente",
            label: c.name,
            sub: c.email ?? undefined,
            href: `${B}/crm/clientes/${c.id}`,
          });
      for (const p of state.products)
        if (normalize(`${p.sku} ${p.name}`).includes(n))
          out.push({
            group: "Produto",
            label: `${p.sku} — ${p.name}`,
            sub: p.tracksStock ? `Saldo ${p.quantity}` : "Serviço",
            href: `${B}/inventario/sku/${p.id}`,
          });
      const num = q.replace(/\D/g, "");
      for (const o of state.orders)
        if (
          (num && String(o.number).includes(num)) ||
          normalize(customerName(state, o.customerId)).includes(n)
        )
          out.push({
            group: "Pedido",
            label: `Pedido #${o.number}`,
            sub: `${customerName(state, o.customerId)} · ${ORDER_STATUS_LABEL[o.status]} · ${formatBRL(o.totalCents)}`,
            href: `${B}/vendas/${o.id}`,
          });
      return out.slice(0, 12);
    },
    [state],
  );

  // subitens do menu: as abas de cada módulo; números só onde algo espera alguém
  const navSubitems = useMemo(() => {
    const costs = can(state, "inventory:costs");
    const waiting = state.conversations.filter((c) => c.status === "WAITING_HUMAN" || c.status === "HUMAN").length;
    const lowStock = state.products.filter((p) => p.active && p.tracksStock && p.quantity <= p.minQuantity).length;
    return {
      "/atendimento": [
        { key: "todos", label: "Todos" },
        { key: "ia", label: "Com IA" },
        { key: "humano", label: "Aguardando humano", count: waiting },
        { key: "resolvidos", label: "Resolvidos" },
      ],
      "/vendas": [
        { key: "pedidos", label: "Pedidos" },
        { key: "orcamentos", label: "Orçamentos" },
        { key: "pipeline", label: "Pipeline" },
        { key: "desempenho", label: "Desempenho" },
      ],
      "/crm": [
        { key: "clientes", label: "Clientes" },
        { key: "pedidos", label: "Pedidos e entregas" },
        { key: "suporte", label: "Suporte", count: state.tickets.filter((t) => t.status !== "ENCERRADA").length },
        { key: "tarefas", label: "Tarefas", count: state.tasks.filter((t) => t.status === "ABERTA").length },
        { key: "satisfacao", label: "Satisfação" },
        { key: "segmentos", label: "Segmentos" },
      ],
      "/inventario": [
        ...(costs ? [{ key: "visao", label: "Visão geral" }] : []),
        { key: "produtos", label: "Produtos", count: lowStock },
        { key: "movimentacoes", label: "Movimentações" },
        ...(costs
          ? [
              { key: "compras", label: "Compras e lotes" },
              { key: "parado", label: "Estoque parado" },
              { key: "prazos", label: "Prazos e pagamentos" },
              { key: "giro", label: "Giro e cobertura" },
            ]
          : []),
      ],
      "/mailx": [
        { key: "rascunhos", label: "Rascunhos" },
        { key: "aguardando", label: "Aguardando aprovação", count: state.emails.filter((e) => e.state === "AGUARDANDO_APROVACAO").length },
        { key: "aprovados", label: "Aprovados" },
        { key: "agendados", label: "Agendados" },
        { key: "enviados", label: "Envios simulados" },
        { key: "campanhas", label: "Campanhas" },
        { key: "modelos", label: "Modelos" },
      ],
      "/configuracoes": [
        { key: "acesso", label: "Acesso" },
        { key: "aprovacoes", label: "Aprovações", count: state.approvals.filter((a) => a.state === "PENDENTE").length },
        { key: "auditoria", label: "Auditoria" },
        { key: "conhecimento", label: "Base de conhecimento" },
        { key: "empresa", label: "Empresa", isDefault: true },
        { key: "equipe", label: "Equipe" },
        { key: "integracoes", label: "Integrações" },
        { key: "inventario", label: "Parâmetros" },
        { key: "plano", label: "Plano e cobrança" },
        { key: "privacidade", label: "Privacidade (LGPD)", count: readReal(state).privacyRequests.filter((r) => r.state === "ABERTO").length },
        { key: "regras", label: "Regras da IA" },
      ],
      // Agentes (só na demonstração): central, automações, assuntos e horário, laboratório de testes.
      // O número em Automações aponta falhas abertas com a loja.
      "/agentes": [
        { key: "central", label: "Central de agentes" },
        { key: "automacoes", label: "Automações", count: openSyncIssues(state).length || undefined },
        { key: "assuntos", label: "Assuntos e horário" },
        { key: "laboratorio", label: "Laboratório de testes" },
      ],
    };
  }, [state]);

  return (
    <ACtx.Provider value={{ messages, send, clear: () => setMessages([]) }}>
      <AppShell
        basePath={B}
        orgName={state.org.name}
        userName={user.name}
        roleLabel={ROLE_LABEL[user.role]}
        shortLabels
        brandName={BRAND}
        navSubitems={navSubitems}
        extraNav={EXTRA_NAV}
        autoCollapse={jett || skin === "base"}
        navBadges={{
          "/atendimento": state.conversations.filter((c) => c.status === "WAITING_HUMAN" || c.status === "HUMAN").length,
          "/configuracoes": state.approvals.filter((a) => a.state === "PENDENTE").length,
        }}
        notifications={state.notifications.map((n) => (n.href ? { ...n, href: withBase(n.href) } : n))}
        onReadNotifications={() =>
          run((d) => d.notifications.forEach((n) => (n.read = true)))
        }
        onSearch={onSearch}
        banner={
          <div className="flex items-center justify-center gap-1.5 border-t border-line-2 bg-canvas px-4 py-1.5 text-center text-[12px] text-ink-3 sm:px-6">
            Demonstração com dados fictícios. Nada é enviado de verdade.{" "}
            <Link href={`${B}/uso-real`} className="font-semibold underline">
              Como fica no uso real
            </Link>
            <BillingChip />
          </div>
        }
        profileMenu={
          <>
            <p className="flex items-center gap-1.5 px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
              <UserCog className="size-3.5" /> Ver como (demonstração de
              permissões)
            </p>
            {state.users.map((u) => (
              <button
                key={u.id}
                onClick={() =>
                  run(
                    (d) => (d.currentUserId = u.id),
                    `Agora você está como ${ROLE_LABEL[u.role].toLowerCase()}.`,
                  )
                }
                className={cx(
                  "flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-canvas",
                  u.id === user.id && "bg-brand-50 text-brand-700",
                )}
              >
                <span>{u.name}</span>
                <span className="text-xs text-ink-3">{ROLE_LABEL[u.role]}</span>
              </button>
            ))}
            <div className="my-1 border-t border-line-2" />
            <button
              onClick={() => setRestoreOpen(true)}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-ink-2 hover:bg-canvas"
            >
              <RotateCcw className="size-4" /> Restaurar dados de demonstração
            </button>
            <button
              onClick={onSignOut}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-ink-2 hover:bg-canvas"
            >
              <LogOut className="size-4" /> Sair
            </button>
          </>
        }
        assistant={(open, close) => (
          <AssistantDrawer open={open} onClose={close} title={`Assistente ${BRAND}`}>
            <AssistantPanel
              className="flex-1"
              messages={messages}
              onSend={send}
              suggestions={STAFF_SUGGESTIONS}
              modeLabel="IA simulada / modo demonstração — respostas determinísticas a partir dos dados da demonstração."
            />
          </AssistantDrawer>
        )}
      >
        {children}
      </AppShell>
      <ConfirmDialog
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        onConfirm={() => {
          reset();
          setRestoreOpen(false);
        }}
        title="Restaurar dados de demonstração?"
        description="Todas as alterações feitas neste navegador serão descartadas e os dados fictícios voltam ao início."
        confirmLabel="Restaurar"
        danger
      />
    </ACtx.Provider>
  );
}

/** Aviso discreto da assinatura: aguardando pagamento ou pagamento atrasado. */
function BillingChip() {
  const { state } = useMock();
  const b = readBilling(state);
  if (b.status !== "PENDENTE" && b.status !== "ATRASADA" && b.status !== "SUSPENSA") return null;
  const text = b.status === "PENDENTE" ? "Aguardando pagamento" : b.status === "ATRASADA" ? "Pagamento atrasado" : "Conta só para consulta";
  return (
    <Link
      href={`${B}/configuracoes?tab=plano`}
      className={cx("ml-2 hidden rounded-full border px-2 py-px font-semibold sm:inline", b.status === "PENDENTE" ? "border-amber-200 bg-warn-50 text-warn" : "border-red-200 bg-bad-50 text-bad")}
    >
      {text}
    </Link>
  );
}
