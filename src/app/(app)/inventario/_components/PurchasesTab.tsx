"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FileUp, Plus, Search, Trash2, Warehouse as WarehouseIcon } from "lucide-react";
import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Input, Modal, Notice, Pagination, Select, Table, Td, Textarea, Th, Tr } from "@/components/ui";
import { LOT_SOURCE_LABEL } from "@/lib/constants";
import { allocateProportional, formatBRL, parseBRL } from "@/lib/money";
import { addDays, formatDate, todayKey } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { ProductPicker, type PickedProduct } from "./ProductPicker";
import { useDebouncedParam, useUrl, type Any } from "./shared";

type Opt = { id: string; name: string };
export type ImportKindSpec = Record<string, { label: string; columns: { name: string; required: boolean; help: string }[]; example: string }>;

export function PurchasesTab({ purchases, lots, suppliers, warehouses, canWrite, importKinds, batches }: { purchases: Any; lots: Any; suppliers: Opt[]; warehouses: Opt[]; canWrite: boolean; importKinds: ImportKindSpec; batches: Any[] }) {
  const { get, set } = useUrl();
  const [q, setQ] = useDebouncedParam("cq");
  const [lq, setLq] = useDebouncedParam("lq");
  const [importOpen, setImportOpen] = useState(false);
  const [whOpen, setWhOpen] = useState(false);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Compras"
          subtitle="Fornecedor, datas, custo de aquisição e parcelas. Divergências entre parcelas e custo são sinalizadas e não analisadas até conciliação."
          actions={
            canWrite && (
              <>
                <Button variant="ghost" icon={<WarehouseIcon className="size-4" />} onClick={() => setWhOpen(true)}>
                  Novo depósito
                </Button>
                <Button variant="secondary" icon={<FileUp className="size-4" />} onClick={() => setImportOpen(true)}>
                  Importar CSV
                </Button>
                <Button icon={<Plus className="size-4" />} onClick={() => set({ compra: "1" }, { keepPage: true })}>
                  Nova compra
                </Button>
              </>
            )
          }
        />
        <div className="border-b border-line-2 p-4">
          <div className="relative max-w-sm">
            <label htmlFor="cp-q" className="sr-only">
              Buscar compras
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input id="cp-q" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Referência ou fornecedor" />
          </div>
        </div>
        <Table>
          <thead>
            <tr>
              <Th>Referência</Th>
              <Th>Fornecedor</Th>
              <Th>Pedido</Th>
              <Th>Recebido</Th>
              <Th align="right">Unidades</Th>
              <Th align="right">Custo total</Th>
              <Th align="right">Pago</Th>
              <Th align="right">Em aberto</Th>
              <Th>Situação</Th>
            </tr>
          </thead>
          <tbody>
            {(purchases.items as Any[]).map((p) => (
              <Tr key={p.id}>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`/inventario/compras/${p.id}`} className="text-brand-700 hover:underline">
                    {p.reference ?? "sem referência"}
                  </Link>
                </Td>
                <Td>{p.supplierName}</Td>
                <Td className="whitespace-nowrap">{formatDate(p.orderedAt)}</Td>
                <Td className="whitespace-nowrap">{p.receivedAt ? formatDate(p.receivedAt) : <Badge tone="info">Não recebido</Badge>}</Td>
                <Td align="right">{p.units}</Td>
                <Td align="right">{formatBRL(p.totalCostCents)}</Td>
                <Td align="right">{p.installmentsCount ? formatBRL(p.paidCents) : "N/D"}</Td>
                <Td align="right">{p.installmentsCount ? formatBRL(p.openCents) : "N/D"}</Td>
                <Td>
                  <span className="flex flex-wrap gap-1">
                    {p.divergent && <Badge tone="danger">Parcelas divergentes</Badge>}
                    {!p.installmentsCount && <Badge>Sem parcelas</Badge>}
                    {p.overdue && <Badge tone="danger">Vencida</Badge>}
                    {p.installmentsCount > 0 && !p.divergent && p.openCents <= 0 && <Badge tone="success">Quitada</Badge>}
                    {p.installmentsCount > 0 && !p.divergent && p.openCents > 0 && !p.overdue && <Badge tone="info">Em aberto</Badge>}
                  </span>
                </Td>
              </Tr>
            ))}
            {!purchases.items.length && (
              <tr>
                <Td colSpan={9}>
                  <EmptyState title="Nenhuma compra encontrada" description="Registre uma compra ou importe um CSV." />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={purchases.page} pageSize={purchases.pageSize} total={purchases.total} onPage={(p) => set({ pagina: String(p) })} />
      </Card>

      <Card>
        <CardHeader title="Lotes" subtitle="Saldo por lote de recebimento. A soma dos saldos reconcilia com o estoque por SKU (inclui legado sem custo/data)." />
        <div className="flex flex-wrap items-end gap-3 border-b border-line-2 p-4">
          <div className="min-w-[200px] flex-1">
            <Field label="Buscar" htmlFor="lt-q">
              <Input id="lt-q" value={lq} onChange={(e) => setLq(e.target.value)} placeholder="SKU, produto ou referência" />
            </Field>
          </div>
          <div className="w-44">
            <Field label="Depósito" htmlFor="lt-wh">
              <Select id="lt-wh" value={get("lwh")} onChange={(e) => set({ lwh: e.target.value, plote: null }, { keepPage: true })}>
                <option value="">Todos</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="w-48">
            <Field label="Origem" htmlFor="lt-src">
              <Select id="lt-src" value={get("lsrc")} onChange={(e) => set({ lsrc: e.target.value, plote: null }, { keepPage: true })}>
                <option value="">Todas</option>
                {Object.entries(LOT_SOURCE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
        <Table>
          <thead>
            <tr>
              <Th>SKU</Th>
              <Th>Depósito</Th>
              <Th>Origem</Th>
              <Th>Compra</Th>
              <Th>Recebido em</Th>
              <Th align="right">Recebido</Th>
              <Th align="right">Restante</Th>
              <Th align="right">Custo unit.</Th>
              <Th align="right">Capital</Th>
            </tr>
          </thead>
          <tbody>
            {(lots.items as Any[]).map((l) => (
              <Tr key={l.id}>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`/inventario/sku/${l.productId}?lote=${l.id}`} className="text-brand-700 hover:underline">
                    {l.product.sku}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">{l.warehouseName}</Td>
                <Td className="whitespace-nowrap">{l.sourceType === "LEGACY" ? <Badge tone="warning">{LOT_SOURCE_LABEL[l.sourceType]}</Badge> : LOT_SOURCE_LABEL[l.sourceType] ?? l.sourceType}</Td>
                <Td className="whitespace-nowrap">
                  {l.purchase ? (
                    <Link href={`/inventario/compras/${l.purchase.id}`} className="text-brand-700 hover:underline">
                      {l.purchase.reference ?? "compra"}
                    </Link>
                  ) : (
                    "—"
                  )}
                </Td>
                <Td className="whitespace-nowrap">{l.receivedAt ? formatDate(l.receivedAt) : <span className="text-ink-3">N/D (sem data)</span>}</Td>
                <Td align="right">{l.quantityReceived}</Td>
                <Td align="right">{l.quantityRemaining}</Td>
                <Td align="right">{l.unitCostCents != null ? formatBRL(l.unitCostCents) : "N/D"}</Td>
                <Td align="right">{l.unitCostCents != null ? formatBRL(l.unitCostCents * l.quantityRemaining) : "N/D"}</Td>
              </Tr>
            ))}
            {!lots.items.length && (
              <tr>
                <Td colSpan={9}>
                  <EmptyState title="Nenhum lote encontrado" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={lots.page} pageSize={lots.pageSize} total={lots.total} onPage={(p) => set({ plote: String(p) }, { keepPage: true })} />
      </Card>

      {batches.length > 0 && (
        <Card>
          <CardHeader title="Importações recentes" subtitle="Prévia e confirmação registradas; confirmar novamente não importa de novo" />
          <Table>
            <thead>
              <tr>
                <Th>Data</Th>
                <Th>Tipo</Th>
                <Th>Arquivo</Th>
                <Th align="right">Linhas</Th>
                <Th align="right">Válidas</Th>
                <Th align="right">Com erro</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <Tr key={b.id}>
                  <Td className="whitespace-nowrap">{formatDate(b.createdAt)}</Td>
                  <Td>{importKinds[b.kind]?.label ?? b.kind}</Td>
                  <Td className="max-w-48 truncate">{b.fileName}</Td>
                  <Td align="right">{b.totalRows}</Td>
                  <Td align="right">{b.validRows}</Td>
                  <Td align="right">{b.errorRows}</Td>
                  <Td>
                    <Badge tone={b.status === "IMPORTADO" ? "success" : b.status === "FALHOU" ? "danger" : "neutral"}>{b.status === "PREVIA" ? "Prévia (não importada)" : b.status === "IMPORTADO" ? "Importado" : b.status}</Badge>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      <NewPurchaseModal open={get("compra") === "1"} onClose={() => set({ compra: null }, { keepPage: true })} suppliers={suppliers} warehouses={warehouses} />
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} kinds={importKinds} />
      <WarehouseModal open={whOpen} onClose={() => setWhOpen(false)} />
    </div>
  );
}

function WarehouseModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run, pending } = useAction();
  const [name, setName] = useState("");
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Novo depósito"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={pending} onClick={async () => (await run(() => api("/api/warehouses", { body: { name } }), "Depósito cadastrado.")) && (setName(""), onClose())}>
            Cadastrar
          </Button>
        </>
      }
    >
      <Field label="Nome" htmlFor="wh-name" required>
        <Input id="wh-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Loja Shopping" />
      </Field>
    </Modal>
  );
}

