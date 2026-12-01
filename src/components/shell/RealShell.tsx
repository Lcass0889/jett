"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { FlaskConical, KeyRound, LogOut, Workflow } from "lucide-react";
import Link from "next/link";
import { cx } from "@/components/ui";
import { AppShell, type SearchResult, type ShellNotification } from "./AppShell";
import { AssistantDrawer, AssistantPanel, type AssistantMsg } from "@/components/assistant/AssistantPanel";
import { Badge, ToastProvider } from "@/components/ui";
import { STAFF_SUGGESTIONS } from "@/lib/ai-intents";
import { api } from "@/lib/api";
import type { Role } from "@/lib/constants";
import { can } from "@/server/auth/permissions";
import type { NavEntry, NavSubitem } from "./AppShell";
import { NavPendingArea, NavProgressProvider } from "./nav-progress";

/** Agentes da loja: aparece logo depois do Atendimento. */
const EXTRA_NAV: NavEntry[] = [{ href: "/agentes", label: "Agentes", icon: Workflow, after: "/atendimento" }];

export type ShellBilling = { status: string; trialDaysLeft: number | null; graceEndsAt: string | null; locked: boolean; cancelAt: string | null };

type AssistantCtx = { messages: AssistantMsg[]; send: (t: string, ctx?: { customerId?: string; productId?: string }) => Promise<void>; clear: () => void; loading: boolean; modeLabel: string };
const ACtx = createContext<AssistantCtx | null>(null);
export const useAssistant = () => useContext(ACtx)!;

type UserCtx = { name: string; roleLabel: string; role: Role };
const UCtx = createContext<UserCtx | null>(null);
export const useCurrentUser = () => useContext(UCtx)!;

/** true quando MAIL_MODE=simulation (nenhum e-mail sai do servidor). */
const MailCtx = createContext<boolean>(true);
export const useMailSimulated = () => useContext(MailCtx);

export function RealShell({ user, orgName, dataMode, aiMode, mailSimulated = true, billing, children }: { user: UserCtx; orgName: string; dataMode: string; aiMode: string; mailSimulated?: boolean; billing?: ShellBilling; children: ReactNode }) {
  return (
    <ToastProvider>
      <MailCtx.Provider value={mailSimulated}>
        <Inner user={user} orgName={orgName} dataMode={dataMode} aiMode={aiMode} billing={billing}>
          {children}
        </Inner>
      </MailCtx.Provider>
    </ToastProvider>
  );
}

