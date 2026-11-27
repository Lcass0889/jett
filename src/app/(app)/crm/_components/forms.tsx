"use client";

import { useEffect, useState } from "react";
import { Button, Checkbox, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { TICKET_TYPES, TICKET_TYPE_LABEL } from "@/lib/constants";
import { addDays, todayKey } from "@/lib/dates";
import { api, useAction } from "@/lib/api";

type Any = any;
export type CrmOptions = { customers: { id: string; name: string }[]; members: { id: string; name: string; role: string }[]; orders: { id: string; number: number; customerId: string | null }[] };

const PREFERRED = [
  ["EMAIL", "E-mail"],
  ["WHATSAPP", "WhatsApp"],
  ["TELEFONE", "Telefone"],
  ["LOJA_FISICA", "Loja física"],
] as const;
export const PREFERRED_LABEL: Record<string, string> = Object.fromEntries(PREFERRED);

export function CustomerFormModal({ open, onClose, customer, onSaved }: { open: boolean; onClose: () => void; customer?: Any | null; onSaved?: (id: string) => void }) {
  const { run, pending } = useAction();
  const empty = { name: "", type: "PF" as "PF" | "PJ", companyName: "", email: "", phone: "", preferredChannel: "EMAIL", marketingAllowed: false, vip: false, notes: "" };
  const [f, setF] = useState(empty);
  useEffect(() => {
    if (!open) return;
    setF(
      customer
        ? {
            name: customer.name,
            type: customer.type,
            companyName: customer.companyName ?? "",
            email: customer.email ?? "",
            phone: customer.phone ?? "",
            preferredChannel: customer.preferredChannel,
            marketingAllowed: customer.marketingAllowed,
            vip: (customer.manualTags ?? "").split(",").includes("VIP"),
            notes: customer.notes ?? "",
          }
        : empty,
    );
  }, [open, customer]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const body = {
      name: f.name.trim(),
      type: f.type,
      companyName: f.type === "PJ" ? f.companyName.trim() || f.name.trim() : null,
      email: f.email.trim() || null,
      phone: f.phone.trim() || null,
      preferredChannel: f.preferredChannel,
      marketingAllowed: f.marketingAllowed,
      manualTags: f.vip ? ["VIP"] : [],
      notes: f.notes.trim() || null,
    };
    const r = await run(() => api<{ id: string }>(customer ? `/api/customers/${customer.id}` : "/api/customers", { body }), customer ? "Cliente atualizado." : "Cliente cadastrado.");
    if (r) {
      onSaved?.(r.id);
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={customer ? "Editar cliente" : "Novo cliente"}
      description="Use apenas os dados necessários. Na demonstração, somente dados fictícios."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} loading={pending}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tipo" htmlFor="cf-tipo">
          <Select id="cf-tipo" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as "PF" | "PJ" })}>
            <option value="PF">Pessoa física</option>
            <option value="PJ">Pessoa jurídica</option>
          </Select>
        </Field>
        <Field label={f.type === "PJ" ? "Nome do contato / razão" : "Nome"} htmlFor="cf-nome" required>
          <Input id="cf-nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        {f.type === "PJ" && (
          <Field label="Empresa" htmlFor="cf-emp">
            <Input id="cf-emp" value={f.companyName} onChange={(e) => setF({ ...f, companyName: e.target.value })} />
          </Field>
        )}
        <Field label="E-mail" htmlFor="cf-email" hint="Use endereços de exemplo (ex.: nome@example.com).">
          <Input id="cf-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="Telefone" htmlFor="cf-tel">
          <Input id="cf-tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label="Canal preferido" htmlFor="cf-canal">
          <Select id="cf-canal" value={f.preferredChannel} onChange={(e) => setF({ ...f, preferredChannel: e.target.value })}>
            {PREFERRED.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Observações" htmlFor="cf-obs">
            <Textarea id="cf-obs" className="min-h-16" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </Field>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Checkbox
            checked={f.marketingAllowed}
            onChange={(v) => setF({ ...f, marketingAllowed: v })}
            label="Cliente autorizou receber comunicações de marketing"
            hint="Campanhas e ofertas só são enviadas com esta permissão (revalidada no envio). Não é condição para atender dúvidas do cliente."
          />
          <Checkbox checked={f.vip} onChange={(v) => setF({ ...f, vip: v })} label="Marcar como VIP manualmente" />
        </div>
      </div>
    </Modal>
  );
}

