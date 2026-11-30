"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellOff, CalendarDays, ClipboardCheck, Clock, FileDown, Flag, Gift, Megaphone, MinusCircle, PackageCheck, SearchCheck, ShoppingBag, Store, Tag, Truck, Users } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, Modal, Notice, Select, StatStrip, cx, useToast } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { addDays } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { can, today } from "@/mockup/logic";
import { readAutomations } from "@/mockup/extra-automacoes";
import { downloadCsv, toCsv } from "@/mockup/extra-inventario";
import {
  COUNT_REASONS,
  FEEDBACK_INFO,
  OUT_KINDS,
  STATUS_INFO,
  STUCK_ACTION_INFO,
  countProduct,
  inventorySnapshot,
  learningUntil,
  markWrong,
  quickOut,
  setLearningStart,
  type FeedbackReason,
  type OutKind,
  clearRestock,
  endPromo,
  kitPartner,
  offerToBuyers,
  markOrdered,
  promoPrice,
  proposePromo,
  readSmart,
  setMuted,
  setSmartSettings,
  similarBuyers,
  smartAlerts,
  snooze,
  suggestedMarkdownPct,
  upcomingDates,
  type SmartRow,
  type StuckAction,
} from "@/mockup/extra-estoque-inteligente";

const br = (k: string) => k.split("-").reverse().join("/");
const un = (n: number) => `${n} un.`;
const perDayText = (n: number) => (n >= 1 ? `${n.toFixed(1).replace(".", ",")} por dia` : n > 0 ? `${Math.round(n * 7 * 10) / 10} por semana`.replace(".", ",") : "sem venda recente");

