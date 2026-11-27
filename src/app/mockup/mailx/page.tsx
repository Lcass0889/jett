"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Inbox, LayoutTemplate, Mail, Megaphone, Plus, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Table, Tabs, Td, Textarea, Th, Tr } from "@/components/ui";
import { EMAIL_TYPE_LABEL, MARKETING_EMAIL_TYPES } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { EMAIL_TEMPLATES, customerName, saveCampaign } from "@/mockup/logic";
import { inventory } from "@/mockup/selectors";
import type { MEmail } from "@/mockup/types";
import { CampaignStateBadge, EmailStateBadge, KindBadge, NewEmailModal, segmentLabel } from "./_components/shared";

const TAB_STATES: Record<string, MEmail["state"][]> = {
  rascunhos: ["RASCUNHO", "REJEITADO"],
  aguardando: ["AGUARDANDO_APROVACAO"],
  aprovados: ["APROVADO"],
  agendados: ["AGENDADO"],
  enviados: ["ENVIADO_SIMULADO"],
};

const TEMPLATE_ORDER = ["CONFIRMACAO_COMPRA", "ATUALIZACAO_PEDIDO", "PESQUISA_SATISFACAO", "REATIVACAO", "OFERTA_PERSONALIZADA", "ACOMPANHAMENTO"];