export function TaskFormModal({ open, onClose, options, customerId, orderId }: { open: boolean; onClose: () => void; options: CrmOptions; customerId?: string; orderId?: string | null }) {
  const { run, pending } = useAction();
  const [f, setF] = useState({ customerId: customerId ?? "", title: "", dueAt: addDays(todayKey(), 2), assignedUserId: "" });
  useEffect(() => {
    if (open) setF((x) => ({ ...x, customerId: customerId ?? x.customerId, title: "", dueAt: addDays(todayKey(), 2) }));
  }, [open, customerId]);
  const save = async () => {
    if (!f.customerId) return run(async () => Promise.reject(new Error("Selecione o cliente.")), undefined, { refresh: false });
    const r = await run(() => api("/api/tasks", { body: { customerId: f.customerId, orderId: orderId ?? null, title: f.title, dueAt: f.dueAt, assignedUserId: f.assignedUserId || null } }), "Tarefa criada.");
    if (r) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova tarefa de acompanhamento"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} loading={pending}>
            Criar tarefa
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {!customerId ? (
          <Field label="Cliente" htmlFor="tf-c" required>
            <Select id="tf-c" value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value })}>
              <option value="">Selecione…</option>
              {options.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <p className="text-sm text-ink-2">Cliente: {options.customers.find((c) => c.id === customerId)?.name ?? "—"}</p>
        )}
        <Field label="Título" htmlFor="tf-t" required>
          <Input id="tf-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ex.: Ligar para confirmar entrega" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Vencimento" htmlFor="tf-d">
            <Input id="tf-d" type="date" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} />
          </Field>
          <Field label="Responsável" htmlFor="tf-r" hint="Vazio = você">
            <Select id="tf-r" value={f.assignedUserId} onChange={(e) => setF({ ...f, assignedUserId: e.target.value })}>
              <option value="">Eu mesmo(a)</option>
              {options.members.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

export function TicketFormModal({ open, onClose, options, customerId }: { open: boolean; onClose: () => void; options: CrmOptions; customerId?: string }) {
  const { run, pending } = useAction();
  const [f, setF] = useState({ customerId: customerId ?? "", orderId: "", type: "SUPORTE", description: "" });
  useEffect(() => {
    if (open) setF({ customerId: customerId ?? "", orderId: "", type: "SUPORTE", description: "" });
  }, [open, customerId]);
  const orders = options.orders.filter((o) => o.customerId === f.customerId);
  const save = async () => {
    if (!f.customerId) return run(async () => Promise.reject(new Error("Selecione o cliente.")), undefined, { refresh: false });
    const r = await run(() => api<{ number: number }>("/api/tickets", { body: { customerId: f.customerId, orderId: f.orderId || null, type: f.type, description: f.description } }), (t) => `Solicitação #${t.number} aberta.`);
    if (r) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova solicitação"
      description="Troca, devolução, reclamação ou suporte"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} loading={pending}>
            Abrir solicitação
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {!customerId && (
          <Field label="Cliente" htmlFor="tk-c" required>
            <Select id="tk-c" value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value, orderId: "" })}>
              <option value="">Selecione…</option>
              {options.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo" htmlFor="tk-t">
            <Select id="tk-t" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              {TICKET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TICKET_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Pedido (opcional)" htmlFor="tk-o">
            <Select id="tk-o" value={f.orderId} onChange={(e) => setF({ ...f, orderId: e.target.value })}>
              <option value="">Sem pedido</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  #{o.number}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Descrição" htmlFor="tk-d" required>
          <Textarea id="tk-d" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
