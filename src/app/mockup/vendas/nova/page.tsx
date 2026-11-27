"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Plus, Save, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, Field, Input, Notice, PageHeader, Select, Table, Td, Th, Tr } from "@/components/ui";
import { CHANNELS, CHANNEL_LABEL, PAYMENT_METHODS, PAYMENT_METHOD_LABEL, ROLE_LABEL } from "@/lib/constants";
import { allocateProportional, formatBRL, parseBRL } from "@/lib/money";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/MockShell";
import { confirmOrder, createOrder, maxDiscountPct, registerReceipt, role, today } from "@/mockup/logic";
import type { MProduct } from "@/mockup/types";

type Line = { productId: string; quantity: string; price: string };

function stockLabel(p: MProduct) {
  if (!p.tracksStock) return { text: "Não se aplica", tone: "neutral" as const };
  if (p.quantity <= 0) return { text: "Sem estoque", tone: "danger" as const };
  if (p.quantity <= p.minQuantity) return { text: `Estoque baixo (${p.quantity})`, tone: "warning" as const };
  return { text: `Em estoque (${p.quantity})`, tone: "success" as const };
}

export default function NovaVendaPage() {
  const { state, run } = useMock();
  const router = useRouter();
  const sp = useSearchParams();
  const r = role(state);
  const limit = maxDiscountPct(state);
  const canEditPrice = r !== "OPERADOR";
  const [customerId, setCustomerId] = useState(sp.get("cliente") ?? "");
  const [channel, setChannel] = useState("LOJA_FISICA");
  const [warehouseId, setWarehouseId] = useState(state.warehouses[0]?.id ?? "");
  const [paymentMethod, setPaymentMethod] = useState("PIX");
  const [tracking, setTracking] = useState<"TRACKED" | "UNKNOWN">("TRACKED");
  const [discount, setDiscount] = useState("0");
  const [campaignId, setCampaignId] = useState("");
  const [receiveNow, setReceiveNow] = useState(true);
  const [lines, setLines] = useState<Line[]>([{ productId: "", quantity: "1", price: "" }]);
  const [productFilter, setProductFilter] = useState("");
  const [busy, setBusy] = useState(false);

  const products = state.products.filter((p) => p.active);
  const filtered = productFilter.trim() ? products.filter((p) => `${p.sku} ${p.name}`.toLowerCase().includes(productFilter.toLowerCase())) : products;
  const campaigns = state.campaigns.filter((c) => c.state === "ENVIADA_SIMULADA");
  const pct = Math.max(0, Number(discount.replace(",", ".")) || 0);
  const overLimit = pct > limit;

  const preview = useMemo(() => {
    const items = lines
      .map((l) => {
        const p = products.find((x) => x.id === l.productId);
        if (!p) return null;
        const qty = Math.floor(Number(l.quantity) || 0);
        const unit = canEditPrice && l.price.trim() ? parseBRL(l.price) ?? p.priceCents : p.priceCents;
        return { p, qty, unit, line: qty * unit };
      })
      .filter(Boolean) as { p: MProduct; qty: number; unit: number; line: number }[];
    const subtotal = items.reduce((a, x) => a + x.line, 0);
    const appliedPct = overLimit ? 0 : pct;
    const discountCents = Math.round((subtotal * appliedPct) / 100);
    const parts = allocateProportional(discountCents, items.map((x) => x.line));
    return { items: items.map((x, i) => ({ ...x, discount: parts[i], total: x.line - parts[i] })), subtotal, discountCents, total: subtotal - discountCents };
  }, [lines, products, canEditPrice, pct, overLimit]);

  const insufficient = preview.items.filter((x) => x.p.tracksStock && x.qty > x.p.quantity);

  const submit = (confirm: boolean) => {
    if (busy) return;
    setBusy(true);
    const res = run(
      (d) => {
        const { order, approvalId } = createOrder(d, {
          customerId: customerId || null,
          channel,
          warehouseId,
          paymentMethod,
          receiptTracking: tracking,
          items: lines
            .filter((l) => l.productId)
            .map((l) => {
              const p = d.products.find((x) => x.id === l.productId)!;
              const price = canEditPrice && l.price.trim() ? parseBRL(l.price) : null;
              return { productId: l.productId, quantity: Math.floor(Number(l.quantity)), unitPriceCents: price ?? p.priceCents };
            }),
          discountPct: pct,
          campaignId: campaignId || null,
        });
        // desconto acima do limite: fica em rascunho aguardando aprovação
        if (confirm && !approvalId) {
          confirmOrder(d, order.id);
          if (tracking === "TRACKED" && receiveNow && paymentMethod !== "PRAZO") registerReceipt(d, order.id, order.totalCents, today(d));
        }
        return { order, approvalId, confirmed: confirm && !approvalId };
      },
      (x) =>
        x.approvalId
          ? `Pedido #${x.order.number} salvo como rascunho sem desconto. Solicitação de aprovação criada.`
          : x.confirmed
            ? `Venda #${x.order.number} confirmada. Estoque baixado e CRM atualizado.`
            : `Rascunho #${x.order.number} salvo (sem movimentação de estoque).`,
    );
    setBusy(false);
    if (res) router.push(`${B}/vendas/${res.order.id}`);
  };

  const setLine = (idx: number, patch: Partial<Line>) => setLines(lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader title="Nova venda" subtitle="Rascunhos não mexem no estoque. Ao confirmar, as unidades saem dos lotes mais antigos primeiro." breadcrumb={<Link href={`${B}/vendas`} className="hover:underline">Vendas</Link>} />
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card>
            <CardHeader title="Cliente e canal" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Cliente" htmlFor="nv-cli" hint="Venda anônima é permitida (ex.: balcão).">
                <Select id="nv-cli" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  <option value="">Venda anônima</option>
                  {state.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.companyName && c.companyName !== c.name ? ` (${c.companyName})` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Canal" htmlFor="nv-canal">
                <Select id="nv-canal" value={channel} onChange={(e) => setChannel(e.target.value)}>
                  {CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {CHANNEL_LABEL[c]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Depósito de saída" htmlFor="nv-dep">
                <Select id="nv-dep" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                  {state.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Forma de pagamento" htmlFor="nv-pag">
                <Select id="nv-pag" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABEL[m]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Recebimento" htmlFor="nv-rec" hint="Venda líquida e recebimento efetivo são registros separados.">
                <Select id="nv-rec" value={tracking} onChange={(e) => setTracking(e.target.value as "TRACKED" | "UNKNOWN")}>
                  <option value="TRACKED">Recebimentos serão registrados</option>
                  <option value="UNKNOWN">Recebimento desconhecido</option>
                </Select>
              </Field>
              <Field label="Atribuição a campanha (opcional)" htmlFor="nv-camp" hint="Atribuição informada pelo vendedor, sem presumir causalidade.">
                <Select id="nv-camp" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                  <option value="">Nenhuma</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Itens"
              subtitle={canEditPrice ? "Gestores e administradores podem ajustar o preço unitário." : "Operadores usam o preço de catálogo; use desconto dentro do limite."}
              actions={
                <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setLines([...lines, { productId: "", quantity: "1", price: "" }])}>
                  Adicionar item
                </Button>
              }
            />
            <CardBody className="space-y-4">
              <Field label="Filtrar produtos" htmlFor="nv-filtro">
                <Input id="nv-filtro" placeholder="Digite SKU ou nome para filtrar a lista" value={productFilter} onChange={(e) => setProductFilter(e.target.value)} />
              </Field>
              {lines.map((l, idx) => {
                const p = products.find((x) => x.id === l.productId);
                const st = p ? stockLabel(p) : null;
                return (
                  <div key={idx} className="rounded-lg border border-line-2 p-3">
                    <div className="grid gap-3 sm:grid-cols-[1fr_90px_130px_auto] sm:items-end">
                      <Field label={`Produto ${idx + 1}`} htmlFor={`nv-p${idx}`}>
                        <Select id={`nv-p${idx}`} value={l.productId} onChange={(e) => setLine(idx, { productId: e.target.value, price: "" })}>
                          <option value="">Selecione…</option>
                          {(p && !filtered.includes(p) ? [p, ...filtered] : filtered).map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.sku} — {x.name} · {formatBRL(x.priceCents)} · {stockLabel(x).text}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Qtd." htmlFor={`nv-q${idx}`}>
                        <Input id={`nv-q${idx}`} type="number" min={1} step={1} value={l.quantity} onChange={(e) => setLine(idx, { quantity: e.target.value })} />
                      </Field>
                      <Field label="Preço unit. (R$)" htmlFor={`nv-pr${idx}`}>
                        <Input id={`nv-pr${idx}`} inputMode="decimal" disabled={!canEditPrice} placeholder={p ? (p.priceCents / 100).toFixed(2).replace(".", ",") : "—"} value={l.price} onChange={(e) => setLine(idx, { price: e.target.value })} />
                      </Field>
                      <Button variant="ghost" aria-label="Remover item" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, i) => i !== idx))} icon={<Trash2 className="size-4" />} />
                    </div>
                    {p && st && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                        <Badge tone={st.tone} withIcon={st.tone !== "success"}>
                          {st.text}
                        </Badge>
                        <span>{p.category}</span>
                        {p.tracksStock && Number(l.quantity) > p.quantity && <span className="text-bad">Quantidade acima do disponível — a confirmação será bloqueada.</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="xl:sticky xl:top-24">
            <CardHeader title="Resumo" subtitle="Prévia dos totais (centavos inteiros)" />
            <CardBody className="space-y-4">
              <Field label="Desconto (%)" htmlFor="nv-desc" hint={`Limite do seu perfil (${ROLE_LABEL[r]}): ${limit}%. Acima disso, o pedido fica em rascunho e uma aprovação é solicitada.`}>
                <Input id="nv-desc" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
              </Field>
              {overLimit && (
                <Notice tone="warning" title="Desconto acima do limite">
                  O pedido será salvo como rascunho <strong>sem desconto</strong> e uma solicitação de aprovação de {pct}% será criada. Nada é prometido ao cliente até a aprovação.
                </Notice>
              )}
              <Table>
                <thead>
                  <tr>
                    <Th>Item</Th>
                    <Th align="right">Total</Th>
                  </tr>
                </thead>
                <tbody>
                  {preview.items.map((x) => (
                    <Tr key={x.p.id + x.qty}>
                      <Td>
                        <span className="font-medium">{x.p.sku}</span>
                        <span className="block text-xs text-ink-3">
                          {x.qty} × {formatBRL(x.unit)}
                          {x.discount ? ` − ${formatBRL(x.discount)}` : ""}
                        </span>
                      </Td>
                      <Td align="right">{formatBRL(x.total)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-3">Subtotal</dt>
                  <dd className="tabular">{formatBRL(preview.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-3">Desconto</dt>
                  <dd className="tabular">− {formatBRL(preview.discountCents)}</dd>
                </div>
                <div className="flex justify-between border-t border-line-2 pt-2 text-base font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular">{formatBRL(preview.total)}</dd>
                </div>
              </dl>
              {tracking === "TRACKED" && paymentMethod !== "PRAZO" && (
                <Checkbox checked={receiveNow} onChange={setReceiveNow} label="Registrar recebimento integral agora" hint="Somente ao confirmar. Vendas a prazo registram recebimentos depois." />
              )}
              {insufficient.length > 0 && (
                <Notice tone="danger" title="Estoque insuficiente">
                  {insufficient.map((x) => `${x.p.sku}: disponível ${x.p.quantity}`).join("; ")}. A confirmação será rejeitada sem efeitos parciais.
                </Notice>
              )}
              <div className="flex flex-col gap-2">
                <Button onClick={() => submit(true)} loading={busy} disabled={!preview.items.length || busy} icon={<CheckCircle2 className="size-4" />}>
                  Confirmar venda
                </Button>
                <Button variant="secondary" onClick={() => submit(false)} disabled={!preview.items.length || busy} icon={<Save className="size-4" />}>
                  Salvar rascunho
                </Button>
              </div>
              <p className="text-xs text-ink-3">Confirmar não exige IA. Nenhum pagamento real é processado.</p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
