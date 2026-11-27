"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, Plus, Search } from "lucide-react";
import { Button, Card, Checkbox, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Table, Td, Th, Tr, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { formatBRL } from "@/lib/money";
import { PLANS, PLAN_IDS, priceOf, type Cycle, type PlanId } from "@/lib/plans";
import { StatusBadge, fmtDate } from "../../_components/shared";

type Row = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  dataMode: string;
  owner: { name: string; email: string } | null;
  sub: { plan: PlanId; cycle: Cycle; status: string; periodEnd: string | null; trialEndsAt: string | null; cancelAtPeriodEnd: boolean };
  users: number;
  lastAccess: string | null;
};

const FILTERS = [
  { key: "", label: "Todas" },
  { key: "PAGANTES", label: "Pagantes" },
  { key: "PENDENTE", label: "Aguardando 1º pagamento" },
  { key: "PROBLEMA", label: "Atrasadas ou suspensas" },
  { key: "CORTESIA", label: "Cortesia / temporário" },
  { key: "CANCELADA", label: "Canceladas" },
];

export function nextStep(s: Row["sub"]) {
  if (s.status === "PENDENTE") return "Aguardando 1º pagamento";
  if (s.status === "TESTE") return `Acesso temporário até ${fmtDate(s.trialEndsAt)}`;
  if (s.status === "CORTESIA") return s.periodEnd ? `Cortesia até ${fmtDate(s.periodEnd)}` : "Cortesia sem fim";
  if (s.status === "ATRASADA") return "Fatura vencida";
  if (s.status === "SUSPENSA") return "Só consulta";
  if (s.status === "ATIVA") return `${s.cancelAtPeriodEnd ? "Termina" : "Renova"} em ${fmtDate(s.periodEnd)}`;
  return "—";
}