type ItemLine = { product: PickedProduct | null; qty: string; cost: string };
type InstLine = { dueDate: string; amount: string; paid: boolean; paidAt: string; paidAmount: string };

function NewPurchaseModal({ open, onClose, suppliers, warehouses }: { open: boolean; onClose: () => void; suppliers: Opt[]; warehouses: Opt[] }) {
  const { run, pending } = useAction();
  const today = todayKey();
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "__novo");
  const [newSupplier, setNewSupplier] = useState("");
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [reference, setReference] = useState("");
  const [orderedAt, setOrderedAt] = useState(today);
  const [receivedAt, setReceivedAt] = useState(today);
  const [notReceived, setNotReceived] = useState(false);
  const [items, setItems] = useState<ItemLine[]>([{ product: null, qty: "", cost: "" }]);
  const [inst, setInst] = useState<InstLine[]>([]);
  const [nParts, setNParts] = useState("2");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const total = items.reduce((a, i) => {
    const q = Number(i.qty);
    const c = parseBRL(i.cost);
    return a + (Number.isInteger(q) && q > 0 && c != null ? q * c : 0);
  }, 0);
  const instTotal = inst.reduce((a, i) => a + (parseBRL(i.amount) ?? 0), 0);
  const cents = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const aVista = () => setInst([{ dueDate: orderedAt, amount: cents(total), paid: false, paidAt: orderedAt, paidAmount: "" }]);
  const split = () => {
    const n = Math.max(1, Math.min(24, Number(nParts) || 1));
    const parts = allocateProportional(total, Array(n).fill(1));
    setInst(parts.map((p, i) => ({ dueDate: addDays(orderedAt, 30 * (i + 1)), amount: cents(p), paid: false, paidAt: today, paidAmount: "" })));
  };

  const submit = async () => {
    setError(null);
    try {
      if (supplierId === "__novo" && newSupplier.trim().length < 2) throw new Error("Informe o nome do novo fornecedor.");
      const parsedItems = items.map((i, idx) => {
        const q = Number(i.qty);
        const c = parseBRL(i.cost);
        if (!i.product) throw new Error(`Item ${idx + 1}: selecione o produto.`);
        if (!Number.isInteger(q) || q <= 0) throw new Error(`Item ${idx + 1}: quantidade deve ser inteiro positivo.`);
        if (c == null || c < 0) throw new Error(`Item ${idx + 1}: custo unitário inválido.`);
        return { productId: i.product.id, quantity: q, unitCostCents: c };
      });
      const parsedInst = inst.map((i, idx) => {
        const a = parseBRL(i.amount);
        if (!i.dueDate) throw new Error(`Parcela ${idx + 1}: informe o vencimento.`);
        if (a == null || a <= 0) throw new Error(`Parcela ${idx + 1}: valor inválido.`);
        return { dueDate: i.dueDate, amountCents: a };
      });
      const payments = inst.flatMap((i, idx) => {
        if (!i.paid) return [];
        const a = parseBRL(i.paidAmount || i.amount);
        if (a == null || a <= 0) throw new Error(`Parcela ${idx + 1}: valor pago inválido.`);
        return [{ installmentIndex: idx, paidAt: i.paidAt, amountCents: a }];
      });
      const r = await run(async () => {
        let sid = supplierId;
        if (supplierId === "__novo") sid = (await api<{ id: string }>("/api/suppliers", { body: { name: newSupplier.trim() } })).id;
        return api<{ reference: string | null }>("/api/purchases", {
          body: { supplierId: sid, warehouseId, reference: reference.trim() || null, orderedAt, receivedAt: notReceived ? null : receivedAt, items: parsedItems, installments: parsedInst, payments },
        });
      }, (p) => `Compra ${p.reference ?? ""} registrada${notReceived ? " (aguardando recebimento)" : " e lotes criados"}.`);
      if (r) {
        setItems([{ product: null, qty: "", cost: "" }]);
        setInst([]);
        setReference("");
        onClose();
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Nova compra"
      description="Custo informado = custo de aquisição adotado pelo gestor (não presume impostos ou fretes desconhecidos)."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} loading={pending}>
            Registrar compra
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Fornecedor" htmlFor="np-sup" required>
            <Select id="np-sup" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="__novo">+ Cadastrar novo fornecedor</option>
            </Select>
          </Field>
          {supplierId === "__novo" && (
            <Field label="Nome do novo fornecedor" htmlFor="np-sup-new" required>
              <Input id="np-sup-new" value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)} />
            </Field>
          )}
          <Field label="Depósito de recebimento" htmlFor="np-wh" required>
            <Select id="np-wh" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Referência / documento" htmlFor="np-ref" hint="Única por organização (opcional).">
            <Input id="np-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="NF-2001" />
          </Field>
          <Field label="Data do pedido" htmlFor="np-ord" required>
            <Input id="np-ord" type="date" value={orderedAt} onChange={(e) => setOrderedAt(e.target.value)} />
          </Field>
          <Field label="Data de recebimento efetivo" htmlFor="np-rec" hint="Cria os lotes nesta data.">
            <Input id="np-rec" type="date" value={receivedAt} disabled={notReceived} onChange={(e) => setReceivedAt(e.target.value)} />
          </Field>
          <div className="flex items-end pb-2">
            <Checkbox label="Pedido ainda não recebido" checked={notReceived} onChange={setNotReceived} />
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">Itens</p>
          <div className="space-y-2">
            {items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_90px_120px_36px] items-end gap-2">
                <Field label={idx === 0 ? "Produto" : ""} htmlFor={`np-it-p${idx}`}>
                  <ProductPicker id={`np-it-p${idx}`} label={`Produto do item ${idx + 1}`} value={it.product} onChange={(p) => setItems(items.map((x, i) => (i === idx ? { ...x, product: p } : x)))} />
                </Field>
                <Field label={idx === 0 ? "Qtd." : ""} htmlFor={`np-it-q${idx}`}>
                  <Input id={`np-it-q${idx}`} aria-label={`Quantidade do item ${idx + 1}`} type="number" min={1} value={it.qty} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))} />
                </Field>
                <Field label={idx === 0 ? "Custo unit. (R$)" : ""} htmlFor={`np-it-c${idx}`}>
                  <Input id={`np-it-c${idx}`} aria-label={`Custo unitário do item ${idx + 1}`} inputMode="decimal" value={it.cost} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, cost: e.target.value } : x)))} />
                </Field>
                <Button variant="ghost" size="sm" className="mb-1" aria-label={`Remover item ${idx + 1}`} disabled={items.length === 1} icon={<Trash2 className="size-4" />} onClick={() => setItems(items.filter((_, i) => i !== idx))} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setItems([...items, { product: null, qty: "", cost: "" }])}>
              Adicionar item
            </Button>
            <p className="text-sm">
              Custo total: <strong className="tabular">{formatBRL(total)}</strong>
            </p>
          </div>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <p className="text-sm font-semibold">Parcelas do fornecedor</p>
            <div className="flex flex-wrap items-end gap-2">
              <Button size="sm" variant="secondary" onClick={aVista} disabled={!total}>
                À vista
              </Button>
              <div className="w-16">
                <Field label="N" htmlFor="np-n">
                  <Input id="np-n" type="number" min={1} max={24} value={nParts} onChange={(e) => setNParts(e.target.value)} />
                </Field>
              </div>
              <Button size="sm" variant="secondary" onClick={split} disabled={!total}>
                Dividir em N parcelas (30/60/90…)
              </Button>
              <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setInst([...inst, { dueDate: addDays(orderedAt, 30), amount: "", paid: false, paidAt: today, paidAmount: "" }])}>
                Parcela
              </Button>
            </div>
          </div>
          {inst.length === 0 && <p className="text-xs text-ink-3">Sem parcelas: a situação do fornecedor ficará “Sem dados” (não presumimos pagamento).</p>}
          <div className="space-y-2">
            {inst.map((i, idx) => (
              <div key={idx} className="grid grid-cols-2 items-end gap-2 rounded-lg border border-line-2 p-2 sm:grid-cols-[130px_120px_auto_130px_120px_36px]">
                <Field label={`Venc. ${idx + 1}`} htmlFor={`np-in-d${idx}`}>
                  <Input id={`np-in-d${idx}`} type="date" value={i.dueDate} onChange={(e) => setInst(inst.map((x, k) => (k === idx ? { ...x, dueDate: e.target.value } : x)))} />
                </Field>
                <Field label="Valor (R$)" htmlFor={`np-in-a${idx}`}>
                  <Input id={`np-in-a${idx}`} inputMode="decimal" value={i.amount} onChange={(e) => setInst(inst.map((x, k) => (k === idx ? { ...x, amount: e.target.value } : x)))} />
                </Field>
                <div className="pb-2">
                  <Checkbox label="Já paga" checked={i.paid} onChange={(v) => setInst(inst.map((x, k) => (k === idx ? { ...x, paid: v } : x)))} />
                </div>
                {i.paid ? (
                  <>
                    <Field label="Pago em" htmlFor={`np-in-pd${idx}`}>
                      <Input id={`np-in-pd${idx}`} type="date" value={i.paidAt} onChange={(e) => setInst(inst.map((x, k) => (k === idx ? { ...x, paidAt: e.target.value } : x)))} />
                    </Field>
                    <Field label="Valor pago" htmlFor={`np-in-pa${idx}`}>
                      <Input id={`np-in-pa${idx}`} inputMode="decimal" placeholder={i.amount || "total"} value={i.paidAmount} onChange={(e) => setInst(inst.map((x, k) => (k === idx ? { ...x, paidAmount: e.target.value } : x)))} />
                    </Field>
                  </>
                ) : (
                  <>
                    <span className="hidden sm:block" />
                    <span className="hidden sm:block" />
                  </>
                )}
                <Button variant="ghost" size="sm" className="mb-1" aria-label={`Remover parcela ${idx + 1}`} icon={<Trash2 className="size-4" />} onClick={() => setInst(inst.filter((_, k) => k !== idx))} />
              </div>
            ))}
          </div>
          {inst.length > 0 && (
            <div className="mt-3">
              {instTotal === total ? (
                <Notice tone="success">Parcelas somam {formatBRL(instTotal)} = custo dos itens. Rateio proporcional por item com centavos conservados.</Notice>
              ) : (
                <Notice tone="warning" title="Parcelas divergentes do custo dos itens">
                  Parcelas: {formatBRL(instTotal)} · Itens: {formatBRL(total)} (diferença {formatBRL(instTotal - total)}). A compra pode ser registrada, mas não será analisada financeiramente até conciliação.
                </Notice>
              )}
            </div>
          )}
        </div>
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}

