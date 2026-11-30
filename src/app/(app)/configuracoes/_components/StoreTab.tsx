"use client";

/**
 * Configurações → Loja virtual: conectar Nuvemshop, Shopify, Tray, Loja Integrada, WooCommerce, VTEX,
 * outra plataforma (API do Jett) ou a loja de teste; escolher o que sincronizar; acompanhar o histórico.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, Check, Copy, KeyRound, Lock, PackagePlus, PackageX, Pause, Play, PlugZap, RefreshCw, ShieldCheck, ShoppingBag, ShoppingCart, Store, Truck, Undo2, Unplug } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Field, Input, Modal, Notice, Select, Table, Td, Th, Tr, cx, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";

type Options = { catalog: boolean; stock: boolean; stockSource: "JETT" | "LOJA"; orders: boolean; history: boolean; customers: boolean; fulfillment: boolean; cancellations: boolean; carts: boolean; chat: boolean };
type OptionKey = Exclude<keyof Options, "stockSource">;
type Platform = { id: string; name: string; auth: "OAUTH" | "KEY" | "API"; authLabel: string; fields: { key: string; label: string; placeholder: string; secret?: boolean; hint?: string }[]; available: boolean; reason: string | null };
type Conn = {
  id: string;
  platform: string;
  platformName: string;
  auth: string;
  status: "CONECTADA" | "PAUSADA" | "ERRO";
  storeUrl: string;
  storeName: string | null;
  credentialHint: string | null;
  options: Options;
  importedAt: string | null;
  importState: { linked?: number; created?: number; customersNew?: number; customersLinked?: number; phase?: string; history?: { done?: boolean; count?: number } };
  lastSyncAt: string | null;
  lastError: string | null;
  createdAt: string;
  canPublish: boolean;
  canFulfill: boolean;
  api: { ordersUrl: string; stockUrl: string } | null;
};
type Status = {
  connection: Conn | null;
  platforms: Platform[];
  active: boolean;
  events: { id: string; at: string; kind: string; ok: boolean; detail: string; href: string | null }[];
  stats: { products: number; onlyInJett: number; orders: number; revenueCents: number; historyOrders: number; customers: number } | null;
  onlyInJett: { id: string; sku: string; name: string }[];
  simulation: boolean;
};

const DEFAULT_OPTIONS: Options = { catalog: true, stock: true, stockSource: "JETT", orders: true, history: true, customers: true, fulfillment: true, cancellations: true, carts: true, chat: true };

const OPTION_INFO: { key: OptionKey; label: string; where: string; desc: string }[] = [
  { key: "catalog", label: "Produtos", where: "Estoque", desc: "Produtos da loja entram no Jett, ligados pelo SKU. Os que só existem na loja são criados aqui com o preço e, quando a plataforma guarda, o custo." },
  { key: "stock", label: "Estoque", where: "Estoque", desc: "Cada venda, compra recebida, devolução ou ajuste atualiza o saldo na loja, para não vender o que acabou." },
  { key: "orders", label: "Pedidos", where: "Vendas", desc: "Cada pedido pago na loja vira venda sozinho: baixa o estoque, registra o recebimento e prepara o e-mail de confirmação. Se a loja vender algo que no Jett está zerado, a venda entra mesmo assim e o saldo é acertado, com aviso para conferir." },
  { key: "history", label: "Vendas antigas", where: "Vendas e Relatórios", desc: "Os pedidos pagos dos últimos 12 meses entram em Vendas como histórico, para relatórios, clientes e avisos de estoque já começarem certos. Não mexem no estoque: o saldo da loja já desconta essas vendas." },
  { key: "customers", label: "Clientes", where: "Clientes", desc: "Quem compra ou se cadastra na loja entra em Clientes. Se o e-mail já existe, junta no mesmo cadastro." },
  { key: "fulfillment", label: "Status de entrega", where: "Vendas", desc: "Nos dois sentidos: marcou enviado ou concluído no Jett, a loja avisa o cliente; marcou enviado (com rastreio) ou entregue na loja, a venda se atualiza no Jett." },
  { key: "cancellations", label: "Cancelamentos e devoluções", where: "Vendas", desc: "Pedido cancelado na loja é cancelado no Jett. Devolução de parte do pedido (Shopify e WooCommerce) entra como devolução: a peça volta ao estoque e o valor sai do recebido." },
  { key: "carts", label: "Carrinhos abandonados", where: "Clientes e E-mails", desc: "Viram oportunidade. Se o cliente aceitou novidades, a IA prepara um e-mail que só sai depois de aprovado." },
  { key: "chat", label: "Chat do site na loja", where: "Atendimento", desc: "O botão de atendimento com a IA aparece nas páginas da loja (exige o chat do site aberto)." },
];
const KIND_LABEL: Record<string, string> = { CONEXAO: "Conexão", CATALOGO: "Produtos", ESTOQUE: "Estoque", PEDIDO: "Pedido", CLIENTE: "Clientes", ENTREGA: "Entrega", CANCELAMENTO: "Cancelamento", CARRINHO: "Carrinho", CHAT: "Chat", ERRO: "Erro" };

export function StoreTab({ editable, canPublish, fromSignup, notice }: { editable: boolean; canPublish: boolean; fromSignup: boolean; notice: { ok?: boolean; error?: string } }) {
  const [data, setData] = useState<Status | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const toast = useToast();
  const load = useCallback(async () => {
    try {
      setData(await api<Status>("/api/lojas"));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar.");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (notice.ok) toast("Loja conectada. Trazendo produtos e clientes…", "success");
  }, [notice.ok, toast]);

  if (loadError) return <Notice tone="danger">{loadError}</Notice>;
  if (!data) return <p className="text-sm text-ink-3" role="status">Carregando…</p>;
  const c = data.connection;
  return (
    <div className="space-y-5">
      {fromSignup && (
        <Notice tone="info" title="Último passo: conecte a sua loja virtual (opcional)">
          Se a empresa vende pela internet, conecte agora e o Jett passa a receber pedidos, clientes e produtos sozinho. Depois é só pagar a primeira mensalidade em{" "}
          <Link href="/configuracoes?tab=plano" className="font-medium underline">
            Plano e cobrança
          </Link>
          .
        </Notice>
      )}
      {notice.error && <Notice tone="danger" title="A conexão não foi concluída">{notice.error}</Notice>}
      {!data.active && (
        <Notice tone="warning" title="A sincronização começa quando a conta for liberada">
          Você já pode conectar a loja. Pedidos, produtos e clientes passam a ser trocados assim que o pagamento da primeira mensalidade for confirmado.
        </Notice>
      )}
      <Card>
        <CardHeader
          title="Loja virtual"
          subtitle="Liga o Jett à loja na internet: pedidos, clientes, produtos, estoque, entregas, carrinhos e o chat da IA no mesmo lugar."
          icon={<Store className="size-4" />}
          actions={c ? <StatusBadge status={c.status} /> : <Badge tone="warning">Não conectada</Badge>}
        />
        <CardBody>
          {c ? (
            <Connected data={data} c={c} editable={editable} canPublish={canPublish} reload={load} />
          ) : editable ? (
            <ConnectFlow platforms={data.platforms} onConnected={load} />
          ) : (
            <Notice tone="info" title="Somente administradores e gestores conectam a loja">Peça para quem administra a empresa conectar aqui.</Notice>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function StatusBadge({ status }: { status: Conn["status"] }) {
  if (status === "CONECTADA") return <Badge tone="success">Conectada</Badge>;
  if (status === "PAUSADA") return <Badge tone="warning">Pausada</Badge>;
  return <Badge tone="danger">Precisa de atenção</Badge>;
}

// ------------------------------------------------------------------ conectar

function OptionsEditor({ options, onChange, disabled }: { options: Options; onChange: (p: Partial<Options>) => void; disabled?: boolean }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        {OPTION_INFO.map((o) => (
          <div key={o.key} className={cx("rounded-lg border border-line-2 p-3", disabled && "opacity-70")}>
            <Checkbox
              label={
                <span className="font-medium text-ink">
                  {o.label} <span className="font-normal text-ink-3">· {o.where}</span>
                </span>
              }
              hint={o.desc}
              checked={options[o.key]}
              onChange={(v) => !disabled && onChange({ [o.key]: v })}
            />
          </div>
        ))}
      </div>
      {options.stock && (
        <Field label="Quem manda no estoque?" htmlFor="st-src" hint="Quando os saldos forem diferentes, este lado vale. Recomendado: o Jett, que registra compras, lotes e devoluções.">
          <Select id="st-src" value={options.stockSource} disabled={disabled} onChange={(e) => onChange({ stockSource: e.target.value as Options["stockSource"] })} className="max-w-md">
            <option value="JETT">O Jett (o saldo daqui vai para a loja)</option>
            <option value="LOJA">A loja virtual (o saldo da loja vem para o Jett)</option>
          </Select>
        </Field>
      )}
    </div>
  );
}

function ConnectFlow({ platforms, onConnected }: { platforms: Platform[]; onConnected: () => void }) {
  const [pid, setPid] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [options, setOptions] = useState<Options>(DEFAULT_OPTIONS);
  const [step, setStep] = useState<"plataforma" | "dados">("plataforma");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const p = platforms.find((x) => x.id === pid) ?? null;

  const submit = async () => {
    if (!p) return;
    setError(null);
    for (const f of p.fields) if (!(fields[f.key] ?? "").trim()) return setError(`Preencha: ${f.label}.`);
    setPending(true);
    try {
      if (p.auth === "OAUTH") {
        const r = await api<{ url: string }>("/api/lojas", { body: { action: "autorizar", platform: p.id, fields, options } });
        window.location.assign(r.url);
        return;
      }
      const r = await api<{ apiToken: string | null }>("/api/lojas", { body: { action: "conectar", platform: p.id, fields, options } });
      if (r.apiToken) setToken(r.apiToken);
      else onConnected();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível conectar.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-4">
      {step === "plataforma" && (
        <>
          <p className="text-sm text-ink-2">Em qual plataforma está a sua loja virtual?</p>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Plataforma da loja virtual">
            {platforms.map((x) => {
              const on = pid === x.id;
              return (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!x.available}
                  onClick={() => (setPid(x.id), setFields({}), setError(null))}
                  className={cx(
                    "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    on ? "border-brand bg-brand-50/60 ring-1 ring-brand" : "border-line bg-surface enabled:hover:border-brand/50",
                    (x.id === "API" || x.id === "SIMULACAO") && "sm:col-span-2",
                  )}
                >
                  <span className={cx("grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold", on ? "bg-brand text-white" : "bg-canvas text-ink-2")} aria-hidden>
                    {x.id === "API" ? <PlugZap className="size-4" /> : x.name.slice(0, 1)}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{x.name}</span>
                    <span className="block text-xs text-ink-3">{x.available ? x.authLabel : x.reason}</span>
                  </span>
                  {on && <Check className="ml-auto size-4 shrink-0 text-brand" aria-hidden />}
                </button>
              );
            })}
          </div>
        </>
      )}

      {step === "dados" && p && (
        <>
          <div className="flex items-center gap-2">
            <Store className="size-4 text-brand" aria-hidden />
            <p className="text-sm font-semibold text-ink">{p.name}</p>
            <Badge withIcon={false}>{p.authLabel}</Badge>
          </div>
          {p.fields.map((f) => (
            <Field key={f.key} label={f.label} htmlFor={`st-${f.key}`} hint={f.hint}>
              <Input id={`st-${f.key}`} type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false} placeholder={f.placeholder} value={fields[f.key] ?? ""} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />
            </Field>
          ))}
          {p.fields.some((f) => f.secret) && (
            <p className="flex items-start gap-1.5 text-xs text-ink-3">
              <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden /> A chave fica guardada cifrada no servidor e ninguém da equipe consegue vê-la depois; aparece só o final. Para cortar o acesso, apague a chave no painel da loja ou desconecte aqui.
            </p>
          )}
          {p.auth === "OAUTH" && <p className="text-sm text-ink-3">Ao continuar, você vai para a {p.name}, entra com a sua senha na página dela e confirma o acesso do Jett. Depois volta para cá.</p>}
          {p.auth === "API" && (
            <Notice tone="info" title="Como funciona com outras plataformas">
              O Jett gera um token só da sua empresa. Quem cuida do site envia cada pedido para o Jett e consulta estoque e preços pela API. O manual fica em docs/integracao-loja-api.md.
            </Notice>
          )}
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">O que trocar com a loja</p>
            <p className="text-xs text-ink-3">Tudo vem ligado. Dá para mudar depois.</p>
            <OptionsEditor options={options} onChange={(x) => setOptions({ ...options, ...x })} />
          </div>
        </>
      )}

      {error && <Notice tone="danger">{error}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-2 pt-4">
        {step === "dados" ? (
          <Button variant="ghost" onClick={() => (setStep("plataforma"), setError(null))}>
            Voltar
          </Button>
        ) : (
          <span />
        )}
        {step === "plataforma" ? (
          <Button disabled={!p} onClick={() => setStep("dados")}>
            Continuar
          </Button>
        ) : (
          <Button loading={pending} onClick={submit} icon={p?.auth === "OAUTH" ? <ShieldCheck className="size-4" /> : p?.auth === "KEY" ? <KeyRound className="size-4" /> : <PlugZap className="size-4" />}>
            {p?.auth === "OAUTH" ? `Autorizar na ${p.name}` : "Conectar e trazer os dados"}
          </Button>
        )}
      </div>

      <Modal open={!!token} onClose={() => (setToken(null), onConnected())} title="Token da API da loja">
        <div className="space-y-3">
          <p className="text-sm text-ink-2">Entregue este token a quem cuida do site. Ele aparece <strong>só agora</strong>; se perder, desconecte e conecte de novo para gerar outro.</p>
          <code className="block break-all rounded-lg bg-canvas p-3 text-xs">{token}</code>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" icon={<Copy className="size-4" />} onClick={() => token && navigator.clipboard?.writeText(token)}>
              Copiar
            </Button>
            <Button onClick={() => (setToken(null), onConnected())}>Já guardei</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ conectada

function Connected({ data, c, editable, canPublish, reload }: { data: Status; c: Conn; editable: boolean; canPublish: boolean; reload: () => Promise<void> }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [confirmOff, setConfirmOff] = useState(false);
  const historyPending = !!c.importedAt && c.options.orders && c.options.history !== false && !c.importState.history?.done;
  const importing = (!c.importedAt || historyPending) && c.status === "CONECTADA" && data.active;
  const loop = useRef(false);

  const act = async (key: string, body: Record<string, unknown>, ok?: string | ((r: unknown) => string | null)) => {
    setBusy(key);
    try {
      const r = await api("/api/lojas", { body });
      const msg = typeof ok === "function" ? ok(r) : ok;
      if (msg) toast(msg, "success");
      await reload();
      return r;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Falha na operação.", "danger");
      return undefined;
    } finally {
      setBusy(null);
    }
  };

  // importação inicial em etapas: a tela chama até terminar
  useEffect(() => {
    if (!importing || loop.current) return;
    loop.current = true;
    let stop = false;
    (async () => {
      for (let i = 0; i < 60 && !stop; i++) {
        try {
          const r = await api<{ importing?: boolean; historyPending?: boolean; error?: boolean }>("/api/lojas", { body: { action: "sincronizar" } });
          await reload();
          if ((!r.importing && !r.historyPending) || r.error) break;
        } catch {
          break;
        }
      }
      loop.current = false;
    })();
    return () => {
      stop = true;
    };
  }, [importing, reload]);

  const s = data.stats!;
  const live = c.status === "CONECTADA";
  const resultMsg: Record<string, string> = { CRIADO: "Pedido da loja virou venda.", RASCUNHO: "Pedido não pôde ser confirmado: ficou como rascunho.", CANCELADO: "Venda cancelada e estoque devolvido.", IGNORADO: "Nada mudou.", JA_EXISTE: "Já recebido." };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span>
          <span className="text-ink-3">Plataforma </span>
          <strong className="text-ink">{c.platformName}</strong>
        </span>
        <span>
          <span className="text-ink-3">Loja </span>
          <strong className="text-ink">{c.storeName ? `${c.storeName} · ` : ""}{c.storeUrl}</strong>
        </span>
        {c.credentialHint && (
          <span>
            <span className="text-ink-3">Acesso </span>
            <span className="font-mono text-ink-2">{c.credentialHint}</span>
          </span>
        )}
        <span className="text-ink-3">
          Conectada em {formatDateTime(c.createdAt)}
          {c.lastSyncAt ? ` · última conferência ${formatDateTime(c.lastSyncAt)}` : ""}
        </span>
      </div>

      {c.status === "ERRO" && (
        <Notice tone="danger" title="A loja parou de sincronizar">
          {c.lastError ?? "O acesso à loja falhou."} {c.auth === "OAUTH" ? "Desconecte e conecte de novo para autorizar outra vez." : "Confira a chave no painel da loja; se mudou, desconecte e conecte de novo."}
        </Notice>
      )}
      {c.status === "CONECTADA" && c.lastError && (
        <Notice tone="warning" title="Último aviso da integração">
          {c.lastError}
        </Notice>
      )}
      {importing && !c.importedAt && (
        <Notice tone="info" title="Trazendo os dados da loja…">
          {(c.importState.linked ?? 0) + (c.importState.created ?? 0)} produtos e {(c.importState.customersNew ?? 0) + (c.importState.customersLinked ?? 0)} clientes até agora. Pode sair desta tela: a importação continua sozinha.
        </Notice>
      )}
      {!live && c.status === "PAUSADA" && (
        <Notice tone="warning" title="Sincronização pausada">
          A loja continua vendendo, mas nada é trocado até você retomar. Ao retomar, o Jett busca os pedidos do período.
        </Notice>
      )}

      {c.api && (
        <div className="space-y-2 rounded-xl border border-line-2 p-4">
          <p className="text-sm font-semibold text-ink">Para quem cuida do site</p>
          <p className="text-[13px] text-ink-2">
            Envie cada pedido para <code className="rounded bg-canvas px-1 text-xs">POST {c.api.ordersUrl}</code> e consulte estoque e preços em <code className="rounded bg-canvas px-1 text-xs">GET {c.api.stockUrl}</code>, com o cabeçalho <code className="rounded bg-canvas px-1 text-xs">Authorization: Bearer &lt;token&gt;</code>. Token: {c.credentialHint}.
          </p>
        </div>
      )}

      {historyPending && live && (
        <Notice tone="info" title="Trazendo as vendas dos últimos 12 meses…">
          {c.importState.history?.count ?? 0} vendas antigas até agora. Entram como histórico, sem mexer no estoque. Pode sair desta tela: continua sozinho.
        </Notice>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        {[
          { label: "Produtos sincronizados", value: String(s.products), href: "/estoque" },
          { label: "Só no Jett", value: String(s.onlyInJett) },
          { label: "Pedidos desde a conexão", value: String(s.orders), href: "/vendas?canal=LOJA_VIRTUAL" },
          { label: "Vendido desde a conexão", value: formatBRL(s.revenueCents) },
          { label: "Vendas antigas trazidas", value: String(s.historyOrders ?? 0), href: "/vendas?canal=LOJA_VIRTUAL" },
          { label: "Clientes da loja", value: String(s.customers), href: "/crm" },
        ].map((x) => (
          <div key={x.label} className="rounded-xl border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-3">{x.label}</p>
            {x.href ? (
              <Link href={x.href} className="tabular text-lg font-semibold text-ink hover:text-brand-700">
                {x.value}
              </Link>
            ) : (
              <p className="tabular text-lg font-semibold text-ink">{x.value}</p>
            )}
          </div>
        ))}
      </div>

      {c.platform === "SIMULACAO" && editable && live && c.importedAt && (
        <div className="space-y-2 rounded-xl border border-dashed border-amber-300 bg-warn-50/50 p-4">
          <p className="text-sm font-semibold text-ink">Loja de teste: fazer acontecer</p>
          <p className="text-xs text-ink-3">Cada botão faz o papel de um cliente na loja de teste. Os dados entram no Jett de verdade (vendas, estoque, clientes).</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={busy === "PEDIDO"} icon={<ShoppingBag className="size-4" />} onClick={() => act("PEDIDO", { action: "simular", kind: "PEDIDO" }, (r) => resultMsg[(r as { result: string }).result] ?? null)}>
              Cliente comprou na loja
            </Button>
            <Button size="sm" variant="secondary" loading={busy === "SEM_SALDO"} icon={<PackageX className="size-4" />} onClick={() => act("SEM_SALDO", { action: "simular", kind: "SEM_SALDO" }, "A venda entrou e o saldo foi acertado.")}>
              Loja vendeu item zerado no Jett
            </Button>
            <Button size="sm" variant="secondary" loading={busy === "ENVIO"} icon={<Truck className="size-4" />} onClick={() => act("ENVIO", { action: "simular", kind: "ENVIO" }, "Envio da loja registrado na venda.")}>
              Loja marcou envio ou entrega
            </Button>
            <Button size="sm" variant="secondary" loading={busy === "DEVOLUCAO"} icon={<Undo2 className="size-4" />} onClick={() => act("DEVOLUCAO", { action: "simular", kind: "DEVOLUCAO" }, "Devolução registrada na venda.")}>
              Devolução de parte do pedido
            </Button>
            <Button size="sm" variant="secondary" loading={busy === "CARRINHO"} icon={<ShoppingCart className="size-4" />} onClick={() => act("CARRINHO", { action: "simular", kind: "CARRINHO" }, "Carrinho abandonado registrado.")}>
              Cliente abandonou o carrinho
            </Button>
            <Button size="sm" variant="secondary" loading={busy === "CANCELAMENTO"} icon={<Ban className="size-4" />} onClick={() => act("CANCELAMENTO", { action: "simular", kind: "CANCELAMENTO" }, (r) => resultMsg[(r as { result: string }).result] ?? null)}>
              Pedido cancelado na loja
            </Button>
          </div>
        </div>
      )}

      {editable && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" loading={busy === "sync"} disabled={!live} icon={<RefreshCw className="size-4" />} onClick={() => act("sync", { action: "sincronizar" }, "Conferência feita.")}>
            Conferir tudo agora
          </Button>
        </div>
      )}

      {data.onlyInJett.length > 0 && c.options.catalog && c.importedAt && (
        <div className="space-y-3 rounded-xl border border-line-2 p-4">
          <p className="text-sm font-semibold text-ink">Produtos só no Jett ({data.onlyInJett.length})</p>
          <p className="text-xs text-ink-3">
            {c.canPublish ? "Ainda não estão na loja. Ao publicar, entram como rascunho/ocultos para você revisar fotos e descrição." : `A ${c.platformName} não deixa o Jett criar produtos. Cadastre na loja com o mesmo SKU que o Jett liga sozinho.`}
          </p>
          <div className="flex max-h-48 flex-wrap gap-x-5 gap-y-2 overflow-y-auto">
            {data.onlyInJett.map((p) =>
              c.canPublish && canPublish ? (
                <Checkbox key={p.id} label={`${p.sku} — ${p.name}`} checked={pick.includes(p.id)} onChange={(v) => setPick(v ? [...pick, p.id] : pick.filter((x) => x !== p.id))} />
              ) : (
                <span key={p.id} className="text-sm text-ink-2">
                  {p.sku} — {p.name}
                </span>
              ),
            )}
          </div>
          {c.canPublish && canPublish && (
            <Button
              size="sm"
              variant="secondary"
              icon={<PackagePlus className="size-4" />}
              disabled={!pick.length || !live}
              loading={busy === "pub"}
              onClick={async () => {
                if ((await act("pub", { action: "publicar", productIds: pick }, (r) => `${(r as { published: number }).published} produto(s) publicados.`)) !== undefined) setPick([]);
              }}
            >
              Publicar na loja
            </Button>
          )}
        </div>
      )}

      <div className="space-y-3">
        <p className="text-sm font-semibold text-ink">O que o Jett troca com a loja</p>
        <OptionsEditor options={c.options} disabled={!editable || !!busy} onChange={(p) => act("opt", { action: "opcoes", options: p }, "Integração atualizada.")} />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">Histórico da integração</p>
        {data.events.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Quando</Th>
                <Th>Tipo</Th>
                <Th>O que aconteceu</Th>
              </tr>
            </thead>
            <tbody>
              {data.events.map((e) => (
                <Tr key={e.id}>
                  <Td className="whitespace-nowrap text-ink-3">{formatDateTime(e.at)}</Td>
                  <Td>
                    <Badge tone={e.ok ? "neutral" : "warning"} withIcon={!e.ok}>
                      {KIND_LABEL[e.kind] ?? e.kind}
                    </Badge>
                  </Td>
                  <Td className="text-[13px] text-ink-2">
                    {e.detail}{" "}
                    {e.href && (
                      <Link href={e.href} className="whitespace-nowrap font-medium text-brand-700 hover:underline">
                        Abrir
                      </Link>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Nada ainda" description="Pedidos, clientes e ajustes de estoque trocados com a loja aparecem aqui." />
        )}
      </div>

      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-2 pt-4">
          {c.status !== "ERRO" && (
            <Button variant="secondary" loading={busy === "pause"} icon={live ? <Pause className="size-4" /> : <Play className="size-4" />} onClick={() => act("pause", { action: live ? "pausar" : "retomar" }, live ? "Sincronização pausada." : "Sincronização retomada.")}>
              {live ? "Pausar sincronização" : "Retomar sincronização"}
            </Button>
          )}
          {confirmOff ? (
            <>
              <span className="text-xs text-ink-3">Produtos, clientes e vendas já trazidos continuam no Jett.</span>
              <Button variant="ghost" onClick={() => setConfirmOff(false)}>
                Manter
              </Button>
              <Button variant="danger" loading={busy === "off"} icon={<Unplug className="size-4" />} onClick={() => act("off", { action: "desconectar" }, "Loja desconectada.")}>
                Confirmar desconexão
              </Button>
            </>
          ) : (
            <Button variant="danger" icon={<Unplug className="size-4" />} onClick={() => setConfirmOff(true)}>
              Desconectar
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
