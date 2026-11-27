"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, PackagePlus, Pencil, Search, SlidersHorizontal } from "lucide-react";
import { Badge, Button, Card, Checkbox, EmptyState, Field, Input, Modal, Notice, Pagination, Select, Table, Td, Textarea, Th, Tr } from "@/components/ui";
import { formatBRL, parseBRL } from "@/lib/money";
import { normalize } from "@/lib/ai-intents";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { adjustStock, can, createProduct, MockError, requestApproval, transferStock, updateProduct } from "@/mockup/logic";
import { balancesByWarehouse, mockStockStatus, MOCK_STOCK_STATUS_LABEL, type MockStockStatus } from "@/mockup/extra-inventario";
import type { MProduct } from "@/mockup/types";
import { StockStatusBadge } from "./shared";

const PAGE = 15;

export function ProductsTab() {
  const { state } = useMock();
  const [q, setQ] = useQueryParam("q", "");
  const [category, setCategory] = useQueryParam("categoria", "");
  const [status, setStatus] = useQueryParam("status", "");
  const [active, setActive] = useQueryParam("ativos", "ativos");
  const [novo, setNovo] = useQueryParam("novo", "");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<MProduct | null>(null);
  const [adjust, setAdjust] = useState<MProduct | null>(null);
  const [transfer, setTransfer] = useState<MProduct | null>(null);
  const write = can(state, "inventory:write");

  const categories = useMemo(() => [...new Set(state.products.map((p) => p.category))].sort(), [state.products]);
  const rows = useMemo(() => {
    const n = normalize(q);
    return state.products
      .filter((p) => !n || normalize(`${p.sku} ${p.name} ${p.category}`).includes(n))
      .filter((p) => !category || p.category === category)
      .filter((p) => !status || mockStockStatus(p) === status)
      .filter((p) => (active === "todos" ? true : active === "inativos" ? !p.active : p.active))
      .sort((a, b) => a.sku.localeCompare(b.sku));
  }, [state.products, q, category, status, active]);
  useEffect(() => setPage(1), [q, category, status, active]);
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);
  const lowCount = state.products.filter((p) => p.active && p.tracksStock && p.quantity <= p.minQuantity).length;

  return (
    <div className="space-y-4">
      {lowCount > 0 && (
        <Notice tone="warning" title={`${lowCount} produto(s) com estoque baixo ou sem estoque`}>
          Saldo menor ou igual ao mínimo configurado (inclui sem estoque).{" "}
          <button className="font-medium underline" onClick={() => setStatus(status === "ESTOQUE_BAIXO" ? "" : "ESTOQUE_BAIXO")}>
            {status === "ESTOQUE_BAIXO" ? "Mostrar todos" : "Filtrar estoque baixo"}
          </button>
        </Notice>
      )}
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-line-2 p-4">
          <div className="min-w-[200px] flex-1">
            <Field label="Buscar" htmlFor="prod-q">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
                <Input id="prod-q" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="SKU, nome ou categoria" />
              </div>
            </Field>
          </div>
          <div className="w-40">
            <Field label="Categoria" htmlFor="prod-cat">
              <Select id="prod-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Todas</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="w-40">
            <Field label="Status de estoque" htmlFor="prod-st">
              <Select id="prod-st" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Todos</option>
                {(Object.keys(MOCK_STOCK_STATUS_LABEL) as MockStockStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {MOCK_STOCK_STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="w-32">
            <Field label="Situação" htmlFor="prod-at">
              <Select id="prod-at" value={active} onChange={(e) => setActive(e.target.value)}>
                <option value="ativos">Ativos</option>
                <option value="inativos">Inativos</option>
                <option value="todos">Todos</option>
              </Select>
            </Field>
          </div>
          {write && (
            <Button icon={<PackagePlus className="size-4" />} onClick={() => setNovo("1")}>
              Cadastrar produto
            </Button>
          )}
        </div>
        <Table>
          <thead>
            <tr>
              <Th>SKU</Th>
              <Th>Nome</Th>
              <Th>Categoria</Th>
              <Th align="right">Preço</Th>
              <Th align="right">Saldo</Th>
              <Th align="right">Mínimo</Th>
              <Th>Status</Th>
              <Th>Ativo</Th>
              <Th align="right">Ações</Th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((p) => (
              <Tr key={p.id}>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`${B}/inventario/sku/${p.id}`} className="text-brand-700 hover:underline">
                    {p.sku}
                  </Link>
                </Td>
                <Td>
                  {p.name}
                  {p.variant && <span className="block text-xs text-ink-3">Variante: {p.variant}</span>}
                </Td>
                <Td className="whitespace-nowrap">{p.category}</Td>
                <Td align="right">{formatBRL(p.priceCents)}</Td>
                <Td align="right">{p.tracksStock ? p.quantity : "—"}</Td>
                <Td align="right">{p.tracksStock ? p.minQuantity : "—"}</Td>
                <Td>
                  <StockStatusBadge status={mockStockStatus(p)} />
                </Td>
                <Td>{p.active ? <Badge tone="success">Ativo</Badge> : <Badge>Inativo</Badge>}</Td>
                <Td align="right">
                  <div className="flex justify-end gap-1">
                    {write && (
                      <Button size="sm" variant="ghost" aria-label={`Editar ${p.sku}`} icon={<Pencil className="size-4" />} onClick={() => setEdit(p)} />
                    )}
                    {p.tracksStock && (
                      <Button size="sm" variant="ghost" aria-label={`Ajustar estoque de ${p.sku}`} icon={<SlidersHorizontal className="size-4" />} onClick={() => setAdjust(p)} />
                    )}
                    {p.tracksStock && write && (
                      <Button size="sm" variant="ghost" aria-label={`Transferir ${p.sku}`} icon={<ArrowLeftRight className="size-4" />} onClick={() => setTransfer(p)} />
                    )}
                  </div>
                </Td>
              </Tr>
            ))}
            {!pageRows.length && (
              <tr>
                <Td colSpan={9}>
                  <EmptyState title="Nenhum produto encontrado" description="Ajuste os filtros ou cadastre um novo produto." />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={page} pageSize={PAGE} total={rows.length} onPage={setPage} />
      </Card>
      {!write && <p className="text-xs text-ink-3">Seu perfil pode consultar produtos e solicitar ajustes (com aprovação). Cadastro, edição e transferências exigem gestor ou administrador.</p>}
      <ProductFormModal open={novo === "1"} onClose={() => setNovo("")} />
      <ProductFormModal open={!!edit} product={edit} onClose={() => setEdit(null)} />
      <AdjustModal product={adjust} onClose={() => setAdjust(null)} />
      <TransferModal product={transfer} onClose={() => setTransfer(null)} />
    </div>
  );
}

function ProductFormModal({ open, onClose, product }: { open: boolean; onClose: () => void; product?: MProduct | null }) {
  const { state, run } = useMock();
  const empty = { sku: "", name: "", baseName: "", variant: "", category: "", description: "", price: "", tracksStock: true, min: "0", initialQty: "0", initialCost: "", warehouseId: state.warehouses[0]?.id ?? "", active: true };
  const [f, setF] = useState(empty);
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    setErr({});
    setF(
      product
        ? { ...empty, sku: product.sku, name: product.name, baseName: product.baseName ?? "", variant: product.variant ?? "", category: product.category, description: product.description, price: (product.priceCents / 100).toFixed(2).replace(".", ","), tracksStock: product.tracksStock, min: String(product.minQuantity), active: product.active }
        : empty,
    );
  }, [open, product]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const submit = () => {
    const e: Record<string, string> = {};
    const price = parseBRL(f.price);
    if (!product && !f.sku.trim()) e.sku = "Informe o SKU.";
    if (f.name.trim().length < 2) e.name = "Informe o nome.";
    if (price == null || price < 0) e.price = "Preço inválido.";
    const min = Number(f.min);
    if (f.tracksStock && (!Number.isInteger(min) || min < 0)) e.min = "Inteiro ≥ 0.";
    const qty = Number(f.initialQty);
    if (!product && f.tracksStock && (!Number.isInteger(qty) || qty < 0)) e.initialQty = "Inteiro ≥ 0.";
    const cost = f.initialCost.trim() ? parseBRL(f.initialCost) : null;
    if (f.initialCost.trim() && (cost == null || cost < 0)) e.initialCost = "Custo inválido.";
    setErr(e);
    if (Object.keys(e).length) return;
    const ok = run(
      (d) => {
        if (product) updateProduct(d, product.id, { name: f.name.trim(), baseName: f.baseName.trim() || null, variant: f.variant.trim() || null, category: f.category.trim() || "Geral", description: f.description, priceCents: price!, minQuantity: f.tracksStock ? min : 0, active: f.active });
        else
          createProduct(d, {
            sku: f.sku,
            name: f.name.trim(),
            baseName: f.baseName.trim() || null,
            variant: f.variant.trim() || null,
            category: f.category.trim() || "Geral",
            description: f.description,
            priceCents: price!,
            tracksStock: f.tracksStock,
            minQuantity: f.tracksStock ? min : 0,
            active: f.active,
            initialQuantity: f.tracksStock ? qty : 0,
            initialUnitCostCents: cost,
            warehouseId: f.warehouseId,
          });
        return true;
      },
      product ? "Produto atualizado." : "Produto cadastrado.",
    );
    if (ok) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={product ? `Editar ${product.sku}` : "Cadastrar produto ou serviço"}
      description="SKU único por organização. Variantes (ex.: tamanho 42) são SKUs próprios agrupados pelo nome-base."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit}>{product ? "Salvar" : "Cadastrar"}</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="SKU" htmlFor="pf-sku" required error={err.sku} hint={product ? "O SKU não pode ser alterado." : "Letras, números, ponto, hífen ou barra."}>
          <Input id="pf-sku" value={f.sku} disabled={!!product} onChange={(e) => set("sku", e.target.value.toUpperCase())} placeholder="RUN-PRO-43" />
        </Field>
        <Field label="Nome" htmlFor="pf-name" required error={err.name}>
          <Input id="pf-name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Tênis Run Pro – 43" />
        </Field>
        <Field label="Nome-base (agrupa variantes)" htmlFor="pf-base" hint="Ex.: Tênis Run Pro">
          <Input id="pf-base" value={f.baseName} onChange={(e) => set("baseName", e.target.value)} />
        </Field>
        <Field label="Variante" htmlFor="pf-var" hint="Ex.: 43, M, 750 ml">
          <Input id="pf-var" value={f.variant} onChange={(e) => set("variant", e.target.value)} />
        </Field>
        <Field label="Categoria" htmlFor="pf-cat">
          <Input id="pf-cat" list="pf-cats" value={f.category} onChange={(e) => set("category", e.target.value)} placeholder="Geral" />
          <datalist id="pf-cats">
            {[...new Set(state.products.map((p) => p.category))].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Preço de venda (R$)" htmlFor="pf-price" required error={err.price}>
          <Input id="pf-price" inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value)} placeholder="299,90" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Descrição" htmlFor="pf-desc">
            <Textarea id="pf-desc" className="min-h-16" value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
        </div>
        <div className="sm:col-span-2 flex flex-wrap gap-6">
          {!product && <Checkbox label="Controla estoque" hint="Desmarque para serviços (exibem “Não se aplica”)." checked={f.tracksStock} onChange={(v) => set("tracksStock", v)} />}
          <Checkbox label="Ativo" checked={f.active} onChange={(v) => set("active", v)} hint="Inativos saem das vendas, mas o histórico permanece." />
        </div>
        {f.tracksStock && (
          <Field label="Estoque mínimo" htmlFor="pf-min" error={err.min}>
            <Input id="pf-min" type="number" min={0} value={f.min} onChange={(e) => set("min", e.target.value)} />
          </Field>
        )}
        {!product && f.tracksStock && (
          <>
            <Field label="Quantidade inicial" htmlFor="pf-qty" error={err.initialQty} hint="Cria um lote de entrada com data de hoje.">
              <Input id="pf-qty" type="number" min={0} value={f.initialQty} onChange={(e) => set("initialQty", e.target.value)} />
            </Field>
            <Field label="Custo unitário inicial (opcional)" htmlFor="pf-cost" error={err.initialCost} hint="Vazio = custo desconhecido (N/D).">
              <Input id="pf-cost" inputMode="decimal" value={f.initialCost} onChange={(e) => set("initialCost", e.target.value)} />
            </Field>
            <Field label="Depósito" htmlFor="pf-wh">
              <Select id="pf-wh" value={f.warehouseId} onChange={(e) => set("warehouseId", e.target.value)}>
                {state.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

function AdjustModal({ product, onClose }: { product: MProduct | null; onClose: () => void }) {
  const { state, run } = useMock();
  const [warehouseId, setWh] = useState(state.warehouses[0]?.id ?? "");
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [cost, setCost] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setDelta("");
    setReason("");
    setCost("");
    setErr(null);
  }, [product]);
  if (!product) return null;
  const write = can(state, "inventory:write");
  const balances = balancesByWarehouse(state, product.id);
  const d = Number(delta);
  const validate = () => {
    if (!Number.isInteger(d) || d === 0) return "Informe um inteiro diferente de zero (negativo para saída).";
    if (reason.trim().length < 5) return "Informe o motivo (mín. 5 caracteres).";
    const bal = balances.find((b) => b.warehouseId === warehouseId)?.quantity ?? 0;
    if (bal + d < 0) return `O ajuste deixaria o saldo do depósito negativo (saldo ${bal}).`;
    return null;
  };
  const submit = () => {
    const e = validate();
    setErr(e);
    if (e) return;
    const c = cost.trim() ? parseBRL(cost) : null;
    const ok = run(
      (s) => {
        if (write) adjustStock(s, { productId: product.id, warehouseId, delta: d, reason: reason.trim(), unitCostCents: d > 0 ? c : null });
        else
          requestApproval(s, {
            actionType: "AJUSTE_ESTOQUE",
            summary: `Ajuste de ${d > 0 ? "+" : ""}${d} un. em ${product.sku} (${state.warehouses.find((w) => w.id === warehouseId)?.name})`,
            payload: { productId: product.id, warehouseId, delta: d, reason: reason.trim(), unitCostCents: d > 0 ? c : null },
            reason: reason.trim(),
            requestedByType: "USER",
          });
        return true;
      },
      write ? "Ajuste registrado." : "Solicitação de ajuste enviada para aprovação.",
    );
    if (ok) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Ajustar estoque — ${product.sku}`}
      description="Ajustes exigem motivo e responsável; resultado negativo é bloqueado. Ajustes não contam como venda."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit}>{write ? "Registrar ajuste" : "Solicitar aprovação"}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {!write && <Notice tone="info">Seu perfil não ajusta estoque diretamente. O pedido será enviado como solicitação de aprovação para um gestor ou administrador.</Notice>}
        <div className="flex flex-wrap gap-2 text-xs">
          {balances.map((b) => (
            <Badge key={b.warehouseId} withIcon={false}>
              {b.name}: {b.quantity} un.
            </Badge>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Depósito" htmlFor="aj-wh">
            <Select id="aj-wh" value={warehouseId} onChange={(e) => setWh(e.target.value)}>
              {state.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantidade (+ entrada / − saída)" htmlFor="aj-delta" required>
            <Input id="aj-delta" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="-2" />
          </Field>
        </div>
        <Field label="Motivo" htmlFor="aj-reason" required>
          <Input id="aj-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: avaria identificada no inventário" />
        </Field>
        {d > 0 && (
          <Field label="Custo unitário da entrada (opcional)" htmlFor="aj-cost" hint="Vazio = custo desconhecido (N/D).">
            <Input id="aj-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
          </Field>
        )}
        <p className="text-xs text-ink-3">Responsável: {state.users.find((u) => u.id === state.currentUserId)?.name}. Saídas consomem lotes em FIFO (hipótese operacional do MVP).</p>
        {err && <Notice tone="danger">{err}</Notice>}
      </div>
    </Modal>
  );
}

function TransferModal({ product, onClose }: { product: MProduct | null; onClose: () => void }) {
  const { state, run } = useMock();
  const [from, setFrom] = useState(state.warehouses[0]?.id ?? "");
  const [to, setTo] = useState(state.warehouses[1]?.id ?? "");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  useEffect(() => {
    setQty("");
    setReason("");
  }, [product]);
  if (!product) return null;
  const balances = balancesByWarehouse(state, product.id);
  const submit = () => {
    const ok = run(
      (s) => {
        const n = Number(qty);
        if (!Number.isInteger(n) || n <= 0) throw new MockError("Quantidade deve ser um inteiro positivo.");
        if (reason.trim().length < 3) throw new MockError("Informe o motivo.");
        transferStock(s, { productId: product.id, from, to, quantity: n, reason: reason.trim() });
        return true;
      },
      "Transferência registrada.",
    );
    if (ok) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Transferir ${product.sku} entre depósitos`}
      description="Preserva data de recebimento, custo e vínculo de compra dos lotes de origem. Não conta como venda."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit}>Transferir</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 text-xs">
          {balances.map((b) => (
            <Badge key={b.warehouseId} withIcon={false}>
              {b.name}: {b.quantity} un.
            </Badge>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Origem" htmlFor="tr-from">
            <Select id="tr-from" value={from} onChange={(e) => setFrom(e.target.value)}>
              {state.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Destino" htmlFor="tr-to">
            <Select id="tr-to" value={to} onChange={(e) => setTo(e.target.value)}>
              {state.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantidade" htmlFor="tr-qty" required>
            <Input id="tr-qty" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
        </div>
        <Field label="Motivo" htmlFor="tr-reason" required>
          <Input id="tr-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: reforço da vitrine da loja" />
        </Field>
      </div>
    </Modal>
  );
}
