"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BellOff, CalendarDays, ClipboardCheck, Clock, FileDown, Flag, Gift, Megaphone, MinusCircle, PackageCheck, SearchCheck, ShoppingBag, Store, Tag, Truck, Users } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, Modal, Notice, Select, StatStrip, cx } from "@/components/ui";
import { api, useAction } from "@/lib/api";
import { formatBRL } from "@/lib/money";
import { addDays } from "@/lib/dates";
import { COUNT_REASONS, FEEDBACK_INFO, OUT_KINDS, STATUS_INFO, STUCK_ACTION_INFO, brShort as br, perDayText, promoPrice, suggestedMarkdownPct, upcomingDates, type FeedbackReason, type OutKind, type SmartRow, type StuckAction } from "@/lib/smart-stock";
import type { SmartStockPage } from "@/server/services/smart-stock";
import { ProductPicker, type PickedProduct } from "./ProductPicker";

type Perms = { write: boolean; costs: boolean; settings: boolean; orders: boolean };
const un = (n: number) => `${n} un.`;

/** Ação da aba: chama a API e mostra a frase que o servidor devolve. */
function useSmart() {
  const { run, pending } = useAction();
  const send = (body: Record<string, unknown>, fallback?: string) => run(() => api<{ message: string | null }>("/api/stock/smart", { body }), (r) => r.message ?? fallback ?? null);
  return { send, pending };
}

