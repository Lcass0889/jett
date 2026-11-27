"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftRight, PackagePlus, Pencil, Search, SlidersHorizontal } from "lucide-react";
import { Badge, Button, Card, Checkbox, EmptyState, Field, Input, Modal, Notice, Pagination, Select, Spinner, Table, Td, Textarea, Th, Tr } from "@/components/ui";
import { formatBRL, parseBRL } from "@/lib/money";
import { api, useAction } from "@/lib/api";
import { STOCK_STATUS_OPTIONS, StockStatusBadge, useDebouncedParam, useUrl, type Any } from "./shared";

type Wh = { id: string; name: string; active?: boolean };

export function ProductsTab({ data, lowStock, warehouses, canWrite }: { data: Any; lowStock: number; warehouses: Wh[]; canWrite: boolean }) {
  const { get, set } = useUrl();
  const [q, setQ] = useDebouncedParam("q");
  const [edit, setEdit] = useState<Any | null>(null);
  const [adjust, setAdjust] = useState<Any | null>(null);
  const [transfer, setTransfer] = useState<Any | null>(null);
  const status = get("status");

  return (
    <div className="space-y-4">
      {lowStock > 0 && (
        <Notice tone="warning" title={`${lowStock} produto(s) com estoque baixo ou sem estoque`}>
          Saldo menor ou igual ao mínimo configurado (inclui sem estoque).{" "}
          <button className="font-medium underline" onClick={() => set({ status: status === "ESTOQUE_BAIXO" ? null : "ESTOQUE_BAIXO" })}>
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
              <Select id="prod-cat" value={get("categoria")} onChange={(e) => set({ categoria: e.target.value })}>
                <option value="">Todas</option>
                {(data.categories as string[]).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="w-40">
            <Field label="Status de estoque" htmlFor="prod-st">
              <Select id="prod-st" value={status} onChange={(e) => set({ status: e.target.value })}>
                <option value="">Todos</option>
                {STOCK_STATUS_OPTIONS.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="w-32">
            <Field label="Situação" htmlFor="prod-at">
              <Select id="prod-at" value={get("ativos", "ativos")} onChange={(e) => set({ ativos: e.target.value === "ativos" ? null : e.target.value })}>
                <option value="ativos">Ativos</option>
                <option value="inativos">Inativos</option>
                <option value="todos">Todos</option>
              </Select>
            </Field>
          </div>
          {canWrite && (
            <Button icon={<PackagePlus className="size-4" />} onClick={() => set({ novo: "1" }, { keepPage: true })}>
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
            {(data.items as Any[]).map((p) => (
              <Tr key={p.id}>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`/inventario/sku/${p.id}`} className="text-brand-700 hover:underline">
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
                  <StockStatusBadge status={p.stockStatus} />
                </Td>
                <Td>{p.active ? <Badge tone="success">Ativo</Badge> : <Badge>Inativo</Badge>}</Td>
                <Td align="right">
                  <div className="flex justify-end gap-1">
                    {canWrite && <Button size="sm" variant="ghost" aria-label={`Editar ${p.sku}`} icon={<Pencil className="size-4" />} onClick={() => setEdit(p)} />}
                    {p.tracksStock && <Button size="sm" variant="ghost" aria-label={`Ajustar estoque de ${p.sku}`} icon={<SlidersHorizontal className="size-4" />} onClick={() => setAdjust(p)} />}
                    {p.tracksStock && canWrite && <Button size="sm" variant="ghost" aria-label={`Transferir ${p.sku}`} icon={<ArrowLeftRight className="size-4" />} onClick={() => setTransfer(p)} />}
                  </div>
                </Td>
              </Tr>
            ))}
            {!data.items.length && (
              <tr>
                <Td colSpan={9}>
                  <EmptyState title="Nenhum produto encontrado" description="Ajuste os filtros ou cadastre um novo produto." />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ pagina: String(p) })} />
      </Card>
      {!canWrite && <p className="text-xs text-ink-3">Seu perfil pode consultar produtos e solicitar ajustes (com aprovação). Cadastro, edição e transferências exigem gestor ou administrador.</p>}
      <ProductFormModal open={get("novo") === "1"} onClose={() => set({ novo: null }, { keepPage: true })} warehouses={warehouses} categories={data.categories} />
      <ProductFormModal open={!!edit} product={edit} onClose={() => setEdit(null)} warehouses={warehouses} categories={data.categories} />
      <AdjustModal product={adjust} onClose={() => setAdjust(null)} canWrite={canWrite} />
      <TransferModal product={transfer} onClose={() => setTransfer(null)} />
    </div>
  );
}

function ProductFormModal({ open, onClose, product, warehouses, categories }: { open: boolean; onClose: () => void; product?: Any | null; warehouses: Wh[]; categories: string[] }) {
  const { run, pending } = useAction();
  const empty = { sku: "", name: "", baseName: "", variant: "", category: "", description: "", price: "", tracksStock: true, min: "0", initialQty: "0", initialCost: "", warehouseId: warehouses[0]?.id ?? "", active: true };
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
  const submit = async () => {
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
    const common = { name: f.name.trim(), baseName: f.baseName.trim() || null, variant: f.variant.trim() || null, category: f.category.trim() || "Geral", description: f.description, priceCents: price!, minQuantity: f.tracksStock ? min : 0, active: f.active };
    const r = product
      ? await run(() => api(`/api/products/${product.id}`, { method: "PATCH", body: common }), "Produto atualizado.")
      : await run(() => api("/api/products", { body: { ...common, sku: f.sku, tracksStock: f.tracksStock, initialQuantity: f.tracksStock ? qty : 0, initialUnitCostCents: cost, warehouseId: f.warehouseId } }), "Produto cadastrado.");
    if (r) onClose();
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
          <Button onClick={submit} loading={pending}>
            {product ? "Salvar" : "Cadastrar"}
          </Button>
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
            {categories.map((c) => (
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
        <div className="flex flex-wrap gap-6 sm:col-span-2">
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
                {warehouses.map((w) => (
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

/** Saldo por depósito carregado do servidor (soma dos lotes). */
function useBalances(productId: string | null) {
  const [data, setData] = useState<{ balances: { warehouseId: string; name: string; active: boolean; quantity: number }[] } | null>(null);
  useEffect(() => {
    setData(null);
    if (!productId) return;
    api<Any>(`/api/products/${productId}`).then(setData).catch(() => setData({ balances: [] }));
  }, [productId]);
  return data;
}

function AdjustModal({ product, onClose, canWrite }: { product: Any | null; onClose: () => void; canWrite: boolean }) {
  const { run, pending } = useAction();
  const data = useBalances(product?.id ?? null);
  const [warehouseId, setWh] = useState("");
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [cost, setCost] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [requestId, setRequestId] = useState("");
  useEffect(() => {
    setDelta("");
    setReason("");
    setCost("");
    setErr(null);
    setRequestId(Math.random().toString(36).slice(2) + Date.now().toString(36));
  }, [product]);
  useEffect(() => {
    if (data?.balances.length && !warehouseId) setWh(data.balances.find((b) => b.active)?.warehouseId ?? data.balances[0].warehouseId);
  }, [data, warehouseId]);
  if (!product) return null;
  const d = Number(delta);
  const submit = async () => {
    if (!Number.isInteger(d) || d === 0) return setErr("Informe um inteiro diferente de zero (negativo para saída).");
    if (reason.trim().length < 5) return setErr("Informe o motivo (mín. 5 caracteres).");
    const bal = data?.balances.find((b) => b.warehouseId === warehouseId)?.quantity ?? 0;
    if (bal + d < 0) return setErr(`O ajuste deixaria o saldo do depósito negativo (saldo ${bal}).`);
    const c = cost.trim() ? parseBRL(cost) : null;
    setErr(null);
    const r = await run(
      () => api<{ mode: string }>("/api/stock/adjust", { body: { productId: product.id, warehouseId, delta: d, reason: reason.trim(), unitCostCents: d > 0 ? c : null, requestId } }),
      (x) => (x.mode === "APROVACAO" ? "Solicitação de ajuste enviada para aprovação." : "Ajuste registrado."),
    );
    if (r) onClose();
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
          <Button onClick={submit} loading={pending} disabled={!data}>
            {canWrite ? "Registrar ajuste" : "Solicitar aprovação"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!canWrite && <Notice tone="info">Seu perfil não ajusta estoque diretamente. O pedido será enviado como solicitação de aprovação para um gestor ou administrador.</Notice>}
        {!data ? (
          <Spinner />
        ) : (
          <div className="flex flex-wrap gap-2 text-xs">
            {data.balances.map((b) => (
              <Badge key={b.warehouseId} withIcon={false}>
                {b.name}: {b.quantity} un.
              </Badge>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Depósito" htmlFor="aj-wh">
            <Select id="aj-wh" value={warehouseId} onChange={(e) => setWh(e.target.value)}>
              {data?.balances
                .filter((b) => b.active)
                .map((b) => (
                  <option key={b.warehouseId} value={b.warehouseId}>
                    {b.name}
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
        {d > 0 && canWrite && (
          <Field label="Custo unitário da entrada (opcional)" htmlFor="aj-cost" hint="Vazio = custo desconhecido (N/D).">
            <Input id="aj-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
          </Field>
        )}
        <p className="text-xs text-ink-3">Responsável: usuário da sessão (registrado na movimentação e na auditoria). Saídas consomem lotes em FIFO (hipótese operacional do MVP).</p>
        {err && <Notice tone="danger">{err}</Notice>}
      </div>
    </Modal>
  );
}

function TransferModal({ product, onClose }: { product: Any | null; onClose: () => void }) {
  const { run, pending } = useAction();
  const data = useBalances(product?.id ?? null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setQty("");
    setReason("");
    setErr(null);
  }, [product]);
  useEffect(() => {
    const act = data?.balances.filter((b) => b.active) ?? [];
    if (act.length && !from) {
      setFrom(act[0].warehouseId);
      setTo(act[1]?.warehouseId ?? act[0].warehouseId);
    }
  }, [data, from]);
  if (!product) return null;
  const submit = async () => {
    const n = Number(qty);
    if (!Number.isInteger(n) || n <= 0) return setErr("Quantidade deve ser um inteiro positivo.");
    if (from === to) return setErr("Origem e destino devem ser diferentes.");
    if (reason.trim().length < 3) return setErr("Informe o motivo.");
    setErr(null);
    const r = await run(() => api("/api/stock/transfer", { body: { productId: product.id, fromWarehouseId: from, toWarehouseId: to, quantity: n, reason: reason.trim() } }), "Transferência registrada.");
    if (r) onClose();
  };
  const act = data?.balances.filter((b) => b.active) ?? [];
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
          <Button onClick={submit} loading={pending} disabled={!data}>
            Transferir
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 text-xs">
          {data?.balances.map((b) => (
            <Badge key={b.warehouseId} withIcon={false}>
              {b.name}: {b.quantity} un.
            </Badge>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Origem" htmlFor="tr-from">
            <Select id="tr-from" value={from} onChange={(e) => setFrom(e.target.value)}>
              {act.map((w) => (
                <option key={w.warehouseId} value={w.warehouseId}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Destino" htmlFor="tr-to">
            <Select id="tr-to" value={to} onChange={(e) => setTo(e.target.value)}>
              {act.map((w) => (
                <option key={w.warehouseId} value={w.warehouseId}>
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
        {err && <Notice tone="danger">{err}</Notice>}
      </div>
    </Modal>
  );
}
