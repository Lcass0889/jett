"use client";

import { useMailSimulated } from "@/components/shell/RealShell";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useNavRouter } from "@/components/shell/nav-progress";
import { Inbox, LayoutTemplate, Mail, Megaphone, Plus, RefreshCw, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, Modal, Notice, PageHeader, Pagination, Select, Table, Tabs, Td, Textarea, Th, Tr, StatStrip } from "@/components/ui";
import { EMAIL_TYPE_LABEL, MARKETING_EMAIL_TYPES } from "@/lib/constants";
import { EMAIL_TEMPLATES } from "@/lib/email-templates";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { CampaignStateBadge, EmailStateBadge, KindBadge, NewEmailModal, segmentLabel, type CustomerOpt, type OrderOpt, type ProductOpt, type Segment } from "./_components/shared";

type Any = any; // dados serializados do servidor
type Support = { customers: CustomerOpt[]; orders: OrderOpt[]; products: ProductOpt[]; stagnantIds: string[]; from: string; companyName: string };

const TEMPLATE_ORDER = ["CONFIRMACAO_COMPRA", "ATUALIZACAO_PEDIDO", "PESQUISA_SATISFACAO", "REATIVACAO", "OFERTA_PERSONALIZADA", "ACOMPANHAMENTO"];
const TAB_COUNT_KEYS: Record<string, string[]> = {
  rascunhos: ["RASCUNHO", "REJEITADO"],
  aguardando: ["AGUARDANDO_APROVACAO"],
  aprovados: ["APROVADO"],
  agendados: ["AGENDADO"],
  enviados: ["ENVIADO"],
};

