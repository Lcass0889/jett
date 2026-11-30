"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Ban, Copy, PackageX, PackagePlus, Pause, Play, RefreshCw, ShoppingBag, ShoppingCart, Store, Truck, Undo2, Unplug } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Notice, Table, Tabs, Td, Th, Tr, cx, useToast } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/base";
import { can } from "@/mockup/logic";
import { useQueryParam } from "@/mockup/hooks";
import { StoreConnectFlow, SyncOptions } from "@/mockup/StoreConnect";
import {
  STORE_LOG_LABEL,
  STORE_OPTION_INFO,
  STORE_PLATFORMS,
  disconnectStore,
  productsOnlyInJett,
  publishToStore,
  readStore,
  setStoreOptions,
  setStorePaused,
  simulateAbandonedCart,
  simulateStoreCancel,
  simulateStoreOrder,
  simulateStoreOrderShort,
  simulateStoreReturn,
  simulateStoreShipment,
  simulateStoreStockEdit,
  storeStats,
  syncStore,
  type MStoreLink,
  type MStoreLog,
  type StoreLogKind,
} from "@/mockup/extra-loja";

export function StoreStatusPill({ link }: { link: MStoreLink | null }) {
  if (!link) return <Badge tone="warning">Não conectada</Badge>;
  return link.status === "CONECTADA" ? <Badge tone="success">Conectada</Badge> : <Badge tone="warning">Pausada</Badge>;
}