function Inner({ user, orgName, dataMode, aiMode, billing, children }: { user: UserCtx; orgName: string; dataMode: string; aiMode: string; billing?: ShellBilling; children: ReactNode }) {
  const pathname = usePathname();
  const mailSim = useMailSimulated();
  const [notifications, setNotifications] = useState<ShellNotification[]>([]);
  const [counts, setCounts] = useState<{ badges: Record<string, number>; subs: Record<string, Record<string, number>> } | null>(null);
  // listas do menu: as abas de cada setor (o primeiro item é a aba padrão); abas restritas só para quem tem acesso
  const navSubitems = useMemo(() => {
    const costs = can(user.role, "inventory:costs");
    const only = <T,>(ok: boolean, items: T[]) => (ok ? items : []);
    const subs: Record<string, NavSubitem[]> = {
      "/atendimento": [
        { key: "todos", label: "Todos" },
        { key: "ia", label: "Com IA" },
        { key: "humano", label: "Aguardando humano" },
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
        { key: "suporte", label: "Suporte" },
        { key: "tarefas", label: "Tarefas" },
        { key: "satisfacao", label: "Satisfação" },
        { key: "segmentos", label: "Segmentos" },
      ],
      "/inventario": [
        ...only(costs, [{ key: "visao", label: "Visão geral" }]),
        { key: "produtos", label: "Produtos" },
        { key: "movimentacoes", label: "Movimentações" },
        ...only(costs, [
          { key: "compras", label: "Compras e lotes" },
          { key: "parado", label: "Estoque parado" },
          { key: "prazos", label: "Prazos e pagamentos" },
          { key: "giro", label: "Giro e cobertura" },
        ]),
      ],
      "/mailx": [
        { key: "rascunhos", label: "Rascunhos" },
        { key: "aguardando", label: "Aguardando aprovação" },
        { key: "aprovados", label: "Aprovados" },
        { key: "agendados", label: "Agendados" },
        { key: "enviados", label: mailSim ? "Envios simulados" : "Enviados" },
        { key: "campanhas", label: "Campanhas" },
        { key: "modelos", label: "Modelos" },
      ],
      "/agentes": [
        { key: "central", label: "Central de agentes" },
        { key: "automacoes", label: "Automações" },
        { key: "assuntos", label: "Assuntos e horário" },
        { key: "laboratorio", label: "Laboratório de testes" },
      ],
      "/configuracoes": [
        { key: "acesso", label: "Acesso" },
        { key: "aprovacoes", label: "Aprovações" },
        ...only(can(user.role, "audit:read"), [{ key: "auditoria", label: "Auditoria" }]),
        { key: "conhecimento", label: "Base de conhecimento" },
        { key: "empresa", label: "Empresa", isDefault: true },
        { key: "equipe", label: "Equipe" },
        { key: "loja", label: "Loja virtual" },
        { key: "parametros", label: "Parâmetros" },
        { key: "plano", label: "Plano e cobrança" },
        ...only(can(user.role, "privacy:manage"), [{ key: "privacidade", label: "Privacidade (LGPD)" }]),
        { key: "regras", label: "Regras da IA" },
      ],
    };
    // números só onde algo espera alguém (vêm do servidor junto com as notificações)
    if (counts)
      for (const [href, items] of Object.entries(subs)) {
        const c = counts.subs[href];
        if (c) subs[href] = items.map((it) => (c[it.key] ? { ...it, count: c[it.key] } : it));
      }
    return subs;
  }, [user.role, mailSim, counts]);
  const [messages, setMessages] = useState<AssistantMsg[]>([]);
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(() => {
    api<ShellNotification[]>("/api/notifications").then(setNotifications).catch(() => {});
    api<{ badges: Record<string, number>; subs: Record<string, Record<string, number>> }>("/api/nav-counts").then(setCounts).catch(() => {});
  }, []);
  useEffect(() => {
    loadNotifications();
    const t = setInterval(loadNotifications, 30_000);
    return () => clearInterval(t);
  }, [loadNotifications, pathname]);

  const send = useCallback(
    async (text: string, extra?: { customerId?: string; productId?: string }) => {
      const ctx: { customerId?: string; productId?: string } = { ...extra };
      const mc = pathname.match(/\/crm\/clientes\/([^/]+)/);
      if (mc && !ctx.customerId) ctx.customerId = mc[1];
      const mp = pathname.match(/\/inventario\/sku\/([^/]+)/);
      if (mp && !ctx.productId) ctx.productId = mp[1];
      setMessages((m) => [...m, { id: `u${Date.now()}`, role: "user", text }]);
      setLoading(true);
      try {
        const r = await api<{ text: string; links: { label: string; href: string }[] }>("/api/assistant", { body: { message: text, ...ctx } });
        setMessages((m) => [...m, { id: `a${Date.now()}`, role: "assistant", text: r.text, links: r.links }]);
      } catch (e) {
        setMessages((m) => [...m, { id: `a${Date.now()}`, role: "assistant", text: e instanceof Error ? e.message : "Falha ao consultar a IA." }]);
      } finally {
        setLoading(false);
      }
    },
    [pathname],
  );

  const onSearch = useCallback(async (q: string) => {
    try {
      return await api<SearchResult[]>(`/api/search?q=${encodeURIComponent(q)}`);
    } catch {
      return [];
    }
  }, []);

  return (
    <UCtx.Provider value={user}>
      <NavProgressProvider>
      <ACtx.Provider value={{ messages, send, clear: () => setMessages([]), loading, modeLabel: aiMode }}>
        <AppShell
          basePath=""
          shortLabels
          autoCollapse
          navSubitems={navSubitems}
          navBadges={counts?.badges}
          extraNav={EXTRA_NAV}
          banner={billing ? <BillingBanner b={billing} admin={user.role === "ADMIN"} /> : undefined}
          orgName={orgName}
          userName={user.name}
          roleLabel={user.roleLabel}
          modeBadge={
            <span className="hidden items-center gap-1.5 xl:inline-flex">
              {dataMode === "DEMO" && (
                <Badge tone="warning" icon={<FlaskConical className="size-3.5" />}>
                  Dados demonstrativos
                </Badge>
              )}
            </span>
          }
          notifications={notifications}
          onReadNotifications={() => api("/api/notifications", { method: "POST", body: {} }).then(loadNotifications)}
          onSearch={onSearch}
          profileMenu={
            <>
            <a href="/trocar-senha" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-ink-2 hover:bg-canvas">
              <KeyRound className="size-4" /> Trocar senha
            </a>
            <button
              onClick={() => api("/api/auth/logout", { method: "POST", body: {} }).finally(() => (window.location.href = "/login"))}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-ink-2 hover:bg-canvas"
            >
              <LogOut className="size-4" /> Sair
            </button>
            </>
          }
          assistant={(open, close) => (
            <AssistantDrawer open={open} onClose={close}>
              <AssistantPanel className="flex-1" messages={messages} onSend={(t) => send(t)} loading={loading} suggestions={STAFF_SUGGESTIONS} modeLabel="Dados consultados com as permissões do seu perfil." />
            </AssistantDrawer>
          )}
        >
          <NavPendingArea>{children}</NavPendingArea>
        </AppShell>
      </ACtx.Provider>
      </NavProgressProvider>
    </UCtx.Provider>
  );
}