export function MailxView(p: {
  tab: string;
  q: string;
  emails: Any;
  campaigns: Any[];
  support: Support;
  processedNow: number;
  openNew: { kind: "email" | "campanha"; productId: string; customerId?: string; orderId?: string; type?: string } | null;
}) {
  const sim = useMailSimulated();
  const router = useNavRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { run, pending } = useAction();
  const [q, setQ] = useState(p.q);
  const [newOpen, setNewOpen] = useState(false);
  const [newInitial, setNewInitial] = useState<{ customerId?: string; orderId?: string; type?: string }>({});
  const [campaignFor, setCampaignFor] = useState<string | null>(null);

  const setParams = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) n.set(k, v);
      else n.delete(k);
    }
    const qs = n.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // ?novo=1 (&cliente=&pedido=&tipo=) abre novo e-mail; ?tab=campanhas&novo=<productId> abre nova campanha
  useEffect(() => {
    if (!p.openNew) return;
    if (p.openNew.kind === "campanha") setCampaignFor(p.openNew.productId);
    else {
      setNewInitial({ customerId: p.openNew.customerId, orderId: p.openNew.orderId, type: p.openNew.type });
      setNewOpen(true);
    }
    const n = new URLSearchParams(sp.toString());
    ["novo", "cliente", "pedido", "tipo"].forEach((k) => n.delete(k));
    router.replace(n.toString() ? `${pathname}?${n}` : pathname, { scroll: false });
  }, [p.openNew]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setTimeout(() => {
      if (q !== p.q) setParams({ q: q.trim() || null, page: null });
    }, 350);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = p.emails.counts as Record<string, number>;
  const tabCount = (k: string) => TAB_COUNT_KEYS[k].reduce((a, s) => a + (counts[s] ?? 0), 0);
  const isList = !!TAB_COUNT_KEYS[p.tab];
  const openNew = (init: { type?: string } = {}) => {
    setNewInitial(init);
    setNewOpen(true);
  };

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="MailX"
        subtitle={sim ? "Escreva, revise e aprove e-mails para clientes. Os envios estão em modo de simulação: nada sai para a caixa de entrada de ninguém." : "Escreva, revise e aprove e-mails para clientes. Nada é enviado sem aprovação."}
        actions={
          <>
            <Button onClick={() => openNew()} icon={<Plus className="size-4" />}>
              Novo e-mail
            </Button>
            <Button variant="secondary" onClick={() => setCampaignFor("")} icon={<Megaphone className="size-4" />}>
              Nova campanha
            </Button>
            <Button
              variant="ghost"
              loading={pending}
              onClick={() => run(() => api<{ processed: number; failed: { message?: string }[] }>("/api/mailx/process", { body: {} }), (r) => `Fila processada: ${r.processed} envio(s)${sim ? " simulado(s)" : ""}${r.failed.length ? `, ${r.failed.length} bloqueado(s)` : ""}.`)}
              icon={<RefreshCw className="size-4" />}
            >
              Processar fila agendada
            </Button>
          </>
        }
      />

      {p.processedNow > 0 && (
        <Notice tone="info" className="mb-4">
          {p.processedNow} envio(s) agendado(s) vencido(s) foram processados agora{sim ? " em modo simulado" : ""}.
        </Notice>
      )}

      <StatStrip
        items={[
          { label: "Rascunhos", value: tabCount("rascunhos") },
          { label: "Aguardando aprovação", value: tabCount("aguardando"), tone: tabCount("aguardando") ? "warning" : "neutral" },
          { label: "Aprovados", value: tabCount("aprovados") },
          { label: "Agendados", value: tabCount("agendados") },
          { label: sim ? "Envios simulados" : "Enviados", value: tabCount("enviados"), tone: "success" },
          { label: "Bloqueados", value: p.emails.blocked, hint: "Sem permissão de marketing ou sem e-mail", tone: p.emails.blocked ? "danger" : "neutral" },
        ]}
      />
      <p className="mt-2 text-xs text-ink-3">Não medimos abertura nem cliques (sem rastreamento nos e-mails). Os números acima contam e-mails individuais; os envios de campanha ficam na aba Campanhas.</p>

      <Tabs
        className="mb-5 mt-5"
        active={p.tab}
        onChange={(k) => setParams({ tab: k === "rascunhos" ? null : k, page: null, q: null })}
        items={[
          { key: "rascunhos", label: "Rascunhos", count: tabCount("rascunhos") },
          { key: "aguardando", label: "Aguardando aprovação", count: tabCount("aguardando") },
          { key: "aprovados", label: "Aprovados", count: tabCount("aprovados") },
          { key: "agendados", label: "Agendados", count: tabCount("agendados") },
          { key: "enviados", label: sim ? "Envios simulados" : "Enviados", count: tabCount("enviados") },
          { key: "campanhas", label: "Campanhas", count: p.campaigns.length },
          { key: "modelos", label: "Modelos" },
        ]}
      />

      {isList && (
        <Card>
          <CardHeader
            title={p.tab === "enviados" ? (sim ? "Envios simulados" : "Enviados") : "E-mails"}
            subtitle={p.tab === "enviados" ? (sim ? "Registrados como simulados — nenhum e-mail real foi entregue." : "E-mails que saíram do sistema.") : "Clique para revisar, editar e avançar o fluxo."}
            actions={
              <div className="w-full sm:w-64">
                <label htmlFor="mx-busca" className="sr-only">
                  Buscar e-mails
                </label>
                <Input id="mx-busca" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por assunto ou cliente" className="h-9" />
              </div>
            }
          />
          {p.emails.items.length === 0 ? (
            <EmptyState
              icon={<Inbox className="size-5" />}
              title="Nenhum e-mail nesta etapa"
              description={p.tab === "rascunhos" ? "Crie um e-mail manualmente ou a partir de um modelo. Vendas confirmadas e pedidos concluídos também geram rascunhos automaticamente." : "E-mails aparecem aqui conforme avançam no fluxo de aprovação."}
              action={
                p.tab === "rascunhos" ? (
                  <Button onClick={() => openNew()} icon={<Plus className="size-4" />}>
                    Novo e-mail
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>Tipo</Th>
                    <Th>Destinatário</Th>
                    <Th>Assunto</Th>
                    <Th align="center">Versão</Th>
                    <Th>Estado</Th>
                    <Th>Natureza</Th>
                    <Th>{p.tab === "agendados" ? "Agendado para" : p.tab === "enviados" ? "Enviado em" : "Atualizado"}</Th>
                  </tr>
                </thead>
                <tbody>
                  {(p.emails.items as Any[]).map((e) => (
                    <Tr key={e.id} onClick={() => router.push(`/mailx/${e.id}`)}>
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
                        <span className="block whitespace-nowrap">{e.customer?.name ?? "—"}</span>
                        <span className="block text-xs text-ink-3">{e.toEmail ?? "sem e-mail"}</span>
                      </Td>
                      <Td className="min-w-[200px]">
                        <Link href={`/mailx/${e.id}`} className="font-medium text-brand-700 hover:underline" onClick={(ev) => ev.stopPropagation()}>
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
                      <Td className="whitespace-nowrap text-ink-3">{formatDateTime(p.tab === "agendados" ? e.scheduledAt : p.tab === "enviados" ? e.sentAt ?? e.updatedAt : e.updatedAt)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={p.emails.page} pageSize={p.emails.pageSize} total={p.emails.total} onPage={(n) => setParams({ page: n > 1 ? String(n) : null })} />
            </>
          )}
        </Card>
      )}

      {p.tab === "campanhas" && <CampaignList campaigns={p.campaigns} products={p.support.products} onNew={() => setCampaignFor("")} />}
      {p.tab === "modelos" && <TemplatesTab onUse={(type) => openNew({ type })} />}

      <NewEmailModal open={newOpen} onClose={() => setNewOpen(false)} initial={newInitial} customers={p.support.customers} orders={p.support.orders} />
      <NewCampaignModal productId={campaignFor} onClose={() => setCampaignFor(null)} support={p.support} />
    </div>
  );
}

function CampaignList({ campaigns, products, onNew }: { campaigns: Any[]; products: ProductOpt[]; onNew: () => void }) {
  const router = useNavRouter();
  const sim = useMailSimulated();
  return (
    <Card>
      <CardHeader
        title="Campanhas"
        subtitle={sim ? "Segmentação, prévia de destinatários, aprovação e envio simulado por destinatário." : "Segmentação, prévia de destinatários, aprovação e envio por destinatário."}
        actions={
          <Button size="sm" onClick={onNew} icon={<Plus className="size-4" />}>
            Nova campanha
          </Button>
        }
      />
      {campaigns.length === 0 ? (
        <EmptyState icon={<Megaphone className="size-5" />} title="Nenhuma campanha" description="Crie uma campanha — por exemplo, para um produto pago e parado identificado no Inventário inteligente." />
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
              <Th align="right">Vendas atribuídas</Th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((c) => {
              const prod = products.find((x) => x.id === c.relatedProductId);
              return (
                <Tr key={c.id} onClick={() => router.push(`/mailx/campanhas/${c.id}`)}>
                  <Td className="min-w-[180px]">
                    <Link href={`/mailx/campanhas/${c.id}`} className="font-medium text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                      {c.name}
                    </Link>
                    <span className="block text-xs text-ink-3">{c.subject}</span>
                  </Td>
                  <Td className="whitespace-nowrap">{prod ? prod.sku : "—"}</Td>
                  <Td className="min-w-[200px] text-ink-2">{segmentLabel(products, c.segment as Segment)}</Td>
                  <Td align="center">v{c.version}</Td>
                  <Td>
                    <CampaignStateBadge state={c.state} />
                  </Td>
                  <Td align="right">{c.sentCount}</Td>
                  <Td align="right">{c.blockedCount}</Td>
                  <Td align="right">{c.attributedCount}</Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <CardBody className="border-t border-line-2 py-3 text-xs text-ink-3">Vendas atribuídas: informadas pelo vendedor no registro da venda, sem presumir causalidade.</CardBody>
    </Card>
  );
}

function TemplatesTab({ onUse }: { onUse: (type: string) => void }) {
  return (
    <div className="space-y-4">
      <Notice tone="info" title="Variáveis disponíveis">
        {"{{cliente}}, {{pedido}}, {{itens}}, {{total}}, {{status}}, {{empresa}} e {{produto}} são preenchidas no servidor a partir do cliente, do pedido e das configurações da empresa."}
      </Notice>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {TEMPLATE_ORDER.map((type) => {
          const t = EMAIL_TEMPLATES[type];
          return (
            <Card key={type} className="flex flex-col">
              <CardHeader
                title={t.name}
                icon={<LayoutTemplate className="size-4" />}
                actions={
                  <Badge tone={MARKETING_EMAIL_TYPES.has(type) ? "purple" : "neutral"} withIcon={false}>
                    {MARKETING_EMAIL_TYPES.has(type) ? "Marketing" : "Operacional"}
                  </Badge>
                }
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

function NewCampaignModal({ productId, onClose, support }: { productId: string | null; onClose: () => void; support: Support }) {
  const router = useNavRouter();
  const { run, pending } = useAction();
  const open = productId !== null;
  const [form, setForm] = useState({ name: "", productId: "", subject: "", body: "", discountNote: "" });
  const stagnant = new Set(support.stagnantIds);

  useEffect(() => {
    if (!open) return;
    const prod = support.products.find((x) => x.id === productId);
    setForm(
      prod
        ? {
            name: `${prod.baseName ?? prod.name} — clientes interessados`,
            productId: prod.id,
            subject: `{{cliente}}, uma sugestão especial: ${prod.baseName ?? prod.name}`,
            body: `Olá, {{cliente}}!\n\nSeparamos o ${prod.name} para quem já comprou itens parecidos com a gente. Condição especial por tempo limitado.\n\nEquipe ${support.companyName}\n\nPara não receber mais ofertas, responda SAIR.`,
            discountNote: "",
          }
        : { name: "", productId: "", subject: "{{cliente}}, ", body: "Olá, {{cliente}}!\n\n", discountNote: "" },
    );
  }, [open, productId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const r = await run(
      () =>
        api<{ id: string }>("/api/campaigns", {
          body: {
            name: form.name,
            relatedProductId: form.productId || null,
            segment: form.productId ? { type: "INTERESSE_PRODUTO", productId: form.productId } : { type: "TODOS_COM_PERMISSAO" },
            subject: form.subject,
            body: form.body,
            discountNote: form.discountNote || null,
          },
        }),
      "Campanha criada como rascunho.",
      { refresh: false },
    );
    if (r) {
      onClose();
      router.push(`/mailx/campanhas/${r.id}`);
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
          <Button onClick={save} loading={pending}>
            Criar rascunho
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nome da campanha" htmlFor="nc-nome" required>
          <Input id="nc-nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Produto relacionado" htmlFor="nc-prod" hint={support.stagnantIds.length ? "Produtos marcados com • estão parados pelos critérios do inventário." : undefined}>
          <Select id="nc-prod" value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>
            <option value="">Nenhum (campanha geral)</option>
            {support.products
              .filter((x) => x.active)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {stagnant.has(x.id) ? "• " : ""}
                  {x.sku} — {x.name} ({formatBRL(x.priceCents)})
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