export function SmartTab({ data, perms }: { data: SmartStockPage; perms: Perms }) {
  const g = data.groups;
  const sp = useSearchParams();
  const focus = sp.get("p") ?? "";
  const ver = sp.get("ver") ?? "";
  useEffect(() => {
    const id = focus ? `smart-${focus}` : ver === "empacados" ? "smart-empacados" : ver === "conferir" ? "smart-conferir" : "";
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focus, ver]);

  const restock = [...g.out, ...g.now, ...g.week];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <QuickOutButton perms={perms} />
        {perms.costs && (
          <a
            href="/api/stock/inventario"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-sm font-medium text-ink transition-colors hover:bg-canvas"
            title={`Quantidade e custo de cada produto. Em 31/12, é o inventário de fim de ano que o contador pede.`}
          >
            <FileDown className="size-4" aria-hidden /> Inventário para o contador
          </a>
        )}
        <p className="ml-auto text-[13px] text-ink-3">Vendeu pelo WhatsApp, Instagram ou no balcão sem passar pela loja virtual? Registre aqui para o estoque não se perder.</p>
      </div>

      {data.learning && <LearningNotice until={data.learning} canEnd={perms.settings} />}

      <StatStrip
        cols="xl:grid-cols-5"
        className="md:grid-cols-5"
        items={[
          { label: "Para conferir", value: g.check.length, hint: "o número pode não bater com a prateleira", tone: g.check.length ? "warning" : "neutral" },
          { label: "Acabaram", value: g.out.length, hint: g.lostPerDayCents ? `cerca de ${formatBRL(g.lostPerDayCents)} por dia sem vender` : "nenhum produto que vende está zerado", tone: g.out.length ? "danger" : "neutral" },
          { label: "Comprar agora", value: g.now.length, hint: "acabam antes de a reposição chegar", tone: g.now.length ? "danger" : "neutral" },
          { label: "Comprar esta semana", value: g.week.length, hint: "ainda dá tempo, mas não espere", tone: g.week.length ? "warning" : "neutral" },
          { label: "Empacados", value: g.stuck.length, hint: perms.costs && g.stuckCents ? `${formatBRL(g.stuckCents)} parados a custo` : "sem vender no tempo combinado", tone: g.stuck.length ? "warning" : "neutral" },
        ]}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {g.check.length > 0 && (
            <Card id="smart-conferir">
              <CardHeader icon={<SearchCheck className="size-5 text-ink-3" />} title="Saldo para conferir" subtitle="O Jett desconfia destes números. Antes de comprar ou fazer promoção, dê uma olhada na prateleira: leva um minuto." />
              <ul className="divide-y divide-line-2 border-t border-line-2">
                {g.check.map((r) => (
                  <CheckRow key={r.product.id} r={r} focused={focus === r.product.id} perms={perms} />
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader
              icon={<ShoppingBag className="size-5 text-ink-3" />}
              title="Repor antes de acabar"
              subtitle="O Jett olha quanto cada produto vende por dia e quanto tempo suas compras levam para chegar. Avisa a tempo de comprar, não quando já acabou. A compra é sempre sua."
            />
            {restock.length ? (
              <ul className="divide-y divide-line-2 border-t border-line-2">
                {restock.map((r) => (
                  <RestockRow key={r.product.id} r={r} focused={focus === r.product.id} perms={perms} today={data.ref} />
                ))}
              </ul>
            ) : (
              <CardBody>
                <EmptyState icon={<PackageCheck className="size-5" />} title="Nada para repor agora" description="Quando um produto chegar perto da hora de comprar, ele aparece aqui. O que for urgente também chega no sino de avisos." />
              </CardBody>
            )}
            {g.coming.length > 0 && (
              <div className="border-t border-line-2 bg-canvas/60 px-5 py-3">
                <p className="mb-2 text-[13px] font-semibold text-ink-2">Reposição a caminho</p>
                <ul className="space-y-1.5">
                  {g.coming.map((r) => (
                    <ComingRow key={r.product.id} r={r} perms={perms} />
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card id="smart-empacados">
            <CardHeader
              icon={<Tag className="size-5 text-ink-3" />}
              title="Produtos empacados"
              subtitle={`Sem vender há ${data.noSaleDays} dias ou mais, ou três vezes mais tempo que o normal do produto. Cada um vem com sugestões; o preço só muda se você mudar.`}
            />
            {g.stuck.length ? (
              <ul className="divide-y divide-line-2 border-t border-line-2">
                {g.stuck.map((r) => (
                  <StuckRow
                    key={r.product.id}
                    r={r}
                    focused={focus === r.product.id}
                    perms={perms}
                    buyers={data.buyers[r.product.category] ?? 0}
                    kit={data.kit[r.product.id] ?? null}
                    promo={data.promos.active[r.product.id] ?? null}
                    promoPending={data.promos.pendingPromo.includes(r.product.id)}
                    offerPending={data.promos.pendingOffer.includes(r.product.id)}
                  />
                ))}
              </ul>
            ) : (
              <CardBody>
                <EmptyState icon={<PackageCheck className="size-5" />} title="Nenhum produto empacado" description="Tudo o que está no estoque vendeu dentro do tempo combinado." />
              </CardBody>
            )}
            {g.excess.length > 0 && (
              <div className="border-t border-line-2 px-5 py-3 text-[13px] text-ink-3">
                <span className="font-medium text-ink-2">Estoque demais, mas ainda vendendo:</span>{" "}
                {g.excess.map((r, i) => (
                  <span key={r.product.id}>
                    {i > 0 && ", "}
                    <Link href={`/inventario/sku/${r.product.id}`} className="text-brand hover:underline">
                      {r.product.name}
                    </Link>{" "}
                    ({r.rangeText ?? "dura muito tempo"})
                  </span>
                ))}
                . Vale não comprar mais até baixar.
              </div>
            )}
          </Card>

          <Quiet rows={g.quiet} perms={perms} />
        </div>

        <div className="space-y-5">
          <HowItWorks data={data} perms={perms} />
          <Calendar data={data} />
        </div>
      </div>
    </div>
  );
}

function LearningNotice({ until, canEnd }: { until: string; canEnd: boolean }) {
  const { send, pending } = useSmart();
  return (
    <Notice tone="info" title={`Modo aprendizado até ${br(until)}`}>
      Nos primeiros 14 dias, o Jett aprende o ritmo da loja e não manda aviso na hora: tudo aparece só aqui.
      {canEnd && (
        <>
          {" "}
          <button type="button" disabled={pending} className="font-medium text-brand hover:underline" onClick={() => send({ type: "endLearning" })}>
            Já pode avisar na hora
          </button>
        </>
      )}
    </Notice>
  );
}

function StatusBadge({ r }: { r: SmartRow }) {
  const i = STATUS_INFO[r.status];
  return (
    <Badge tone={i.tone} withIcon={false}>
      {i.label}
    </Badge>
  );
}

const CONF_INFO = { ALTA: { label: "Saldo confiável", cls: "text-ok" }, MEDIA: { label: "Saldo não conferido", cls: "text-ink-3" }, BAIXA: { label: "Saldo duvidoso", cls: "text-warn" } } as const;

function Name({ r }: { r: SmartRow }) {
  const conf = CONF_INFO[r.confidence];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/inventario/sku/${r.product.id}`} className="font-semibold text-ink hover:underline">
        {r.product.name}
      </Link>
      <span className="text-[12px] text-ink-3">{r.product.sku}</span>
      <StatusBadge r={r} />
      {r.abc !== "-" && (
        <span title={r.abc === "A" ? "Curva A: está entre os que mais trazem receita. Ganha folga maior." : r.abc === "B" ? "Curva B: receita média." : "Curva C: pouca receita."} className={cx("rounded px-1.5 py-0.5 text-[11px] font-semibold", r.abc === "A" ? "bg-brand-50 text-brand-700" : "bg-line-2 text-ink-3")}>
          Curva {r.abc}
        </span>
      )}
      {(r.confidence !== "MEDIA" || r.status === "CONFERIR") && (
        <span title={r.confidenceWhy} className={cx("inline-flex items-center gap-1 text-[11px] font-medium", conf.cls)}>
          <ClipboardCheck className="size-3.5" aria-hidden />
          {conf.label}
        </span>
      )}
      {r.learning && r.status !== "EMPACADO" && r.status !== "CONFERIR" && (
        <span title="Com poucas vendas a conta ainda é fraca: o Jett mostra o padrão real e uma faixa maior." className="rounded px-1.5 py-0.5 text-[11px] font-medium text-ink-3 ring-1 ring-line">
          aprendendo: {r.salesInWindow} venda{r.salesInWindow === 1 ? "" : "s"} no período
        </span>
      )}
    </div>
  );
}

function RestockRow({ r, focused, perms, today }: { r: SmartRow; focused: boolean; perms: Perms; today: string }) {
  const { send } = useSmart();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(String(r.suggestQty));
  const [eta, setEta] = useState(String(r.leadDays));
  const q = Math.max(0, Math.floor(Number(qty) || 0));
  const e = Math.max(0, Math.min(120, Math.floor(Number(eta) || 0)));
  return (
    <li id={`smart-${r.product.id}`} className={cx("px-5 py-4", focused && "bg-brand-50/50")}>
      <Name r={r} />
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{r.why}</p>
      <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-3">
        <div>
          <dt className="inline">Saldo: </dt>
          <dd className="inline font-medium text-ink-2">{un(r.product.quantity)}</dd>
        </div>
        <div>
          <dt className="inline">Vende: </dt>
          <dd className="inline font-medium text-ink-2">{perDayText(r.perDay)}</dd>
        </div>
        {r.rangeText && r.status !== "ACABOU" && (
          <div>
            <dt className="sr-only">Previsão: </dt>
            <dd className="inline font-medium text-ink-2 first-letter:uppercase">{r.rangeText}</dd>
          </div>
        )}
        {r.orderBy && r.status !== "ACABOU" && (
          <div>
            <dt className="inline">Compre até: </dt>
            <dd className={cx("inline font-medium", r.orderBy <= today ? "text-bad" : "text-ink-2")}>{r.orderBy <= today ? "hoje" : br(r.orderBy)}</dd>
          </div>
        )}
        <div>
          <dt className="inline">Suas compras chegam em: </dt>
          <dd className="inline font-medium text-ink-2">
            {r.leadDays} dias{r.leadFromHistory ? "" : " (padrão, ainda sem histórico)"}
          </dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="mr-1 rounded-lg bg-canvas px-2.5 py-1 text-[13px] text-ink-2">
          Sugestão de compra: <strong className="text-ink">{un(r.suggestQty)}</strong>
          <span className="text-ink-3"> (você ajusta ao anotar)</span>
          {perms.costs && r.unitCostCents != null && r.suggestQty > 0 ? ` · cerca de ${formatBRL(r.unitCostCents * r.suggestQty)}` : ""}
        </span>
        {perms.write && (
          <Button size="sm" variant="secondary" icon={<PackageCheck className="size-4" />} onClick={() => (setQty(String(r.suggestQty || 1)), setEta(String(r.leadDays)), setOpen(true))}>
            Já comprei
          </Button>
        )}
        <Button size="sm" variant="ghost" icon={<Clock className="size-4" />} onClick={() => send({ type: "snooze", productId: r.product.id, days: 7 })}>
          Adiar 7 dias
        </Button>
        <WrongButton r={r} perms={perms} />
      </div>
      {r.learning && <p className="mt-2 text-[12px] text-ink-3">{r.pattern}</p>}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Você já comprou ${r.product.name}?`}
        description="Fica anotado só aqui no Jett, para o aviso parar até a compra chegar. Ninguém de fora recebe nada."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={q <= 0} onClick={() => (send({ type: "ordered", productId: r.product.id, qty: q, etaDays: e }), setOpen(false))}>
              Anotar
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quantas unidades" htmlFor={`qty-${r.product.id}`}>
              <Input id={`qty-${r.product.id}`} type="number" min={1} value={qty} onChange={(ev) => setQty(ev.target.value)} />
            </Field>
            <Field label="Chega em quantos dias" htmlFor={`eta-${r.product.id}`}>
              <Input id={`eta-${r.product.id}`} type="number" min={0} max={120} value={eta} onChange={(ev) => setEta(ev.target.value)} />
            </Field>
          </div>
          {q > 0 && r.suggestQty > 0 && q < r.suggestQty * 0.7 && (r.outDays > 0 || r.status === "ACABOU") && (
            <p className="rounded-lg bg-canvas px-3 py-2 text-[13px] text-ink-2">
              Este produto está faltando há {r.outDays} dia{r.outDays === 1 ? "" : "s"}. Comprar menos que a sugestão pode fazer faltar de novo. A decisão é sua.
            </p>
          )}
          <p className="text-[13px] text-ink-3">O produto fica como “a caminho” até {br(addDays(today, e))}. Se a compra não der entrada até 3 dias depois disso, o aviso volta.</p>
        </div>
      </Modal>
    </li>
  );
}

function ComingRow({ r, perms }: { r: SmartRow; perms: Perms }) {
  const { send } = useSmart();
  return (
    <li className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
      <Truck className="size-4 text-ink-3" aria-hidden />
      <span className="font-medium text-ink">{r.product.name}</span>
      <span className="text-ink-3">
        {un(r.ordered!.qty)} compradas (anotado por {r.ordered!.by.split(" ")[0]}), chegada prevista {br(r.ordered!.eta)}
      </span>
      {perms.write && (
        <button type="button" className="ml-auto text-[13px] font-medium text-brand hover:underline" onClick={() => send({ type: "notOrdered", productId: r.product.id })}>
          Não vai chegar
        </button>
      )}
    </li>
  );
}

const ACTION_ICON: Record<StuckAction, typeof Tag> = { PROMOCAO: Tag, KIT: Gift, CLIENTES: Users, VITRINE: Store };

type ActivePromo = { fromCents: number; toCents: number; endsOn: string; pct: number; storeSynced: boolean };

function StuckRow({ r, focused, perms, buyers, kit, promo, promoPending, offerPending }: { r: SmartRow; focused: boolean; perms: Perms; buyers: number; kit: { name: string; perDay: number } | null; promo: ActivePromo | null; promoPending: boolean; offerPending: boolean }) {
  const { send, pending } = useSmart();
  const [tip, setTip] = useState<StuckAction | null>(null);
  const [promoOpen, setPromoOpen] = useState(false);
  const suggested = suggestedMarkdownPct(r);
  const [pct, setPct] = useState(String(suggested));
  const [days, setDays] = useState("15");
  const newPrice = promoPrice(r.product.priceCents, Number(pct));
  const actions = r.actions.filter((k) => k !== "CLIENTES" || buyers > 0);
  const act = (k: StuckAction) => {
    if (k === "PROMOCAO" && perms.write) return setPromoOpen(true);
    if (k === "CLIENTES" && perms.write) return send({ type: "offer", productId: r.product.id });
    setTip(tip === k ? null : k);
  };
  return (
    <li id={`smart-${r.product.id}`} className={cx("px-5 py-4", focused && "bg-brand-50/50")}>
      <Name r={r} />
      <p className="mt-1 text-sm leading-relaxed text-ink-2">
        {r.why}
        {perms.costs && r.stuckCents > 0 && <span className="text-ink-3"> {formatBRL(r.stuckCents)} parados a custo.</span>}
      </p>
      {promo ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50/60 px-3 py-2 text-[13px] text-ink-2">
          <Megaphone className="size-4 text-brand" aria-hidden />
          <span>
            Em promoção: de {formatBRL(promo.fromCents)} por <strong className="text-ink">{formatBRL(promo.toCents)}</strong> até {br(promo.endsOn)}. Depois, o preço volta sozinho{promo.storeSynced ? ", no Jett e na loja virtual" : ""}.
          </span>
          {perms.write && (
            <button type="button" disabled={pending} className="ml-auto font-medium text-brand hover:underline disabled:opacity-50" onClick={() => send({ type: "endPromo", productId: r.product.id })}>
              Encerrar agora
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {actions.map((k) => {
            const Icon = ACTION_ICON[k];
            const waiting = (k === "PROMOCAO" && promoPending) || (k === "CLIENTES" && offerPending);
            const label = waiting ? (k === "PROMOCAO" ? "Promoção esperando aprovação" : "Oferta esperando aprovação") : k === "PROMOCAO" ? `${STUCK_ACTION_INFO[k].label} (${suggested}%)` : k === "CLIENTES" ? `Oferecer a ${buyers} cliente${buyers === 1 ? "" : "s"}` : STUCK_ACTION_INFO[k].label;
            return (
              <Button
                key={k}
                size="sm"
                variant={k === actions[0] && !waiting ? "primary" : "secondary"}
                aria-expanded={tip === k}
                icon={<Icon className="size-4" />}
                title={STUCK_ACTION_INFO[k].hint}
                disabled={waiting || pending}
                onClick={() => act(k)}
              >
                {label}
              </Button>
            );
          })}
          <Button size="sm" variant="ghost" icon={<Clock className="size-4" />} onClick={() => send({ type: "snooze", productId: r.product.id, days: 30 })}>
            Adiar 30 dias
          </Button>
          <WrongButton r={r} perms={perms} />
        </div>
      )}
      {(promoPending || offerPending) && !promo && (
        <p className="mt-2 text-[12px] text-ink-3">
          {promoPending && offerPending ? "Promoção e oferta esperam" : promoPending ? "A promoção espera" : "A oferta espera"} um gestor em{" "}
          <Link href="/configuracoes?tab=aprovacoes" className="font-medium text-brand hover:underline">
            Aprovações
          </Link>
          .
        </p>
      )}
      {tip === "PROMOCAO" && (
        <Notice className="mt-3" tone="info" title={`Promoção sugerida: ${suggested}%`}>
          De {formatBRL(r.product.priceCents)} por <strong>{formatBRL(promoPrice(r.product.priceCents, suggested))}</strong>. Só gestores e administradores pedem a promoção; depois de aprovada, o preço muda no Jett e na loja virtual e volta sozinho no fim.
        </Notice>
      )}
      {tip === "KIT" && (
        <Notice className="mt-3" tone="info" title="Ideia de kit">
          {kit ? (
            <>
              Junte o {r.product.name} com o <strong>{kit.name}</strong>, que vende {perDayText(kit.perDay)}. Um kit com preço um pouco menor que os dois separados ajuda o parado a sair sem baixar o preço dele sozinho.
            </>
          ) : (
            "Nenhum produto vendendo bem para combinar agora."
          )}
        </Notice>
      )}
      {tip === "CLIENTES" && (
        <Notice className="mt-3" tone="info" title="Oferecer a quem compra parecido">
          {buyers} cliente{buyers === 1 ? "" : "s"} que compra{buyers === 1 ? "" : "m"} {r.product.category} aceit{buyers === 1 ? "ou" : "aram"} receber novidades por e-mail. Só gestores e administradores enviam a oferta; ela passa por Aprovações e sai com a opção de não receber mais.
        </Notice>
      )}
      {tip === "VITRINE" && (
        <Notice className="mt-3" tone="info" title="Mudar o destaque">
          Coloque na vitrine ou perto do caixa, e no topo da loja virtual com uma foto nova. É a ação mais barata: vale tentar antes de dar desconto.
        </Notice>
      )}
      <Modal
        open={promoOpen}
        onClose={() => setPromoOpen(false)}
        title={`Promoção de ${r.product.name}`}
        description="Vai para Aprovações. Depois de aprovada, o preço muda no Jett e na loja virtual, e volta sozinho na data de fim."
        footer={
          <>
            <Button variant="secondary" onClick={() => setPromoOpen(false)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={async () => (await send({ type: "promo", productId: r.product.id, pct: Number(pct), days: Number(days) })) && setPromoOpen(false)}>
              Pedir aprovação
            </Button>
          </>
        }
      >
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <Field label="Desconto" htmlFor={`pct-${r.product.id}`} hint="Sugerido pelo tempo parado. Começar pequeno e aumentar depois costuma custar menos.">
            <Select id={`pct-${r.product.id}`} value={pct} onChange={(e) => setPct(e.target.value)}>
              {[...new Set([10, 15, 20, 25, 30, 40, suggested])].sort((a, b) => a - b).map((v) => (
                <option key={v} value={v}>
                  {v}%
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Por quanto tempo" htmlFor={`days-${r.product.id}`}>
            <Select id={`days-${r.product.id}`} value={days} onChange={(e) => setDays(e.target.value)}>
              {[7, 15, 30].map((v) => (
                <option key={v} value={v}>
                  {v} dias
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-ink-2 sm:col-span-2">
            De {formatBRL(r.product.priceCents)} por <strong className="text-ink">{formatBRL(newPrice)}</strong>.
            {perms.costs && r.unitCostCents != null && (newPrice < r.unitCostCents ? <span className="text-bad"> Fica abaixo do custo ({formatBRL(r.unitCostCents)}).</span> : <span className="text-ink-3"> Ainda acima do custo ({formatBRL(r.unitCostCents)}).</span>)}
          </p>
        </div>
      </Modal>
    </li>
  );
}

function Quiet({ rows, perms }: { rows: SmartRow[]; perms: Perms }) {
  const { send } = useSmart();
  if (!rows.length) return null;
  return (
    <Card>
      <CardHeader icon={<BellOff className="size-5 text-ink-3" />} title="Adiados e silenciados" subtitle="Estes produtos não geram aviso até a data marcada." />
      <ul className="divide-y divide-line-2 border-t border-line-2">
        {rows.map((r) => (
          <li key={r.product.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5 text-[13px]">
            <span className="font-medium text-ink">{r.product.name}</span>
            <span className="text-ink-3">{r.muted ? "não avisar mais" : `adiado até ${br(r.snoozedUntil!)}`}</span>
            {perms.write && (
              <span className="ml-auto flex gap-3">
                {!r.muted && (
                  <button type="button" className="font-medium text-ink-3 hover:text-ink" onClick={() => send({ type: "mute", productId: r.product.id, muted: true })}>
                    Não avisar mais
                  </button>
                )}
                <button type="button" className="font-medium text-brand hover:underline" onClick={() => send({ type: "mute", productId: r.product.id, muted: false })}>
                  Voltar a avisar
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function HowItWorks({ data, perms }: { data: SmartStockPage; perms: Perms }) {
  const { send, pending } = useSmart();
  const cfg = data.settings;
  const set = (k: keyof typeof cfg, v: number) => send({ type: "settings", [k]: v });
  return (
    <Card>
      <CardHeader title="Como o Jett calcula" />
      <CardBody className="space-y-3 text-[13px] leading-relaxed text-ink-2">
        <p>
          <strong className="text-ink">Venda por dia:</strong> média dos últimos {data.windowDays} dias, sem contar os dias em que o produto estava zerado.
        </p>
        <p>
          <strong className="text-ink">Tempo de chegada:</strong> quanto as suas últimas compras levaram entre o pedido e a entrada no estoque.
        </p>
        <p>
          <strong className="text-ink">Hora de comprar:</strong> quando o que resta não cobre o tempo de chegada mais a folga. Os produtos curva A, que mais trazem receita, ganham folga maior.
        </p>
        <p>
          <strong className="text-ink">Pouca venda:</strong> produto com menos de 3 vendas no período usa o estoque mínimo cadastrado. Com menos de 8, aparece “aprendendo” e uma faixa de dias maior.
        </p>
        <p>
          <strong className="text-ink">Confiança no saldo:</strong> produto que vendia com ritmo e parou de repente, ainda com saldo, vai para “Saldo para conferir” antes de virar empacado.
        </p>
        <p>
          <strong className="text-ink">Avisos:</strong> no sino, só o urgente e uma vez por produto; os empacados, num resumo às segundas. O resto fica nesta tela. Nos primeiros 14 dias, nada sai na hora.
        </p>
        <div className="grid gap-3 border-t border-line-2 pt-3">
          <Field label="Folga de segurança" htmlFor="sm-safety">
            <Select id="sm-safety" value={String(cfg.safetyDays)} disabled={!perms.settings || pending} onChange={(e) => set("safetyDays", Number(e.target.value))}>
              {[3, 7, 14].map((v) => (
                <option key={v} value={v}>
                  {v} dias
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cada compra cobre" htmlFor="sm-buy">
            <Select id="sm-buy" value={String(cfg.buyForDays)} disabled={!perms.settings || pending} onChange={(e) => set("buyForDays", Number(e.target.value))}>
              {[15, 30, 45, 60].map((v) => (
                <option key={v} value={v}>
                  {v} dias de venda
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tempo de chegada sem histórico" htmlFor="sm-lead">
            <Select id="sm-lead" value={String(cfg.defaultLeadDays)} disabled={!perms.settings || pending} onChange={(e) => set("defaultLeadDays", Number(e.target.value))}>
              {[3, 7, 15, 30].map((v) => (
                <option key={v} value={v}>
                  {v} dias
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </CardBody>
    </Card>
  );
}

function Calendar({ data }: { data: SmartStockPage }) {
  const dates = upcomingDates(data.ref);
  const g = data.groups;
  const lead = Math.max(7, ...[...g.now, ...g.week, ...g.out].map((r) => r.leadDays + r.safetyDays));
  return (
    <Card>
      <CardHeader icon={<CalendarDays className="size-5 text-ink-3" />} title="Datas do varejo chegando" />
      <CardBody className="space-y-3 text-[13px] leading-relaxed text-ink-2">
        {dates.length ? (
          dates.map((d) => {
            const late = d.inDays < lead + 7;
            return (
              <div key={d.name + d.on} className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-canvas text-center text-[11px] font-semibold leading-tight text-ink-2">{br(d.on).slice(0, 5)}</span>
                <div>
                  <p className="font-semibold text-ink">
                    {d.name} em {d.inDays} dias
                  </p>
                  <p>{late ? "Já está em cima: confira hoje o estoque dos produtos curva A." : `Para a compra chegar a tempo, decida até ${br(addDays(d.on, -lead - 7))}.`}</p>
                </div>
              </div>
            );
          })
        ) : (
          <p className="text-ink-3">Nenhuma data forte nos próximos 75 dias.</p>
        )}
      </CardBody>
    </Card>
  );
}

/** Contagem às cegas: a pessoa conta sem ver o número do sistema (assim não "acerta" pelo número). */
function CountModal({ r, open, onClose }: { r: SmartRow; open: boolean; onClose: () => void }) {
  const { send } = useSmart();
  const [n, setN] = useState("");
  const [reason, setReason] = useState<string>(COUNT_REASONS[0]);
  const v = n.trim() === "" ? null : Math.max(0, Math.floor(Number(n)));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Quantos ${r.product.name} tem na prateleira?`}
      description="Conte o que está na loja (e no depósito) sem olhar o número do sistema. Se der diferente, o Jett corrige e guarda o motivo."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={v == null || Number.isNaN(v)} onClick={() => (send({ type: "count", productId: r.product.id, counted: v, reason }), onClose(), setN(""))}>
            Salvar contagem
          </Button>
        </>
      }
    >
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <Field label="Unidades contadas" htmlFor={`count-${r.product.id}`}>
          <Input id={`count-${r.product.id}`} type="number" min={0} inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} />
        </Field>
        <Field label="Se der diferença, o motivo provável" htmlFor={`creason-${r.product.id}`}>
          <Select id={`creason-${r.product.id}`} value={reason} onChange={(e) => setReason(e.target.value)}>
            {COUNT_REASONS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Field>
        {r.product.variant && <p className="text-[13px] text-ink-3 sm:col-span-2">Dica: aproveite e conte os outros tamanhos e cores deste modelo; venda no tamanho errado é um erro comum.</p>}
      </div>
    </Modal>
  );
}

function CheckRow({ r, focused, perms }: { r: SmartRow; focused: boolean; perms: Perms }) {
  const { send } = useSmart();
  const [open, setOpen] = useState(false);
  return (
    <li id={`smart-${r.product.id}`} className={cx("px-5 py-4", focused && "bg-brand-50/50")}>
      <Name r={r} />
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{r.confidenceWhy}</p>
      <p className="mt-1 text-[12px] text-ink-3">{r.pattern}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {perms.write && (
          <Button size="sm" icon={<ClipboardCheck className="size-4" />} onClick={() => setOpen(true)}>
            Contar agora
          </Button>
        )}
        <Button size="sm" variant="ghost" icon={<Clock className="size-4" />} onClick={() => send({ type: "snooze", productId: r.product.id, days: 7 })}>
          Agora não
        </Button>
        <WrongButton r={r} perms={perms} />
      </div>
      <CountModal r={r} open={open} onClose={() => setOpen(false)} />
    </li>
  );
}

/** "Isso está errado": muda o comportamento na hora; "saldo errado" abre a contagem. */
function WrongButton({ r, perms }: { r: SmartRow; perms: Perms }) {
  const { send } = useSmart();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(false);
  const reasons = (Object.keys(FEEDBACK_INFO) as FeedbackReason[]).filter((k) => !(k === "SALDO_ERRADO" && (r.status === "CONFERIR" || !perms.write)));
  const [why, setWhy] = useState<FeedbackReason>(reasons[0]);
  return (
    <>
      <Button size="sm" variant="ghost" icon={<Flag className="size-4" />} onClick={() => (setWhy(reasons[0]), setOpen(true))}>
        Isso está errado
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="O que está errado neste aviso?"
        description="O Jett muda na hora e a equipe Jett usa a resposta para melhorar os avisos."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                send({ type: "wrong", productId: r.product.id, reason: why });
                if (why === "SALDO_ERRADO") setCount(true);
              }}
            >
              Confirmar
            </Button>
          </>
        }
      >
        <fieldset className="space-y-2 text-sm">
          <legend className="sr-only">Motivo</legend>
          {reasons.map((k) => (
            <label key={k} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-canvas">
              <input type="radio" name={`wrong-${r.product.id}`} className="mt-1" checked={why === k} onChange={() => setWhy(k)} />
              <span>
                <span className="font-medium text-ink">{FEEDBACK_INFO[k].label}</span>
                <span className="block text-[13px] text-ink-3">{FEEDBACK_INFO[k].effect}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </Modal>
      <CountModal r={r} open={count} onClose={() => setCount(false)} />
    </>
  );
}

/** "Vendi": venda fora da loja virtual (WhatsApp, Instagram, balcão) ou saída sem venda, em poucos toques. */
function QuickOutButton({ perms }: { perms: Perms }) {
  const { send, pending } = useSmart();
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState<PickedProduct | null>(null);
  const [qty, setQty] = useState("1");
  const kinds = (Object.keys(OUT_KINDS) as OutKind[]).filter((k) => (OUT_KINDS[k].sale ? perms.orders : perms.write));
  const [kind, setKind] = useState<OutKind>(kinds[0] ?? "WHATSAPP");
  const q = Math.max(0, Math.floor(Number(qty) || 0));
  if (!kinds.length) return null;
  return (
    <>
      <Button icon={<MinusCircle className="size-4" />} onClick={() => (setProduct(null), setQty("1"), setKind(kinds[0]), setOpen(true))}>
        Vendi / saiu do estoque
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="O que saiu do estoque?"
        description="Para a venda que não passou pela loja virtual, ou para o que saiu sem venda. Assim o número do estoque continua certo."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button loading={pending} disabled={!product || q <= 0} onClick={() => (send({ type: "out", productId: product!.id, qty: q, kind }), setOpen(false))}>
              Registrar
            </Button>
          </>
        }
      >
        <div className="grid gap-3 text-sm sm:grid-cols-[minmax(0,1fr)_110px]">
          <Field label="Produto" htmlFor="qo-prod">
            <ProductPicker id="qo-prod" label="Produto" value={product} onChange={setProduct} />
          </Field>
          <Field label="Quantidade" htmlFor="qo-qty">
            <Input id="qo-qty" type="number" min={1} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-[13px] font-medium text-ink">O que aconteceu</legend>
            <div className="flex flex-wrap gap-1.5">
              {kinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                  className={cx("rounded-full px-3 py-1.5 text-[13px] font-medium ring-1 transition-colors", kind === k ? "bg-brand text-white ring-brand" : "bg-surface text-ink-2 ring-line hover:bg-canvas")}
                >
                  {OUT_KINDS[k].label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </Modal>
    </>
  );
}