export function StoreCard() {
  const { state } = useMock();
  const link = readStore(state);
  const editable = can(state, "settings:write");
  return (
    <Card>
      <CardHeader
        title="Loja virtual"
        subtitle={link ? `${STORE_PLATFORMS[link.platform].name} · ${link.storeUrl}` : "Liga o Jett à loja na internet: pedidos, clientes, produtos, estoque, entregas, carrinhos e o chat da IA, tudo no mesmo lugar."}
        icon={<Store className="size-4" />}
        actions={<StoreStatusPill link={link} />}
      />
      <CardBody>
        {link ? (
          <Connected link={link} editable={editable} />
        ) : editable ? (
          <StoreConnectFlow />
        ) : (
          <Notice tone="info" title="Somente administradores e gestores conectam a loja">
            Peça para quem administra a empresa conectar em Configurações → Integrações.
          </Notice>
        )}
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ conectada

function Connected({ link, editable }: { link: MStoreLink; editable: boolean }) {
  const [section, setSection] = useQueryParam("loja", "resumo");
  const [logFilter, setLogFilter] = useState<StoreLogKind | "AVISOS" | null>(null);
  const warnings = link.log.filter((l) => !l.ok).length;
  const optsOn = STORE_OPTION_INFO.filter((o) => link.options[o.key]).length;
  const live = link.status === "CONECTADA";

  const openHistory = (f: StoreLogKind | "AVISOS" | null) => {
    setLogFilter(f);
    setSection("historico");
  };

  return (
    <div className="space-y-5">
      {!live && (
        <Notice tone="warning" title="Sincronização pausada">
          A loja continua vendendo, mas pedidos, estoque e clientes não são trocados até você retomar. Ao retomar, o Jett confere tudo de novo.
        </Notice>
      )}
      <Tabs
        active={section}
        onChange={setSection}
        items={[
          { key: "resumo", label: "Resumo" },
          { key: "sincronizacao", label: `O que sincroniza (${optsOn}/${STORE_OPTION_INFO.length})` },
          { key: "historico", label: "Histórico", count: warnings || undefined },
          { key: "conexao", label: "Conexão" },
        ]}
      />
      {section === "resumo" && <Overview link={link} editable={editable} onHistory={openHistory} />}
      {section === "sincronizacao" && <SyncSection link={link} editable={editable} />}
      {section === "historico" && <History log={link.log} filter={logFilter} onFilter={setLogFilter} />}
      {section === "conexao" && <ConnectionSection link={link} editable={editable} />}
    </div>
  );
}

function Overview({ link, editable, onHistory }: { link: MStoreLink; editable: boolean; onHistory: (f: StoreLogKind | "AVISOS" | null) => void }) {
  const { state, run } = useMock();
  const stats = storeStats(state)!;
  const onlyJett = productsOnlyInJett(state);
  const [pick, setPick] = useState<string[]>([]);
  const live = link.status === "CONECTADA";
  const warnings = link.log.filter((l) => !l.ok).length;

  const groups: { title: string; items: { label: string; value: string; href?: string }[] }[] = [
    {
      title: "Produtos e clientes",
      items: [
        { label: "Produtos sincronizados", value: String(stats.products), href: `${B}/inventario?tab=produtos` },
        { label: "Só no Jett", value: String(stats.onlyJett) },
        { label: "Clientes da loja", value: String(stats.customers), href: `${B}/crm` },
      ],
    },
    {
      title: "Vendas",
      items: [
        { label: "Pedidos desde a conexão", value: String(stats.orders), href: `${B}/vendas` },
        { label: "Vendido desde a conexão", value: formatBRL(stats.revenueCents) },
        { label: "Vendas antigas trazidas", value: String(stats.historyOrders), href: `${B}/vendas` },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-3">
          Última conferência <span className="text-ink-2">{formatDateTime(link.lastSyncAt)}</span>. O Jett confere a loja sozinho; use o botão só se quiser ver agora.
        </p>
        {editable && (
          <Button size="sm" variant="secondary" icon={<RefreshCw className="size-4" />} disabled={!live} onClick={() => run((d) => syncStore(d), "Conferência feita.")}>
            Conferir agora
          </Button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map((g) => (
          <div key={g.title} className="rounded-xl border border-line-2 p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-3">{g.title}</p>
            <div className="grid grid-cols-3 gap-3">
              {g.items.map((x) => (
                <div key={x.label} className="min-w-0">
                  {x.href ? (
                    <Link href={x.href} className="tabular block truncate text-lg font-semibold text-ink hover:text-brand-700">
                      {x.value}
                    </Link>
                  ) : (
                    <p className="tabular truncate text-lg font-semibold text-ink">{x.value}</p>
                  )}
                  <p className="text-xs text-ink-3">{x.label}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {(warnings > 0 || (onlyJett.length > 0 && link.options.catalog)) && (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-ink">Para conferir</p>
          {warnings > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-warn-50/60 px-4 py-3">
              <span className="flex items-center gap-2 text-sm text-ink-2">
                <AlertTriangle className="size-4 text-warn" aria-hidden />
                {warnings === 1 ? "1 aviso da integração" : `${warnings} avisos da integração`} para conferir.
              </span>
              <Button size="sm" variant="ghost" onClick={() => onHistory("AVISOS")}>
                Ver avisos
              </Button>
            </div>
          )}
          {onlyJett.length > 0 && link.options.catalog && (
            <div className="space-y-3 rounded-xl border border-line-2 p-4">
              <div>
                <p className="text-sm font-medium text-ink">{onlyJett.length === 1 ? "1 produto está só no Jett" : `${onlyJett.length} produtos estão só no Jett`}</p>
                <p className="text-xs text-ink-3">Ainda não estão à venda na loja. Ao publicar, entram na loja como rascunho para você revisar fotos e descrição.</p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {onlyJett.map((p) => (
                  <Checkbox key={p.id} label={`${p.sku} — ${p.name}`} checked={pick.includes(p.id)} onChange={(v) => setPick(v ? [...pick, p.id] : pick.filter((x) => x !== p.id))} />
                ))}
              </div>
              {editable && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<PackagePlus className="size-4" />}
                  disabled={!pick.length || !live}
                  onClick={() => {
                    if (run((d) => publishToStore(d, pick), (n) => `${n} produto(s) publicados na loja.`) !== undefined) setPick([]);
                  }}
                >
                  Publicar na loja
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-ink">Últimas atividades</p>
          {link.log.length > 4 && (
            <button type="button" className="text-[13px] font-medium text-brand-700 hover:underline" onClick={() => onHistory(null)}>
              Ver histórico completo
            </button>
          )}
        </div>
        {link.log.length ? (
          <ul className="divide-y divide-line-2 rounded-xl border border-line-2">
            {link.log.slice(0, 4).map((l) => (
              <li key={l.id} className="flex items-start gap-3 px-4 py-2.5">
                <Badge tone={l.ok ? "neutral" : "warning"} withIcon={!l.ok} className="mt-0.5 shrink-0">
                  {STORE_LOG_LABEL[l.kind]}
                </Badge>
                <p className="line-clamp-2 min-w-0 flex-1 text-[13px] text-ink-2">{l.detail}</p>
                <span className="shrink-0 whitespace-nowrap text-xs text-ink-3">{formatDateTime(l.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">Nada ainda.</p>
        )}
      </div>

      {editable && live && <Simulator />}
    </div>
  );
}

/** Botões que fazem o papel da loja na demonstração. */
function Simulator() {
  const { run } = useMock();
  return (
    <div className="space-y-2 rounded-xl border border-dashed border-amber-300 bg-warn-50/50 p-4">
      <p className="text-sm font-semibold text-ink">Ver acontecendo</p>
      <p className="text-xs text-ink-3">Na demonstração, estes botões fazem o papel da loja: cada um gera o que aconteceria na loja de verdade. Ninguém digita nada no Jett.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<ShoppingBag className="size-4" />} onClick={() => run((d) => simulateStoreOrder(d), (o) => `Pedido da loja virou a venda #${o.number}.`)}>
          Cliente comprou na loja
        </Button>
        <Button size="sm" variant="secondary" icon={<PackageX className="size-4" />} onClick={() => run((d) => simulateStoreOrderShort(d), (o) => `Venda #${o.number} entrou e o saldo foi acertado.`)}>
          Loja vendeu item zerado no Jett
        </Button>
        <Button size="sm" variant="secondary" icon={<Truck className="size-4" />} onClick={() => run((d) => simulateStoreShipment(d), (r) => (r.step === "enviado" ? `Venda #${r.o.number} marcada como enviada.` : `Venda #${r.o.number} concluída.`))}>
          Loja marcou envio ou entrega
        </Button>
        <Button size="sm" variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => run((d) => simulateStoreReturn(d), (r) => `Devolução registrada na venda #${r.o.number}.`)}>
          Devolução de parte do pedido
        </Button>
        <Button size="sm" variant="secondary" icon={<ShoppingCart className="size-4" />} onClick={() => run((d) => simulateAbandonedCart(d), "Carrinho abandonado virou oportunidade.")}>
          Cliente abandonou o carrinho
        </Button>
        <Button size="sm" variant="secondary" icon={<Ban className="size-4" />} onClick={() => run((d) => simulateStoreCancel(d), (o) => `Venda #${o.number} cancelada; estoque devolvido.`)}>
          Pedido cancelado na loja
        </Button>
        <Button size="sm" variant="secondary" icon={<PackagePlus className="size-4" />} onClick={() => run((d) => simulateStoreStockEdit(d), (r) => (r.delta ? `${r.sku}: ajuste da loja trazido (${r.delta > 0 ? "+" : ""}${r.delta}).` : `${r.sku}: o Jett manteve o saldo dele.`))}>
          Estoque corrigido no painel da loja
        </Button>
      </div>
    </div>
  );
}

function SyncSection({ link, editable }: { link: MStoreLink; editable: boolean }) {
  const { run } = useMock();
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2">
        Tudo começa ligado. Desligue só o que não quiser trocar com a {STORE_PLATFORMS[link.platform].name}; a mudança vale na hora e fica registrada no histórico.
      </p>
      {!editable && <p className="text-xs text-ink-3">Somente administradores e gestores mudam estas opções.</p>}
      <SyncOptions options={link.options} disabled={!editable} onChange={(p) => run((d) => setStoreOptions(d, p), "Integração atualizada.")} />
    </div>
  );
}

const PAGE = 20;

function History({ log, filter, onFilter }: { log: MStoreLog[]; filter: StoreLogKind | "AVISOS" | null; onFilter: (f: StoreLogKind | "AVISOS" | null) => void }) {
  const [limit, setLimit] = useState(PAGE);
  const isWarning = (l: MStoreLog) => !l.ok || l.kind === "AVISO";
  const kinds = (Object.keys(STORE_LOG_LABEL) as StoreLogKind[]).filter((k) => k !== "AVISO" && log.some((l) => l.kind === k));
  const warnings = log.filter(isWarning).length;
  const rows = log.filter((l) => (filter === "AVISOS" ? isWarning(l) : filter ? l.kind === filter : true));

  const chip = (key: StoreLogKind | "AVISOS" | null, label: string, n: number) => (
    <button
      key={key ?? "todos"}
      type="button"
      aria-pressed={filter === key}
      onClick={() => (onFilter(key), setLimit(PAGE))}
      className={cx(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
        filter === key ? "border-brand bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-2 hover:border-brand/50",
      )}
    >
      {label} <span className="tabular text-ink-3">{n}</span>
    </button>
  );

  if (!log.length) return <EmptyState title="Nada ainda" description="Os pedidos, clientes e ajustes de estoque trocados com a loja aparecem aqui." />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {chip(null, "Tudo", log.length)}
        {warnings > 0 && chip("AVISOS", "Avisos", warnings)}
        {kinds.map((k) => chip(k, STORE_LOG_LABEL[k], log.filter((l) => l.kind === k).length))}
      </div>
      {rows.length ? (
        <Table>
          <thead>
            <tr>
              <Th>Quando</Th>
              <Th>Tipo</Th>
              <Th>O que aconteceu</Th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((l) => (
              <Tr key={l.id}>
                <Td className="whitespace-nowrap text-ink-3">{formatDateTime(l.at)}</Td>
                <Td>
                  <Badge tone={l.ok ? "neutral" : "warning"} withIcon={!l.ok}>
                    {STORE_LOG_LABEL[l.kind]}
                  </Badge>
                </Td>
                <Td className="text-[13px] text-ink-2">
                  {l.detail}{" "}
                  {l.href && (
                    <Link href={l.href} className="whitespace-nowrap font-medium text-brand-700 hover:underline">
                      Abrir
                    </Link>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <p className="text-sm text-ink-3">Nada deste tipo ainda.</p>
      )}
      {rows.length > limit && (
        <div className="flex justify-center">
          <Button size="sm" variant="ghost" onClick={() => setLimit(limit + PAGE)}>
            Mostrar mais ({rows.length - limit})
          </Button>
        </div>
      )}
    </div>
  );
}

function ConnectionSection({ link, editable }: { link: MStoreLink; editable: boolean }) {
  const { run } = useMock();
  const toast = useToast();
  const [confirmOff, setConfirmOff] = useState(false);
  const info = STORE_PLATFORMS[link.platform];
  const live = link.status === "CONECTADA";

  const rows: [string, React.ReactNode][] = [
    ["Plataforma", info.name],
    ["Endereço da loja", link.storeUrl],
    ["Acesso", link.credentialHint ?? "—"],
    ["Conectada por", `${link.connectedBy} em ${formatDateTime(link.connectedAt)}`],
    ["Última conferência", formatDateTime(link.lastSyncAt)],
  ];

  return (
    <div className="space-y-5">
      <dl className="divide-y divide-line-2 rounded-xl border border-line-2">
        {rows.map(([k, v]) => (
          <div key={k} className="grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[180px_1fr]">
            <dt className="text-ink-3">{k}</dt>
            <dd className="min-w-0 break-words text-ink">{v}</dd>
          </div>
        ))}
      </dl>

      {link.api && (
        <div className="space-y-2 rounded-xl border border-line-2 p-4">
          <p className="text-sm font-semibold text-ink">Para quem cuida do site</p>
          <p className="text-[13px] text-ink-2">Envie cada pedido pago para o endereço abaixo, com o token da empresa no cabeçalho. Estoque e preços podem ser consultados pela API do Jett com o mesmo token.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-canvas px-2 py-1 text-xs">{link.api.endpoint}</code>
            <Button size="sm" variant="secondary" icon={<Copy className="size-4" />} onClick={() => navigator.clipboard?.writeText(link.api!.endpoint).then(() => toast("Copiado.", "success"), () => toast("Não foi possível copiar.", "warning"))}>
              Copiar
            </Button>
            <span className="text-xs text-ink-3">Token: {link.api.tokenHint} (mostrado por inteiro só uma vez, na conexão)</span>
          </div>
        </div>
      )}

      {editable && (
        <div className="divide-y divide-line-2 rounded-xl border border-line-2">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">{live ? "Pausar sincronização" : "Retomar sincronização"}</p>
              <p className="text-xs text-ink-3">{live ? "A loja continua vendendo; nada é trocado com o Jett até você retomar." : "Ao retomar, o Jett confere produtos, estoque e pedidos de novo."}</p>
            </div>
            <Button variant="secondary" icon={live ? <Pause className="size-4" /> : <Play className="size-4" />} onClick={() => run((d) => setStorePaused(d, live), live ? "Sincronização pausada." : "Sincronização retomada.")}>
              {live ? "Pausar" : "Retomar"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">Desconectar a loja</p>
              <p className="text-xs text-ink-3">Produtos, clientes e vendas já trazidos continuam no Jett.</p>
            </div>
            {confirmOff ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => setConfirmOff(false)}>
                  Manter
                </Button>
                <Button variant="danger" icon={<Unplug className="size-4" />} onClick={() => run((d) => disconnectStore(d), "Loja desconectada.")}>
                  Confirmar desconexão
                </Button>
              </div>
            ) : (
              <Button variant="danger" icon={<Unplug className="size-4" />} onClick={() => setConfirmOff(true)}>
                Desconectar
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