export function StoresView({ rows, q, status, demo }: { rows: Row[]; q: string; status: string; demo: boolean }) {
  const router = useRouter();
  const [search, setSearch] = useState(q);
  const [creating, setCreating] = useState(false);
  const go = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(search ? { q: search } : {}), ...(status ? { situacao: status } : {}), ...(demo ? { demo: "1" } : {}), ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    router.push(`/admin/lojas${p.toString() ? `?${p}` : ""}`);
  };
  return (
    <div className="space-y-5">
      <PageHeader
        title="Lojas"
        subtitle="Quem assina o Jett. Clique numa loja para ver tudo e agir."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
            Nova loja
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <form
          className="relative min-w-0 flex-1 sm:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: search });
          }}
        >
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <Input aria-label="Buscar loja" placeholder="Buscar por loja, responsável ou e-mail" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </form>
        <Select aria-label="Situação" value={status} onChange={(e) => go({ situacao: e.target.value })} className="!w-56">
          {FILTERS.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </Select>
        <Checkbox label="Mostrar lojas de demonstração" checked={demo} onChange={(v) => go({ demo: v ? "1" : "" })} />
      </div>

      <Card>
        {rows.length === 0 ? (
          <EmptyState title="Nenhuma loja encontrada" description={q || status ? "Tente outro filtro." : "Crie a primeira em Nova loja, ou aguarde os cadastros pelo site."} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Loja</Th>
                <Th>Plano</Th>
                <Th>Situação</Th>
                <Th>Próximo passo</Th>
                <Th className="text-right">Equipe</Th>
                <Th>Último acesso</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id} className="cursor-pointer" onClick={() => router.push(`/admin/lojas/${r.id}`)}>
                  <Td>
                    <Link href={`/admin/lojas/${r.id}`} className="font-medium text-ink hover:underline" onClick={(e) => e.stopPropagation()}>
                      {r.name}
                    </Link>
                    {r.dataMode !== "REAL" && <span className="ml-1 text-xs text-ink-3">(demonstração)</span>}
                    <span className="block text-xs text-ink-3">{r.owner ? `${r.owner.name} · ${r.owner.email}` : "sem administrador"}</span>
                  </Td>
                  <Td>
                    {PLANS[r.sub.plan]?.name}
                    <span className="block text-xs text-ink-3">{r.sub.cycle === "ANUAL" ? "anual" : "mensal"}</span>
                  </Td>
                  <Td>
                    <StatusBadge status={r.sub.status} />
                  </Td>
                  <Td className="text-sm text-ink-2">{nextStep(r.sub)}</Td>
                  <Td className="text-right font-figures">
                    {r.users}
                    {PLANS[r.sub.plan]?.users ? `/${PLANS[r.sub.plan].users}` : ""}
                  </Td>
                  <Td className="whitespace-nowrap text-sm text-ink-2">{fmtDate(r.lastAccess)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {creating && <NewStoreModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewStoreModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState({ name: "", adminName: "", adminEmail: "", plan: "PROFISSIONAL" as PlanId, cycle: "MENSAL" as Cycle, access: "PENDENTE" as "PENDENTE" | "PAGA" | "CORTESIA", amount: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<{ orgId: string; adminEmail: string; tempPassword: string | null } | null>(null);
  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const cents = f.amount.trim() ? Math.round(Number(f.amount.replace(/\./g, "").replace(",", ".")) * 100) : undefined;
      if (cents !== undefined && !Number.isFinite(cents)) throw new Error("Valor inválido.");
      const r = await api<{ orgId: string; adminEmail: string; tempPassword: string | null }>("/api/admin/command", {
        body: { type: "createStore", store: { name: f.name, adminName: f.adminName, adminEmail: f.adminEmail, plan: f.plan, cycle: f.cycle, access: f.access, amountCents: f.access === "PAGA" ? cents : undefined, note: f.note || undefined } },
      });
      setDone(r);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível criar a loja.");
    } finally {
      setLoading(false);
    }
  };
  if (done)
    return (
      <Modal open onClose={onClose} title="Loja criada" footer={<Button onClick={() => router.push(`/admin/lojas/${done.orgId}`)}>Abrir a loja</Button>}>
        <div className="space-y-3 text-sm text-ink-2">
          <p>
            Acesso do administrador: <strong>{done.adminEmail}</strong>
          </p>
          {done.tempPassword ? (
            <>
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2">
                <span className="text-ink-3">Senha temporária:</span>
                <code className="font-mono text-ink">{done.tempPassword}</code>
                <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => navigator.clipboard?.writeText(done.tempPassword!).then(() => toast("Senha copiada.", "success"))}>
                  Copiar
                </Button>
              </div>
              <Notice tone="warning">Anote ou envie agora por um canal privado: ela não aparece de novo. No primeiro acesso a pessoa cria a própria senha.</Notice>
            </>
          ) : (
            <Notice tone="info">Esse e-mail já tinha conta no Jett: a pessoa entra com a senha que já usa.</Notice>
          )}
          <p className="text-xs text-ink-3">Endereço para entrar: {typeof window !== "undefined" ? window.location.origin : ""}/login</p>
        </div>
      </Modal>
    );
  return (
    <Modal
      open
      onClose={onClose}
      title="Nova loja"
      description="Cria a loja e o acesso do administrador dela."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={loading} onClick={submit}>
            Criar loja
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nome da loja" htmlFor="n-name" required>
          <Input id="n-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome do responsável" htmlFor="n-admin" required>
            <Input id="n-admin" value={f.adminName} onChange={(e) => setF({ ...f, adminName: e.target.value })} />
          </Field>
          <Field label="E-mail do responsável" htmlFor="n-email" required hint="É o login dele no sistema.">
            <Input id="n-email" type="email" value={f.adminEmail} onChange={(e) => setF({ ...f, adminEmail: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plano" htmlFor="n-plan">
            <Select id="n-plan" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value as PlanId })}>
              {PLAN_IDS.map((id) => (
                <option key={id} value={id}>
                  {PLANS[id].name} — {formatBRL(priceOf(id, f.cycle))}/{f.cycle === "ANUAL" ? "ano" : "mês"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cobrança" htmlFor="n-cycle">
            <Select id="n-cycle" value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value as Cycle })}>
              <option value="MENSAL">Mensal</option>
              <option value="ANUAL">Anual</option>
            </Select>
          </Field>
        </div>
        <Field label="Situação inicial" htmlFor="n-access">
          <Select id="n-access" value={f.access} onChange={(e) => setF({ ...f, access: e.target.value as typeof f.access })}>
            <option value="PENDENTE">Aguardando o 1º pagamento (emite a fatura com o Pix)</option>
            <option value="PAGA">Já pagou (ex.: cliente do beta) — libera agora</option>
            <option value="CORTESIA">Cortesia — liberada sem cobrança</option>
          </Select>
        </Field>
        {f.access === "PAGA" && (
          <Field label="Valor recebido (R$)" htmlFor="n-amount" hint="Vazio: o preço do plano.">
            <Input id="n-amount" inputMode="decimal" placeholder="ex.: 199,00" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Field>
        )}
        <Field label="Anotação interna (opcional)" htmlFor="n-note">
          <Input id="n-note" placeholder="ex.: cliente do beta, paga todo dia 5" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}