export default function MailxPage() {
  const { state } = useMock();
  const router = useRouter();
  const sp = useSearchParams();
  const [tab, setTab] = useQueryParam("tab", "rascunhos");
  const [q, setQ] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [newInitial, setNewInitial] = useState<{ customerId?: string; orderId?: string; type?: string }>({});
  const [campaignFor, setCampaignFor] = useState<string | null>(null);

  // ?novo=1 (&cliente=&pedido=) abre o modal de novo e-mail; ?tab=campanhas&novo=<productId> abre nova campanha
  useEffect(() => {
    const novo = sp.get("novo");
    if (!novo) return;
    if (sp.get("tab") === "campanhas") setCampaignFor(novo === "1" ? "" : novo);
    else {
      setNewInitial({ customerId: sp.get("cliente") ?? undefined, orderId: sp.get("pedido") ?? undefined, type: sp.get("tipo") ?? undefined });
      setNewOpen(true);
    }
    const next = new URLSearchParams(sp.toString());
    ["novo", "cliente", "pedido", "tipo"].forEach((k) => next.delete(k));
    router.replace(`${B}/mailx${next.toString() ? `?${next}` : ""}`, { scroll: false });
  }, [sp, router]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const [k, states] of Object.entries(TAB_STATES)) c[k] = state.emails.filter((e) => states.includes(e.state)).length;
    return c;
  }, [state.emails]);

  const list = useMemo(() => {
    const states = TAB_STATES[tab];
    if (!states) return [];
    const n = q.trim().toLowerCase();
    return state.emails
      .filter((e) => states.includes(e.state))
      .filter((e) => !n || `${e.subject} ${e.toEmail ?? ""} ${customerName(state, e.customerId)}`.toLowerCase().includes(n))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [state, tab, q]);

  const openNew = (init: { type?: string } = {}) => {
    setNewInitial(init);
    setNewOpen(true);
  };

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="E-mail"
        actions={
          <>
            <Button onClick={() => openNew()} icon={<Plus className="size-4" />}>
              Novo e-mail
            </Button>
            <Button variant="secondary" onClick={() => setCampaignFor("")} icon={<Megaphone className="size-4" />}>
              Nova campanha
            </Button>
          </>
        }
      />

      <Tabs
        className="mb-5 mt-5"
        active={tab}
        onChange={setTab}
        items={[
          { key: "rascunhos", label: "Rascunhos", count: counts.rascunhos },
          { key: "aguardando", label: "Aguardando aprovação", count: counts.aguardando },
          { key: "aprovados", label: "Aprovados", count: counts.aprovados },
          { key: "agendados", label: "Agendados", count: counts.agendados },
          { key: "enviados", label: "Envios simulados", count: counts.enviados },
          { key: "campanhas", label: "Campanhas", count: state.campaigns.length },
          { key: "modelos", label: "Modelos" },
        ]}
      />

      {TAB_STATES[tab] && (
        <Card>
          <CardHeader
            title={tab === "enviados" ? "Envios simulados" : "E-mails"}
            subtitle={tab === "enviados" ? "Envios simulados: nenhum e-mail saiu de verdade." : undefined}
            actions={
              <div className="w-full sm:w-64">
                <label htmlFor="mx-busca" className="sr-only">
                  Buscar e-mails
                </label>
                <Input id="mx-busca" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por assunto ou cliente" className="h-9" />
              </div>
            }
          />
          {list.length === 0 ? (
            <EmptyState
              icon={<Inbox className="size-5" />}
              title="Nenhum e-mail nesta etapa"
              description={tab === "rascunhos" ? "Crie um e-mail manualmente ou com a IA simulada. Vendas confirmadas também geram rascunhos de confirmação automaticamente." : "E-mails aparecem aqui conforme avançam no fluxo de aprovação."}
              action={
                tab === "rascunhos" ? (
                  <Button onClick={() => openNew()} icon={<Plus className="size-4" />}>
                    Novo e-mail
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Tipo</Th>
                  <Th>Destinatário</Th>
                  <Th>Assunto</Th>
                  <Th align="center">Versão</Th>
                  <Th>Estado</Th>
                  <Th>Natureza</Th>
                  <Th>{tab === "agendados" ? "Agendado para" : tab === "enviados" ? "Enviado em" : "Atualizado"}</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <Tr key={e.id} onClick={() => router.push(`${B}/mailx/${e.id}`)}>
                    <Td className="whitespace-nowrap">
                      <span className="flex items-center gap-1.5">
                        {EMAIL_TYPE_LABEL[e.type] ?? e.type}
                        {e.createdByAi && (
                          <Badge tone="purple" icon={<Sparkles className="size-3" />}>
                            IA
                          </Badge>
                        )}
                      </span>
                    </Td>
                    <Td>
                      <span className="block whitespace-nowrap">{customerName(state, e.customerId)}</span>
                      <span className="block text-xs text-ink-3">{e.toEmail ?? "sem e-mail"}</span>
                    </Td>
                    <Td className="min-w-[200px]">
                      <Link href={`${B}/mailx/${e.id}`} className="font-medium text-brand-700 hover:underline" onClick={(ev) => ev.stopPropagation()}>
                        {e.subject}
                      </Link>
                      {e.state === "REJEITADO" && e.rejectionReason && <span className="block text-xs text-bad">Rejeitado: {e.rejectionReason}</span>}
                    </Td>
                    <Td align="center" className="tabular">
                      v{e.version}
                    </Td>
                    <Td>
                      <EmailStateBadge state={e.state} />
                    </Td>
                    <Td>
                      <KindBadge marketing={e.marketing} />
                    </Td>
                    <Td className="whitespace-nowrap text-ink-3">{formatDateTime(tab === "agendados" ? e.scheduledAt : tab === "enviados" ? e.sentAt : e.updatedAt)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {tab === "campanhas" && <CampaignList onNew={() => setCampaignFor("")} />}
      {tab === "modelos" && <TemplatesTab onUse={(type) => openNew({ type })} />}

      <NewEmailModal open={newOpen} onClose={() => setNewOpen(false)} initial={newInitial} />
      <NewCampaignModal productId={campaignFor} onClose={() => setCampaignFor(null)} />
    </div>
  );
}

function CampaignList({ onNew }: { onNew: () => void }) {
  const { state } = useMock();
  const router = useRouter();
  return (
    <Card>
      <CardHeader title="Campanhas" subtitle="Segmentação, prévia de destinatários, aprovação e envio simulado por destinatário." actions={<Button size="sm" onClick={onNew} icon={<Plus className="size-4" />}>Nova campanha</Button>} />
      {state.campaigns.length === 0 ? (
        <EmptyState icon={<Megaphone className="size-5" />} title="Nenhuma campanha" description="Crie uma campanha, por exemplo para um produto pago e parado que apareceu no Estoque." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Campanha</Th>
              <Th>Produto</Th>
              <Th>Segmento</Th>
              <Th align="center">Versão</Th>
              <Th>Estado</Th>
              <Th align="right">Enviados</Th>
              <Th align="right">Bloqueados</Th>
            </tr>
          </thead>
          <tbody>
            {state.campaigns.map((c) => {
              const p = state.products.find((x) => x.id === c.productId);
              return (
                <Tr key={c.id} onClick={() => router.push(`${B}/mailx/campanhas/${c.id}`)}>
                  <Td className="min-w-[180px]">
                    <Link href={`${B}/mailx/campanhas/${c.id}`} className="font-medium text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                      {c.name}
                    </Link>
                    <span className="block text-xs text-ink-3">{c.subject}</span>
                  </Td>
                  <Td className="whitespace-nowrap">{p ? p.sku : "—"}</Td>
                  <Td className="min-w-[200px] text-ink-2">{segmentLabel(state, c.segment)}</Td>
                  <Td align="center">v{c.version}</Td>
                  <Td>
                    <CampaignStateBadge state={c.state} />
                  </Td>
                  <Td align="right">{c.recipients.filter((r) => r.state === "ENVIADO_SIMULADO").length}</Td>
                  <Td align="right">{c.recipients.filter((r) => r.state === "BLOQUEADO").length}</Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function TemplatesTab({ onUse }: { onUse: (type: string) => void }) {
  return (
    <div className="space-y-4">
      <Notice tone="info" title="Variáveis disponíveis">
        {"{{cliente}}, {{pedido}}, {{itens}}, {{total}}, {{status}}, {{empresa}} e {{produto}} são preenchidas a partir do cliente, do pedido e das configurações da empresa."}
      </Notice>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {TEMPLATE_ORDER.map((type) => {
          const t = EMAIL_TEMPLATES[type];
          return (
            <Card key={type} className="flex flex-col">
              <CardHeader
                title={EMAIL_TYPE_LABEL[type]}
                icon={<LayoutTemplate className="size-4" />}
                actions={<Badge tone={MARKETING_EMAIL_TYPES.has(type) ? "purple" : "neutral"} withIcon={false}>{MARKETING_EMAIL_TYPES.has(type) ? "Marketing" : "Operacional"}</Badge>}
              />
              <CardBody className="flex flex-1 flex-col gap-3">
                <p className="text-sm font-medium text-ink">{t.subject}</p>
                <p className="flex-1 whitespace-pre-wrap rounded-lg bg-canvas p-3 text-xs leading-relaxed text-ink-2">{t.body}</p>
                <Button size="sm" variant="subtle" onClick={() => onUse(type)} icon={<Mail className="size-4" />}>
                  Usar modelo
                </Button>
              </CardBody>
            </Card>
          );
        })}
        <Card className="flex flex-col opacity-70">
          <CardHeader title="Recuperação de carrinho abandonado" icon={<LayoutTemplate className="size-4" />} actions={<Badge withIcon={false}>Extensão futura</Badge>} />
          <CardBody className="flex flex-1 flex-col gap-3">
            <p className="flex-1 text-sm text-ink-3">Não faz parte do MVP: o Jett atende vendas em geral (não só e-commerce) e não há integração com carrinho de loja virtual. Previsto como extensão futura.</p>
            <Button size="sm" variant="secondary" disabled>
              Indisponível nesta versão
            </Button>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function NewCampaignModal({ productId, onClose }: { productId: string | null; onClose: () => void }) {
  const { state, run } = useMock();
  const router = useRouter();
  const open = productId !== null;
  const [form, setForm] = useState({ name: "", productId: "", subject: "", body: "", discountNote: "" });
  const inv = inventory(state);

  useEffect(() => {
    if (!open) return;
    const p = state.products.find((x) => x.id === productId);
    setForm(
      p
        ? {
            name: `${p.baseName ?? p.name} — clientes interessados`,
            productId: p.id,
            subject: `{{cliente}}, uma sugestão especial: ${p.baseName ?? p.name}`,
            body: `Olá, {{cliente}}!\n\nSeparamos o ${p.name} para quem já comprou itens parecidos com a gente. Condição especial por tempo limitado.\n\nEquipe ${state.settings.company.displayName || state.org.name}\n\nPara não receber mais ofertas, responda SAIR.`,
            discountNote: "",
          }
        : { name: "", productId: "", subject: "{{cliente}}, ", body: "Olá, {{cliente}}!\n\n", discountNote: "" },
    );
  }, [open, productId]); // eslint-disable-line react-hooks/exhaustive-deps

  const stagnant = new Set(inv.lots.filter((l) => l.flags.includes("PARADO_IDADE") || l.flags.includes("PARADO_SEM_VENDA")).map((l) => l.productId));

  const save = () => {
    const c = run(
      (d) =>
        saveCampaign(d, {
          name: form.name,
          subject: form.subject,
          body: form.body,
          discountNote: form.discountNote,
          productId: form.productId || null,
          segment: form.productId ? { type: "INTERESSE_PRODUTO", productId: form.productId } : { type: "TODOS_COM_PERMISSAO" },
        }),
      "Campanha criada como rascunho.",
    );
    if (c) {
      onClose();
      router.push(`${B}/mailx/campanhas/${c.id}`);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Nova campanha"
      description="Rascunho vinculado opcionalmente a um produto. O segmento pode ser ajustado na próxima tela; o envio exige aprovação."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save}>Criar rascunho</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nome da campanha" htmlFor="nc-nome" required>
          <Input id="nc-nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Produto relacionado" htmlFor="nc-prod" hint="Produtos marcados com • estão parados pelos critérios do inventário.">
          <Select id="nc-prod" value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>
            <option value="">Nenhum (campanha geral)</option>
            {state.products
              .filter((p) => p.active)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {stagnant.has(p.id) ? "• " : ""}
                  {p.sku} — {p.name} ({formatBRL(p.priceCents)})
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Condição comercial / desconto proposto" htmlFor="nc-desc" hint="Informativo para o aprovador; nenhum preço é alterado automaticamente.">
          <Input id="nc-desc" value={form.discountNote} onChange={(e) => setForm({ ...form, discountNote: e.target.value })} placeholder="Ex.: 10% (dentro do limite do gestor)" />
        </Field>
        <Field label="Assunto" htmlFor="nc-assunto" required>
          <Input id="nc-assunto" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        </Field>
        <Field label="Conteúdo" htmlFor="nc-corpo" required hint="Use {{cliente}} para o primeiro nome do destinatário.">
          <Textarea id="nc-corpo" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="min-h-40" />
        </Field>
      </div>
    </Modal>
  );
}