type Preview = { batchId: string; missingColumns: string[]; rows: { line: number; values: Record<string, string>; errors: string[]; warnings: string[] }[]; valid: number; invalid: number };

function ImportModal({ open, onClose, kinds }: { open: boolean; onClose: () => void; kinds: ImportKindSpec }) {
  const { run, pending } = useAction();
  const [kind, setKind] = useState("saldos");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const spec = kinds[kind];
  const onFile = (f: File | undefined) => {
    if (!f) return;
    setFileName(f.name);
    const r = new FileReader();
    r.onload = () => {
      setText(String(r.result ?? ""));
      setPreview(null);
    };
    r.readAsText(f, "utf-8");
  };
  const doPreview = async () => {
    const r = await run(() => api<Preview>("/api/import", { body: { action: "preview", kind, text, fileName: fileName || undefined } }), (p) => `Prévia: ${p.valid} válida(s), ${p.invalid} com erro.`, { refresh: false });
    if (r) setPreview(r);
  };
  const commit = async () => {
    if (!preview) return;
    const r = await run(
      () => api<{ imported: number; rejected: number; already: boolean }>("/api/import", { body: { action: "commit", batchId: preview.batchId } }),
      (x) => (x.already ? "Esta prévia já foi processada — nada foi importado novamente." : `${x.imported} linha(s) importada(s); ${x.rejected} rejeitada(s).`),
    );
    if (r) {
      setPreview(null);
      setText("");
      setFileName("");
      onClose();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Importar CSV"
      description="Prévia com validação por linha, duplicatas identificadas e nenhum dado existente sobrescrito."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
          <Button variant="secondary" onClick={doPreview} disabled={!text.trim()} loading={pending && !preview}>
            Pré-visualizar
          </Button>
          <Button onClick={commit} disabled={!preview || preview.valid === 0} loading={pending && !!preview}>
            Importar {preview?.valid ?? 0} linha(s) válida(s)
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo de arquivo" htmlFor="im-kind">
            <Select
              id="im-kind"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setPreview(null);
              }}
            >
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Arquivo .csv (separador ; ou ,)" htmlFor="im-file">
            <Input id="im-file" type="file" accept=".csv,text/csv" className="py-2" onChange={(e) => onFile(e.target.files?.[0])} />
          </Field>
        </div>
        <details className="rounded-lg border border-line-2 bg-canvas p-3 text-sm" open>
          <summary className="cursor-pointer font-medium">Mapeamento de colunas — {spec.label}</summary>
          <ul className="mt-2 grid gap-1 text-xs text-ink-2 sm:grid-cols-2">
            {spec.columns.map((c) => (
              <li key={c.name}>
                <code className="font-semibold">{c.name}</code>
                {c.required ? " (obrigatória)" : " (opcional)"} — {c.help}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-3">Valores em reais aceitam vírgula decimal (129,90). Datas: AAAA-MM-DD ou DD/MM/AAAA. Máximo de 5.000 linhas por arquivo.</p>
          <Button
            size="sm"
            variant="subtle"
            className="mt-2"
            onClick={() => {
              setText(spec.example);
              setPreview(null);
            }}
          >
            Carregar exemplo (com erros e duplicatas)
          </Button>
        </details>
        <Field label="Conteúdo CSV" htmlFor="im-text">
          <Textarea
            id="im-text"
            className="min-h-32 font-mono text-xs"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPreview(null);
            }}
            placeholder={spec.example.split("\n")[0]}
          />
        </Field>
        {preview && (
          <div className="space-y-2">
            <p className="text-sm">
              <Badge tone="success">{preview.valid} válida(s)</Badge> <Badge tone={preview.invalid ? "danger" : "neutral"}>{preview.invalid} com erro</Badge>
            </p>
            {preview.missingColumns.length > 0 && <Notice tone="danger">Colunas obrigatórias ausentes: {preview.missingColumns.join(", ")}.</Notice>}
            <div className="max-h-72 overflow-auto rounded-lg border border-line scroll-thin">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-canvas">
                  <tr>
                    <th className="px-2 py-1.5 text-left">Linha</th>
                    <th className="px-2 py-1.5 text-left">Dados</th>
                    <th className="px-2 py-1.5 text-left">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.line} className="border-t border-line-2 align-top">
                      <td className="px-2 py-1.5 tabular">{r.line}</td>
                      <td className="px-2 py-1.5 font-mono">{Object.values(r.values).join(" ; ")}</td>
                      <td className="px-2 py-1.5">
                        {r.errors.length ? (
                          <ul className="space-y-0.5 text-bad">
                            {r.errors.map((e) => (
                              <li key={e}>✗ {e}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-ok">✓ Válida</span>
                        )}
                        {r.warnings.length > 0 && (
                          <ul className="mt-0.5 space-y-0.5 text-warn">
                            {r.warnings.map((w) => (
                              <li key={w}>! {w}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