export function SmartTab() {
  const { state } = useMock();
  const a = smartAlerts(state);
  const [focus] = useQueryParam("p", "");
  const [ver] = useQueryParam("ver", "");
  const auto = readAutomations(state).config;
  const costs = can(state, "inventory:costs");

  const learning = learningUntil(state);
  useEffect(() => {
    const id = focus ? `smart-${focus}` : ver === "empacados" ? "smart-empacados" : ver === "conferir" ? "smart-conferir" : "";
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focus, ver]);

  const restock = [...a.out, ...a.now, ...a.week];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <QuickOutButton />
        {costs && <InventoryExport />}
        <p className="ml-auto text-[13px] text-ink-3">Vendeu pelo WhatsApp, Instagram ou no balcão sem passar pela loja virtual? Registre aqui para o estoque não se perder.</p>
      </div>

      {learning && (
        <Notice tone="info" title={`Modo aprendizado até ${br(learning)}`}>
          Nos primeiros 14 dias, o Jett aprende o ritmo da loja e não manda aviso na hora. Tudo aparece aqui e no resumo do dia.
        </Notice>
      )}

      <StatStrip
        cols="xl:grid-cols-5"
        className="md:grid-cols-5"
        items={[
          { label: "Para conferir", value: a.check.length, hint: "o número pode não bater com a prateleira", tone: a.check.length ? "warning" : "neutral" },
          { label: "Acabaram", value: a.out.length, hint: a.lostPerDayCents ? `cerca de ${formatBRL(a.lostPerDayCents)} por dia sem vender` : "nenhum produto que vende está zerado", tone: a.out.length ? "danger" : "neutral" },
          { label: "Comprar agora", value: a.now.length, hint: "acabam antes de a reposição chegar", tone: a.now.length ? "danger" : "neutral" },
          { label: "Comprar esta semana", value: a.week.length, hint: "ainda dá tempo, mas não espere", tone: a.week.length ? "warning" : "neutral" },
          { label: "Empacados", value: a.stuck.length, hint: costs && a.stuckCents ? `${formatBRL(a.stuckCents)} parados a custo` : "sem vender no tempo combinado", tone: a.stuck.length ? "warning" : "neutral" },
        ]}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {a.check.length > 0 && (
            <Card id="smart-conferir">
              <CardHeader
                icon={<SearchCheck className="size-5 text-ink-3" />}
                title="Saldo para conferir"
                subtitle="O Jett desconfia destes números. Antes de comprar ou fazer promoção, dê uma olhada na prateleira: leva um minuto."
              />
              <ul className="divide-y divide-line-2 border-t border-line-2">
                {a.check.map((r) => (
                  <CheckRow key={r.product.id} r={r} focused={focus === r.product.id} />
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader
              icon={<ShoppingBag className="size-5 text-ink-3" />}
              title="Repor antes de acabar"
              subtitle="O Jett olha quanto cada produto vende por dia e quanto tempo suas compras levam para chegar. Avisa a tempo de comprar, não quando já acabou. A compra é sempre sua."
              actions={<AutoState on={auto.ESTOQUE_ACABANDO?.mode !== "DESLIGADA"} href={`${B}/agentes?tab=automacoes&a=ESTOQUE_ACABANDO`} />}
            />
            {restock.length ? (
              <ul className="divide-y divide-line-2 border-t border-line-2">
                {restock.map((r) => (
                  <RestockRow key={r.product.id} r={r} focused={focus === r.product.id} />
                ))}
              </ul>
            ) : (
              <CardBody>
                <EmptyState icon={<PackageCheck className="size-5" />} title="Nada para repor agora" description="Quando um produto chegar perto do ponto de compra, ele aparece aqui e a equipe recebe o aviso." />
              </CardBody>
            )}
            {a.coming.length > 0 && (
              <div className="border-t border-line-2 bg-canvas/60 px-5 py-3">
                <p className="mb-2 text-[13px] font-semibold text-ink-2">Reposição a caminho</p>
                <ul className="space-y-1.5">
                  {a.coming.map((r) => (
                    <ComingRow key={r.product.id} r={r} />
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card id="smart-empacados">
            <CardHeader
              icon={<Tag className="size-5 text-ink-3" />}
              title="Produtos empacados"
              subtitle={`Sem vender há ${state.settings.inventory.noSaleDays} dias ou mais, ou três vezes mais tempo que o normal do produto. Cada um vem com sugestões; nada muda sem aprovação.`}
              actions={<AutoState on={auto.ESTOQUE_PARADO?.mode !== "DESLIGADA"} href={`${B}/agentes?tab=automacoes&a=ESTOQUE_PARADO`} />}
            />
            {a.stuck.length ? (
              <ul className="divide-y divide-line-2 border-t border-line-2">
                {a.stuck.map((r) => (
                  <StuckRow key={r.product.id} r={r} focused={focus === r.product.id} />
                ))}
              </ul>
            ) : (
              <CardBody>
                <EmptyState icon={<PackageCheck className="size-5" />} title="Nenhum produto empacado" description="Tudo o que está no estoque vendeu dentro do tempo combinado." />
              </CardBody>
            )}
            {a.excess.length > 0 && (
              <div className="border-t border-line-2 px-5 py-3 text-[13px] text-ink-3">
                <span className="font-medium text-ink-2">Estoque demais, mas ainda vendendo:</span>{" "}
                {a.excess.map((r, i) => (
                  <span key={r.product.id}>
                    {i > 0 && ", "}
                    <Link href={`${B}/inventario/sku/${r.product.id}`} className="text-brand hover:underline">
                      {r.product.name}
                    </Link>{" "}
                    (dura {Math.round(r.daysLeft ?? 0)} dias)
                  </span>
                ))}
                . Vale não comprar mais até baixar.
              </div>
            )}
          </Card>

          <Quiet />
        </div>

        <div className="space-y-5">
          <HowItWorks />
          <Calendar />
        </div>
      </div>
    </div>
  );
}

function AutoState({ on, href }: { on: boolean; href: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-3 hover:text-ink">
      <span className={cx("size-2 rounded-full", on ? "bg-ok" : "bg-line")} aria-hidden />
      {on ? "Aviso ligado" : "Aviso desligado"}
    </Link>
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

function AbcChip({ r }: { r: SmartRow }) {
  if (r.abc === "-") return null;
  const tip = r.abc === "A" ? "Curva A: está entre os que mais trazem receita. Ganha folga maior." : r.abc === "B" ? "Curva B: receita média." : "Curva C: pouca receita.";
  return (
    <span title={tip} className={cx("rounded px-1.5 py-0.5 text-[11px] font-semibold", r.abc === "A" ? "bg-brand-50 text-brand-700" : "bg-line-2 text-ink-3")}>
      Curva {r.abc}
    </span>
  );
}

function Name({ r }: { r: SmartRow }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`${B}/inventario/sku/${r.product.id}`} className="font-semibold text-ink hover:underline">
        {r.product.name}
      </Link>
      <span className="text-[12px] text-ink-3">{r.product.sku}</span>
      <StatusBadge r={r} />
      <AbcChip r={r} />
      <ConfidenceChip r={r} />
      {r.learning && r.status !== "EMPACADO" && r.status !== "CONFERIR" && (
        <span title="Com poucas vendas a conta ainda é fraca: o Jett mostra o padrão real e uma faixa maior." className="rounded px-1.5 py-0.5 text-[11px] font-medium text-ink-3 ring-1 ring-line">
          aprendendo: {r.salesInWindow} venda{r.salesInWindow === 1 ? "" : "s"} em 30 dias
        </span>
      )}
    </div>
  );
}

function RestockRow({ r, focused }: { r: SmartRow; focused: boolean }) {
  const { state, run } = useMock();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(String(r.suggestQty));
  const [eta, setEta] = useState(String(r.leadDays));
  const edit = can(state, "inventory:write");
  const costs = can(state, "inventory:costs");
  const q = Math.max(0, Math.floor(Number(qty) || 0));
  const e = Math.max(0, Math.floor(Number(eta) || 0));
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
            <dd className={cx("inline font-medium", r.orderBy <= today(state) ? "text-bad" : "text-ink-2")}>{r.orderBy <= today(state) ? "hoje" : br(r.orderBy)}</dd>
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
          {costs && r.unitCostCents != null && r.suggestQty > 0 ? ` · cerca de ${formatBRL(r.unitCostCents * r.suggestQty)}` : ""}
        </span>
        {edit && (
          <Button size="sm" variant="secondary" icon={<PackageCheck className="size-4" />} onClick={() => (setQty(String(r.suggestQty || 1)), setEta(String(r.leadDays)), setOpen(true))}>
            Já comprei
          </Button>
        )}
        <Button size="sm" variant="ghost" icon={<Clock className="size-4" />} onClick={() => run((d) => snooze(d, r.product.id, 7), "Aviso adiado por 7 dias.")}>
          Adiar 7 dias
        </Button>
        <WrongButton r={r} />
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
            <Button disabled={q <= 0} onClick={() => (run((d) => markOrdered(d, r.product.id, q, e), (m) => m), setOpen(false))}>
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
            <p className="rounded-lg bg-canvas px-3 py-2 text-[13px] text-ink-2">Da última vez este produto faltou por {r.outDays} dia{r.outDays === 1 ? "" : "s"}. Comprar menos que a sugestão pode fazer faltar de novo. A decisão é sua.</p>
          )}
          {q > 0 && r.suggestQty > 0 && q > r.suggestQty * 1.5 && (
            <Field label="Por que mais que a sugestão? (opcional)" htmlFor={`why-${r.product.id}`} hint="Ajuda o Jett a entender sua loja. Ninguém de fora vê.">
              <Select id={`why-${r.product.id}`} defaultValue="">
                <option value="">Prefiro não dizer</option>
                <option>Promoção que vou fazer</option>
                <option>Encomenda de cliente</option>
                <option>Data comemorativa</option>
                <option>Preço bom na compra</option>
              </Select>
            </Field>
          )}
          <p className="text-[13px] text-ink-3">O produto fica como “a caminho” até {br(addDays(today(state), e))}. Se não chegar em até 3 dias depois disso, o aviso volta.</p>
        </div>
      </Modal>
    </li>
  );
}

function ComingRow({ r }: { r: SmartRow }) {
  const { run } = useMock();
  return (
    <li className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
      <Truck className="size-4 text-ink-3" aria-hidden />
      <span className="font-medium text-ink">{r.product.name}</span>
      <span className="text-ink-3">
        {un(r.ordered!.qty)} compradas (anotado por {r.ordered!.by.split(" ")[0]}), chegada prevista {br(r.ordered!.eta)}
      </span>
      <button type="button" className="ml-auto text-[13px] font-medium text-brand hover:underline" onClick={() => run((d) => clearRestock(d, r.product.id), "Pronto: o aviso volta a valer para este produto.")}>
        Não vai chegar
      </button>
    </li>
  );
}

const ACTION_ICON: Record<StuckAction, typeof Tag> = { PROMOCAO: Tag, KIT: Gift, CLIENTES: Users, VITRINE: Store };

function StuckRow({ r, focused }: { r: SmartRow; focused: boolean }) {
  const { state, run } = useMock();
  const [promo, setPromo] = useState(false);
  const [tip, setTip] = useState<StuckAction | null>(null);
  const [pct, setPct] = useState(String(suggestedMarkdownPct(r)));
  const [days, setDays] = useState("15");
  const edit = can(state, "inventory:write");
  const costs = can(state, "inventory:costs");
  const buyers = similarBuyers(state, r).length;
  const partner = kitPartner(state, r);
  const p = Number(pct) || 0;
  const newPrice = promoPrice(r.product.priceCents, p);

  const act = (k: StuckAction) => {
    if (k === "PROMOCAO") return setPromo(true);
    if (k === "CLIENTES") return run((d) => offerToBuyers(d, r.product.id), (m) => m);
    setTip(tip === k ? null : k);
  };

  return (
    <li id={`smart-${r.product.id}`} className={cx("px-5 py-4", focused && "bg-brand-50/50")}>
      <Name r={r} />
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{costs ? r.why : r.why.replace(/, R\$ [\d.,]+ parados a custo/, "")}</p>
      {r.promo ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50/60 px-3 py-2 text-[13px] text-ink-2">
          <Megaphone className="size-4 text-brand" aria-hidden />
          Em promoção: de {formatBRL(r.promo.fromCents)} por <strong className="text-ink">{formatBRL(r.promo.toCents)}</strong> até {br(r.promo.endsOn)}. Depois, o preço volta sozinho.
          {edit && (
            <button type="button" className="ml-auto font-medium text-brand hover:underline" onClick={() => run((d) => endPromo(d, r.product.id), "Promoção encerrada: preço original de volta.")}>
              Encerrar agora
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {r.actions
            .filter((k) => k !== "CLIENTES" || buyers > 0)
            .map((k) => {
              const Icon = ACTION_ICON[k];
              const label = k === "PROMOCAO" ? `${STUCK_ACTION_INFO[k].label} (${suggestedMarkdownPct(r)}%)` : k === "CLIENTES" ? `Oferecer a ${buyers} cliente${buyers === 1 ? "" : "s"}` : STUCK_ACTION_INFO[k].label;
              return (
                <Button key={k} size="sm" variant={k === r.actions[0] ? "primary" : "secondary"} icon={<Icon className="size-4" />} disabled={!edit && k !== "KIT" && k !== "VITRINE"} title={STUCK_ACTION_INFO[k].hint} onClick={() => act(k)}>
                  {label}
                </Button>
              );
            })}
          <Button size="sm" variant="ghost" icon={<Clock className="size-4" />} onClick={() => run((d) => snooze(d, r.product.id, 30), "Aviso adiado por 30 dias.")}>
            Adiar 30 dias
          </Button>
          <WrongButton r={r} />
        </div>
      )}
      {tip === "KIT" && (
        <Notice className="mt-3" tone="info" title="Ideia de kit">
          {partner ? (
            <>
              Junte o {r.product.name} com o <strong>{partner.product.name}</strong>, que vende {perDayText(partner.perDay)}. Um kit com preço um pouco menor que os dois separados ajuda o parado a sair sem mexer no preço dele sozinho.
            </>
          ) : (
            "Nenhum produto vendendo bem para combinar agora."
          )}
        </Notice>
      )}
      {tip === "VITRINE" && (
        <Notice className="mt-3" tone="info" title="Mudar o destaque">
          Coloque na vitrine ou perto do caixa, e no topo da loja virtual com uma foto nova. É a ação mais barata: vale tentar antes de dar desconto.
        </Notice>
      )}
      <Modal
        open={promo}
        onClose={() => setPromo(false)}
        title={`Promoção de ${r.product.name}`}
        description="Vai para Aprovações. Depois de aprovada, o preço muda no Jett e na loja virtual, e volta sozinho na data de fim."
        footer={
          <>
            <Button variant="secondary" onClick={() => setPromo(false)}>
              Cancelar
            </Button>
            <Button onClick={() => (run((d) => proposePromo(d, r.product.id, p, Number(days)), (m) => m), setPromo(false))}>Pedir aprovação</Button>
          </>
        }
      >
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <Field label="Desconto" htmlFor={`pct-${r.product.id}`} hint="Sugerido pelo tempo parado. Começar pequeno e aumentar depois costuma custar menos.">
            <Select id={`pct-${r.product.id}`} value={pct} onChange={(e) => setPct(e.target.value)}>
              {[10, 15, 20, 25, 30, 40].map((v) => (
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
          <p className="sm:col-span-2 text-ink-2">
            De {formatBRL(r.product.priceCents)} por <strong className="text-ink">{formatBRL(newPrice)}</strong>.
            {costs && r.unitCostCents != null && (newPrice < r.unitCostCents ? <span className="text-bad"> Fica abaixo do custo ({formatBRL(r.unitCostCents)}).</span> : <span className="text-ink-3"> Ainda acima do custo ({formatBRL(r.unitCostCents)}).</span>)}
          </p>
        </div>
      </Modal>
    </li>
  );
}

function Quiet() {
  const { state, run } = useMock();
  const quiet = smartAlerts(state).quiet;
  const edit = can(state, "settings:write");
  if (!quiet.length) return null;
  return (
    <Card>
      <CardHeader icon={<BellOff className="size-5 text-ink-3" />} title="Adiados e silenciados" subtitle="Estes produtos não geram aviso até a data marcada." />
      <ul className="divide-y divide-line-2 border-t border-line-2">
        {quiet.map((r) => (
          <li key={r.product.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5 text-[13px]">
            <span className="font-medium text-ink">{r.product.name}</span>
            <span className="text-ink-3">{r.muted ? "não avisar mais" : `adiado até ${br(r.snoozedUntil!)}`}</span>
            <span className="ml-auto flex gap-3">
              {!r.muted && edit && (
                <button type="button" className="font-medium text-ink-3 hover:text-ink" onClick={() => run((d) => setMuted(d, r.product.id, true), "Este produto não gera mais avisos.")}>
                  Não avisar mais
                </button>
              )}
              <button type="button" className="font-medium text-brand hover:underline" onClick={() => run((d) => setMuted(d, r.product.id, false), "O aviso voltou para este produto.")}>
                Voltar a avisar
              </button>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function HowItWorks() {
  const { state, run } = useMock();
  const cfg = readSmart(state).settings;
  const edit = can(state, "settings:write");
  const set = (k: keyof typeof cfg, v: number) => run((d) => setSmartSettings(d, { [k]: v }), "Ajuste salvo. Os avisos já usam o novo valor.");
  return (
    <Card>
      <CardHeader title="Como o Jett calcula" />
      <CardBody className="space-y-3 text-[13px] leading-relaxed text-ink-2">
        <p>
          <strong className="text-ink">Venda por dia:</strong> média dos últimos {state.settings.inventory.salesWindowDays} dias, sem contar os dias em que o produto estava zerado.
        </p>
        <p>
          <strong className="text-ink">Tempo de chegada:</strong> quanto as suas últimas compras deste produto levaram entre o pedido e a entrada no estoque.
        </p>
        <p>
          <strong className="text-ink">Hora de comprar:</strong> quando o que resta não cobre o tempo de chegada mais a folga. Os produtos curva A, que mais trazem receita, ganham folga maior.
        </p>
        <p>
          <strong className="text-ink">Pouca venda:</strong> produto com menos de 3 vendas no mês usa o estoque mínimo cadastrado. Com menos de 8, aparece “aprendendo” e uma faixa de dias maior.
        </p>
        <p>
          <strong className="text-ink">Confiança no saldo:</strong> produto que vendia com ritmo e parou de repente, ainda com saldo, vai para “Saldo para conferir” antes de virar empacado. Conferido nos últimos 30 dias, a confiança é alta.
        </p>
        <p>
          <strong className="text-ink">Avisos:</strong> na hora, só o urgente, e uma vez por produto. O resto vai no resumo do dia. Nos primeiros 14 dias da loja, só o resumo.
        </p>
        <div className="grid gap-3 border-t border-line-2 pt-3">
          <Field label="Folga de segurança" htmlFor="sm-safety">
            <Select id="sm-safety" value={String(cfg.safetyDays)} disabled={!edit} onChange={(e) => set("safetyDays", Number(e.target.value))}>
              {[3, 7, 14].map((v) => (
                <option key={v} value={v}>
                  {v} dias
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cada compra cobre" htmlFor="sm-buy">
            <Select id="sm-buy" value={String(cfg.buyForDays)} disabled={!edit} onChange={(e) => set("buyForDays", Number(e.target.value))}>
              {[15, 30, 45, 60].map((v) => (
                <option key={v} value={v}>
                  {v} dias de venda
                </option>
              ))}
            </Select>
          </Field>
          {edit && (
            <button type="button" className="justify-self-start text-[13px] font-medium text-brand hover:underline" onClick={() => run((d) => setLearningStart(d, learningUntil(d) ? null : today(d)), learningUntil(state) ? "Modo aprendizado encerrado." : "Modo aprendizado ligado por 14 dias.")}>
              {learningUntil(state) ? "Encerrar o modo aprendizado (demonstração)" : "Simular loja nova: modo aprendizado de 14 dias"}
            </button>
          )}
          <Field label="Tempo de chegada sem histórico" htmlFor="sm-lead">
            <Select id="sm-lead" value={String(cfg.defaultLeadDays)} disabled={!edit} onChange={(e) => set("defaultLeadDays", Number(e.target.value))}>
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

function Calendar() {
  const { state } = useMock();
  const dates = upcomingDates(state);
  const a = smartAlerts(state);
  const lead = Math.max(7, ...[...a.now, ...a.week, ...a.out].map((r) => r.leadDays + r.safetyDays));
  return (
    <Card>
      <CardHeader icon={<CalendarDays className="size-5 text-ink-3" />} title="Datas do varejo chegando" />
      <CardBody className="space-y-3 text-[13px] leading-relaxed text-ink-2">
        {dates.length ? (
          dates.map((d) => {
            const buyBy = addDays(d.on, -lead - 7);
            const late = d.inDays < lead + 7;
            return (
              <div key={d.name + d.on} className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-canvas text-center text-[11px] font-semibold leading-tight text-ink-2">
                  {br(d.on).slice(0, 5)}
                </span>
                <div>
                  <p className="font-semibold text-ink">
                    {d.name} em {d.inDays} dias
                  </p>
                  <p>{late ? "Já está em cima: confira hoje o estoque dos produtos curva A." : `Para a compra chegar a tempo, decida até ${br(buyBy)}.`}</p>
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

const CONF_INFO = { ALTA: { label: "Saldo confiável", cls: "text-ok" }, MEDIA: { label: "Saldo não conferido", cls: "text-ink-3" }, BAIXA: { label: "Saldo duvidoso", cls: "text-warn" } } as const;

function ConfidenceChip({ r }: { r: SmartRow }) {
  if (r.confidence === "MEDIA" && r.status !== "CONFERIR") return null; // não poluir: só mostra quando diz algo
  const i = CONF_INFO[r.confidence];
  return (
    <span title={r.confidenceWhy} className={cx("inline-flex items-center gap-1 text-[11px] font-medium", i.cls)}>
      <ClipboardCheck className="size-3.5" aria-hidden />
      {i.label}
    </span>
  );
}

/** Contagem às cegas: a pessoa conta sem ver o número do sistema (assim não "acerta" pelo número). */
function CountModal({ r, open, onClose }: { r: SmartRow; open: boolean; onClose: () => void }) {
  const { run } = useMock();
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
          <Button disabled={v == null} onClick={() => (run((d) => countProduct(d, r.product.id, v!, reason), (m) => m), onClose(), setN(""))}>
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

function CheckRow({ r, focused }: { r: SmartRow; focused: boolean }) {
  const { state, run } = useMock();
  const [open, setOpen] = useState(false);
  const edit = can(state, "inventory:write");
  return (
    <li id={`smart-${r.product.id}`} className={cx("px-5 py-4", focused && "bg-brand-50/50")}>
      <Name r={r} />
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{r.confidenceWhy}</p>
      <p className="mt-1 text-[12px] text-ink-3">{r.pattern}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {edit && (
          <Button size="sm" icon={<ClipboardCheck className="size-4" />} onClick={() => setOpen(true)}>
            Contar agora
          </Button>
        )}
        <Button size="sm" variant="ghost" icon={<Clock className="size-4" />} onClick={() => run((d) => snooze(d, r.product.id, 7), "Conferência adiada por 7 dias.")}>
          Agora não
        </Button>
        <WrongButton r={r} />
      </div>
      <CountModal r={r} open={open} onClose={() => setOpen(false)} />
    </li>
  );
}

/** "Isso está errado": muda o comportamento na hora; "saldo errado" abre a contagem. */
function WrongButton({ r }: { r: SmartRow }) {
  const { run } = useMock();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(false);
  const [why, setWhy] = useState<FeedbackReason>("SALDO_ERRADO");
  const reasons = (Object.keys(FEEDBACK_INFO) as FeedbackReason[]).filter((k) => !(r.status === "CONFERIR" && k === "SALDO_ERRADO"));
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
                if (why === "SALDO_ERRADO") {
                  run((d) => markWrong(d, r.product.id, why), () => null);
                  setCount(true);
                } else run((d) => markWrong(d, r.product.id, why), (m) => m);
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

/** "Vendi 1": venda fora da loja virtual (WhatsApp, Instagram, balcão) ou saída sem venda, em poucos toques. */
function QuickOutButton() {
  const { state, run } = useMock();
  const [open, setOpen] = useState(false);
  const products = state.products.filter((p) => p.active && p.tracksStock && p.quantity > 0).sort((a, b) => a.name.localeCompare(b.name));
  const [pid, setPid] = useState("");
  const [qty, setQty] = useState("1");
  const [kind, setKind] = useState<OutKind>("WHATSAPP");
  const canAdjust = can(state, "inventory:write");
  const kinds = (Object.keys(OUT_KINDS) as OutKind[]).filter((k) => OUT_KINDS[k].sale || canAdjust);
  const q = Math.max(0, Math.floor(Number(qty) || 0));
  return (
    <>
      <Button icon={<MinusCircle className="size-4" />} onClick={() => (setPid(products[0]?.id ?? ""), setQty("1"), setKind("WHATSAPP"), setOpen(true))}>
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
            <Button disabled={!pid || q <= 0} onClick={() => (run((d) => quickOut(d, pid, q, kind), (m) => m), setOpen(false))}>
              Registrar
            </Button>
          </>
        }
      >
        <div className="grid gap-3 text-sm sm:grid-cols-[minmax(0,1fr)_110px]">
          <Field label="Produto" htmlFor="qo-prod">
            <Select id="qo-prod" value={pid} onChange={(e) => setPid(e.target.value)}>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.quantity} un.)
                </option>
              ))}
            </Select>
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

/** Inventário para o contador: quantidade e custo por produto (posição de hoje; em 31/12, o fechamento do ano). */
function InventoryExport() {
  const { state } = useMock();
  const toast = useToast();
  const ref = today(state);
  const yearEnd = `${ref.slice(0, 4)}-12-31`;
  const go = () => {
    const rows = inventorySnapshot(state);
    const total = rows.reduce((t, r) => t + r.totalCents, 0);
    const csv = toCsv(
      ["SKU", "Produto", "Variação", "Quantidade", "Custo unitário (R$)", "Valor total a custo (R$)", "Unidades sem custo"],
      [...rows.map((r) => [r.sku, r.name, r.variant, r.quantity, r.unitCostCents != null ? (r.unitCostCents / 100).toFixed(2).replace(".", ",") : "sem custo", (r.totalCents / 100).toFixed(2).replace(".", ","), r.unknownCostUnits || ""]), ["", "TOTAL", "", rows.reduce((t, r) => t + r.quantity, 0), "", (total / 100).toFixed(2).replace(".", ","), ""]],
    );
    const ok = downloadCsv(`inventario-${ref}.csv`, csv);
    toast(ok ? `Inventário de ${br(ref)} baixado: ${rows.length} produtos, ${formatBRL(total)} a custo.` : "Não foi possível baixar o arquivo.", ok ? "success" : "danger");
  };
  return (
    <Button variant="secondary" icon={<FileDown className="size-4" />} onClick={go} title={`Quantidade e custo de cada produto. Em ${br(yearEnd)}, é o inventário de fim de ano que o contador pede.`}>
      Inventário para o contador
    </Button>
  );
}