/** Aviso da assinatura no topo: aguardando pagamento, acesso temporário, atraso, conta só para consulta ou cancelamento agendado. */
function BillingBanner({ b, admin }: { b: ShellBilling; admin: boolean }) {
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
  let text: string | null = null;
  let tone: "info" | "danger" | "warning" = "info";
  if (b.status === "PENDENTE") {
    tone = "warning";
    text = "Aguardando o pagamento da primeira mensalidade: o sistema é liberado assim que o Pix for confirmado.";
  } else if (b.locked) {
    tone = "danger";
    text = b.status === "CANCELADA" ? "Assinatura encerrada: a conta está só para consulta." : "Conta só para consulta até a assinatura ser regularizada.";
  } else if (b.status === "ATRASADA") {
    tone = "danger";
    text = `Pagamento atrasado. O sistema funciona até ${date(b.graceEndsAt)}.`;
  } else if (b.status === "TESTE" && b.trialDaysLeft !== null) {
    tone = b.trialDaysLeft <= 3 ? "warning" : "info";
    text = b.trialDaysLeft > 0 ? `Acesso temporário: faltam ${b.trialDaysLeft} ${b.trialDaysLeft === 1 ? "dia" : "dias"}.` : "O acesso temporário termina hoje.";
  } else if (b.cancelAt) {
    tone = "warning";
    text = `Assinatura cancelada: funciona até ${date(b.cancelAt)}.`;
  }
  if (!text) return null;
  return (
    <div className={cx("flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-t px-4 py-1.5 text-center text-[12.5px]", tone === "danger" ? "border-red-200 bg-bad-50 text-bad" : tone === "warning" ? "border-amber-200 bg-warn-50 text-warn" : "border-blue-200 bg-info-50 text-info")}>
      <span>{text}</span>
      <Link href="/configuracoes?tab=plano" className="font-semibold underline">
        {admin ? (b.status === "PENDENTE" ? "Como pagar" : b.status === "TESTE" ? "Escolher plano" : "Ver plano e cobrança") : "Ver detalhes"}
      </Link>
    </div>
  );
}
