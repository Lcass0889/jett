"use client";

import { useMemo, useState } from "react";
import { BookOpen, Building2, Check, Lock, MessageCircleQuestion, Pencil, Plus, Save, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { B } from "@/mockup/base";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Field, Input, Modal, Notice, Select, Table, Td, Textarea, Th, Tr, useToast, type Tone } from "@/components/ui";
import { APPROVAL_STATE_LABEL, APPROVAL_TYPE_LABEL, ROLES, ROLE_LABEL, type Role } from "@/lib/constants";
import { DEFAULT_RULES } from "@/lib/rules";
import { formatBRL, parseBRL } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { can, me, reviewApproval } from "@/mockup/logic";
import { closeGap, saveKnowledge, saveRules, toggleKnowledge, updateCompany, updateInventorySettings } from "@/mockup/extra-atendimento";
import type { MApproval } from "@/mockup/types";
import { TeamSection } from "./real-tabs";

function ReadOnlyNotice({ text }: { text: string }) {
  return (
    <Notice tone="info" title="Somente leitura para o seu perfil" className="mb-4">
      {text} Troque de perfil no menu do usuário para demonstrar as permissões.
    </Notice>
  );
}

// ------------------------------------------------------------------ Empresa

export function CompanyTab() {
  const { state, run } = useMock();
  const [f, setF] = useState(state.settings.company);
  const editable = can(state, "settings:write");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Card>
      <CardHeader title="Informações da empresa" subtitle="Usadas pela IA nas respostas e nos modelos do MailX" icon={<Building2 className="size-4" />} />
      <CardBody>
        {!editable && <ReadOnlyNotice text="Gestores e administradores editam as informações da empresa." />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome de exibição" htmlFor="co-nome" required>
            <Input id="co-nome" value={f.displayName} onChange={set("displayName")} disabled={!editable} />
          </Field>
          <Field label="Segmento" htmlFor="co-seg">
            <Input id="co-seg" value={f.segment} onChange={set("segment")} disabled={!editable} />
          </Field>
          <Field label="E-mail de contato" htmlFor="co-email">
            <Input id="co-email" type="email" value={f.email} onChange={set("email")} disabled={!editable} />
          </Field>
          <Field label="Telefone" htmlFor="co-tel">
            <Input id="co-tel" value={f.phone} onChange={set("phone")} disabled={!editable} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Horário de atendimento" htmlFor="co-hor" hint="A IA usa este texto ao responder perguntas sobre horário.">
              <Input id="co-hor" value={f.businessHours} onChange={set("businessHours")} disabled={!editable} />
            </Field>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line-2 pt-4">
          <p className="text-xs text-ink-3">
            Organização: {state.org.name} · fuso {state.org.timezone} · modo {state.org.dataMode === "DEMO" ? "demonstração (dados fictícios)" : state.org.dataMode}
          </p>
          {editable && (
            <Button icon={<Save className="size-4" />} onClick={() => run((d) => updateCompany(d, f), "Informações da empresa salvas.")}>
              Salvar
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ Regras

export function RulesTab() {
  const { state, run } = useMock();
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...state.rules }));
  const isAdmin = can(state, "rules:write");
  const dirty = Object.keys(DEFAULT_RULES).some((k) => (values[k] ?? "") !== (state.rules[k] ?? ""));
  const groups: [string, string[]][] = [
    ["Comportamento da IA", Object.keys(DEFAULT_RULES).filter((k) => k.startsWith("ai."))],
    ["Políticas comerciais", Object.keys(DEFAULT_RULES).filter((k) => !k.startsWith("ai."))],
  ];
  return (
    <div className="space-y-5">
      {!isAdmin && (
        <Notice tone="warning" title="Somente administradores alteram regras da IA" className="">
          Seu perfil ({ROLE_LABEL[me(state).role]}) pode consultar as regras, mas o backend rejeita alterações. Troque para a administradora no menu do perfil para editar.
        </Notice>
      )}
      {groups.map(([title, keys]) => (
        <Card key={title}>
          <CardHeader title={title} icon={title.startsWith("Comp") ? <ShieldCheck className="size-4" /> : <SlidersHorizontal className="size-4" />} />
          <div className="divide-y divide-line-2">
            {keys.map((k) => {
              const def = DEFAULT_RULES[k];
              const v = values[k] ?? def.value;
              return (
                <div key={k} className="grid gap-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,360px)] md:items-center">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">{def.label}</p>
                    <p className="text-xs text-ink-3">{def.help}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-3">{k}</p>
                  </div>
                  {def.kind === "booleano" ? (
                    <label className="flex items-center gap-2 text-sm text-ink-2">
                      <input
                        type="checkbox"
                        role="switch"
                        className="size-4 accent-[var(--color-brand)]"
                        checked={v === "true"}
                        disabled={!isAdmin}
                        onChange={(e) => setValues({ ...values, [k]: e.target.checked ? "true" : "false" })}
                        aria-label={def.label}
                      />
                      {v === "true" ? "Permitido" : "Não permitido"}
                    </label>
                  ) : (
                    <Input
                      aria-label={def.label}
                      value={v}
                      disabled={!isAdmin}
                      type={def.kind === "texto" ? "text" : "number"}
                      min={def.kind === "percentual" ? 0 : undefined}
                      max={def.kind === "percentual" ? 50 : undefined}
                      onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      ))}
      {isAdmin && (
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={!dirty} onClick={() => setValues({ ...state.rules })}>
            Descartar
          </Button>
          <Button icon={<Save className="size-4" />} disabled={!dirty} onClick={() => run((d) => saveRules(d, values), (n) => `${n} regra(s) atualizada(s) e auditada(s).`)}>
            Salvar regras
          </Button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Base de conhecimento

type KForm = { id?: string; title: string; content: string; keywords: string; active: boolean; /** pergunta sem resposta que esta entrada resolve */ gapId?: string; question?: string };

/** Palavras da pergunta que viram palavras-chave sugeridas (sem as curtas e as comuns). */
const STOP = new Set(["voces", "vocês", "qual", "quais", "como", "para", "pode", "posso", "tem", "uma", "um", "que", "com", "sobre", "minha", "meu", "aceita", "aceitam"]);
const suggestKeywords = (q: string) =>
  [...new Set(q.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)))].slice(0, 6).join(", ");

export function KnowledgeTab() {
  const { state, run } = useMock();
  const editable = can(state, "knowledge:write");
  const [form, setForm] = useState<KForm | null>(null);
  const [q, setQ] = useState("");
  const rows = state.knowledge.filter((k) => !q || `${k.title} ${k.keywords} ${k.content}`.toLowerCase().includes(q.toLowerCase()));
  const gaps = (state.gaps ?? []).filter((g) => g.status === "ABERTA");
  return (
    <>
    <Card className="mb-5">
      <CardHeader
        title="Perguntas que a IA não soube responder"
        subtitle={gaps.length ? "Cadastre a resposta e a IA passa a usá-la na próxima pergunta parecida." : undefined}
        icon={<MessageCircleQuestion className="size-4" />}
        actions={gaps.length ? <Badge tone="warning">{gaps.length === 1 ? "1 pendente" : `${gaps.length} pendentes`}</Badge> : undefined}
      />
      {gaps.length === 0 ? (
        <CardBody className="pt-0">
          <p className="text-sm text-ink-3">Nenhuma pergunta sem resposta. Quando a IA não encontrar a informação, ela encaminha o cliente para a equipe e a pergunta aparece aqui.</p>
        </CardBody>
      ) : (
        <ul className="divide-y divide-line-2">
          {gaps.map((g) => (
            <li key={g.id} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">“{g.question}”</p>
                <p className="mt-0.5 text-xs text-ink-3">
                  {formatDateTime(g.at)} ·{" "}
                  <Link href={`${B}/atendimento?c=${g.conversationId}`} className="text-brand-700 hover:underline">
                    Ver conversa
                  </Link>
                </p>
              </div>
              {editable && (
                <div className="flex shrink-0 gap-1.5">
                  <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ title: g.question.slice(0, 80), content: "", keywords: suggestKeywords(g.question), active: true, gapId: g.id, question: g.question })}>
                    Cadastrar resposta
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => run((d) => closeGap(d, g.id, "IGNORADA"), "Pergunta ignorada.")}>
                    Ignorar
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
    <Card>
      <CardHeader
        title="Base de conhecimento"
        subtitle="Consultada pela IA por palavras-chave. Entradas inativas não são usadas nas respostas."
        icon={<BookOpen className="size-4" />}
        actions={
          <>
            <Input aria-label="Buscar na base" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-44" />
            {editable && (
              <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ title: "", content: "", keywords: "", active: true })}>
                Nova entrada
              </Button>
            )}
          </>
        }
      />
      {!editable && (
        <CardBody className="pb-0">
          <ReadOnlyNotice text="Gestores e administradores editam a base de conhecimento." />
        </CardBody>
      )}
      <div className="divide-y divide-line-2">
        {rows.length === 0 && <EmptyState title="Nenhuma entrada encontrada" />}
        {rows.map((k) => (
          <div key={k.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium text-ink">{k.title}</p>
                <Badge tone={k.active ? "success" : "neutral"}>{k.active ? "Ativa" : "Inativa"}</Badge>
              </div>
              <p className="mt-1 text-sm text-ink-2">{k.content}</p>
              <p className="mt-1 text-xs text-ink-3">
                Palavras-chave: {k.keywords || "—"} · atualizada em {formatDateTime(k.updatedAt)}
              </p>
            </div>
            {editable && (
              <div className="flex shrink-0 gap-1.5">
                <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setForm({ id: k.id, title: k.title, content: k.content, keywords: k.keywords, active: k.active })}>
                  Editar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => run((d) => toggleKnowledge(d, k.id), k.active ? "Entrada desativada." : "Entrada ativada.")}>
                  {k.active ? "Desativar" : "Ativar"}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? "Editar entrada" : "Nova entrada"}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setForm(null)}>
              Cancelar
            </Button>
            <Button
              icon={<Save className="size-4" />}
              onClick={() => {
                if (
                  form &&
                  run((d) => {
                    const k = saveKnowledge(d, form);
                    if (form.gapId) closeGap(d, form.gapId, "RESOLVIDA");
                    return k;
                  }, form.gapId ? "Resposta cadastrada. A IA já pode usá-la." : "Entrada salva.")
                )
                  setForm(null);
              }}
            >
              Salvar
            </Button>
          </>
        }
      >
        {form && (
          <div className="space-y-4">
            {form.question && (
              <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-ink-2">
                Pergunta do cliente: <strong className="font-semibold text-ink">“{form.question}”</strong>
              </p>
            )}
            <Field label="Título" htmlFor="kb-t" required>
              <Input id="kb-t" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Conteúdo" htmlFor="kb-c" required hint="Texto usado literalmente pela IA ao responder. Não inclua dados pessoais ou internos.">
              <Textarea id="kb-c" rows={5} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
            </Field>
            <Field label="Palavras-chave" htmlFor="kb-k" hint="Separadas por vírgula.">
              <Input id="kb-k" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
            </Field>
            <Checkbox label="Entrada ativa" checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
          </div>
        )}
      </Modal>
    </Card>
    </>
  );
}

// ------------------------------------------------------------------ Aprovações

const STATE_TONE: Record<MApproval["state"], Tone> = { PENDENTE: "warning", APROVADA: "info", REJEITADA: "neutral", EXECUTADA: "success", FALHOU: "danger" };

/** Itens criados pelos agentes: texto editável e nome da ação de aprovar. */
const LAB_TEXT_TYPES = ["RESPOSTA_RASCUNHO", "OFERTA_PARADO"];
function approveLabel(a: MApproval) {
  if (a.actionType === "RESPOSTA_RASCUNHO") return "Aprovar e publicar";
  if (a.actionType === "RASCUNHO_FORNECEDOR") return "Arquivar"; // item antigo: o agente de Fornecedores foi removido
  if (a.actionType === "PROMOCAO_ESTOQUE") return "Aprovar promoção";
  if (a.actionType === "OFERTA_PARADO") return "Aprovar e enviar";
  if (typeof a.payload.labId === "string") return "Concluir";
  return "Aprovar";
}

export function ApprovalsTab() {
  const { state, run } = useMock();
  const [filter, setFilter] = useQueryParam("aprov", "pendentes");
  const [decision, setDecision] = useState<{ a: MApproval; approve: boolean } | null>(null);
  const [note, setNote] = useState("");
  const toast = useToast();
  const reviewer = can(state, "approvals:review");
  const rows = state.approvals.filter((a) => filter === "todas" || a.state === "PENDENTE");
  return (
    <Card>
      <CardHeader
        title="Solicitações de aprovação"
        subtitle="Registra solicitante, aprovador, data, estado, versão e resultado. Ao aprovar, as condições atuais são revalidadas antes de executar."
        icon={<ShieldCheck className="size-4" />}
        actions={
          <Select aria-label="Filtro" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-8 w-40">
            <option value="pendentes">Pendentes</option>
            <option value="todas">Todas</option>
          </Select>
        }
      />
      {!reviewer && (
        <CardBody className="pb-0">
          <ReadOnlyNotice text="Somente gestores e administradores aprovam ou rejeitam solicitações." />
        </CardBody>
      )}
      <Table>
        <thead>
          <tr>
            <Th>Tipo</Th>
            <Th>Solicitação</Th>
            <Th>Solicitante</Th>
            <Th>Estado</Th>
            <Th>Revisão / resultado</Th>
            <Th align="right">Ações</Th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <Td colSpan={6}>
                <EmptyState title={filter === "todas" ? "Nenhuma solicitação registrada" : "Nenhuma aprovação pendente"} />
              </Td>
            </tr>
          )}
          {rows.map((a) => (
            <Tr key={a.id}>
              <Td className="whitespace-nowrap font-medium">{APPROVAL_TYPE_LABEL[a.actionType] ?? a.actionType}</Td>
              <Td className="min-w-[240px]">
                <p className="text-ink">{a.summary}</p>
                <p className="text-xs text-ink-3">
                  Motivo: {a.reason} · versão {a.version}
                </p>
                {typeof a.payload.text === "string" && a.state === "PENDENTE" && (
                  <p className="mt-1 line-clamp-2 rounded-md bg-canvas px-2 py-1 text-xs text-ink-2">“{a.payload.text}”</p>
                )}
                {typeof a.payload.labId === "string" && (
                  <Link href={`${B}/agentes?tab=laboratorio&c=${a.payload.labId}`} className="mt-1 inline-block text-xs font-medium text-brand-700 hover:underline">
                    Abrir conversa no Laboratório
                  </Link>
                )}
              </Td>
              <Td className="whitespace-nowrap">
                {a.requestedByType === "AI" ? <Badge tone="purple" withIcon={false}>IA (simulada)</Badge> : a.requestedBy}
                <p className="text-xs text-ink-3">{formatDateTime(a.createdAt)}</p>
              </Td>
              <Td>
                <Badge tone={STATE_TONE[a.state]}>{APPROVAL_STATE_LABEL[a.state]}</Badge>
              </Td>
              <Td className="min-w-[200px] text-xs text-ink-2">
                {a.reviewedBy ? (
                  <>
                    {a.reviewedBy} · {formatDateTime(a.reviewedAt)}
                  </>
                ) : (
                  "—"
                )}
                {a.result && <p className="mt-0.5 text-ink-3">{a.result}</p>}
              </Td>
              <Td align="right">
                {a.state === "PENDENTE" && reviewer ? (
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" icon={<Check className="size-3.5" />} onClick={() => (setNote(LAB_TEXT_TYPES.includes(a.actionType) ? String(a.payload.text ?? "") : ""), setDecision({ a, approve: true }))}>
                      {approveLabel(a)}
                    </Button>
                    <Button size="sm" variant="secondary" icon={<X className="size-3.5" />} onClick={() => (setNote(""), setDecision({ a, approve: false }))}>
                      Rejeitar
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-ink-3">{a.state === "PENDENTE" ? <Lock className="ml-auto size-4" aria-label="Sem permissão" /> : "—"}</span>
                )}
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      <Modal
        open={!!decision}
        onClose={() => setDecision(null)}
        title={decision ? (decision.approve ? approveLabel(decision.a) : "Rejeitar solicitação") : ""}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecision(null)}>
              Voltar
            </Button>
            <Button
              variant={decision?.approve ? "primary" : "danger"}
              onClick={() => {
                if (!decision) return;
                const r = run(
                  (d) => {
                    reviewApproval(d, decision.a.id, decision.approve, note || undefined);
                    return d.approvals.find((x) => x.id === decision.a.id)?.state ?? "";
                  },
                  (st) => (st === "FALHOU" ? null : decision.approve ? "Solicitação aprovada e executada." : "Solicitação rejeitada — nenhuma ação executada."),
                );
                if (r === "FALHOU") toast("Aprovação registrada, mas a ação não foi executada: as condições mudaram (veja o resultado).", "warning");
                setDecision(null);
              }}
            >
              {decision?.approve ? (approveLabel(decision.a) === "Aprovar" ? "Aprovar e executar" : approveLabel(decision.a)) : "Rejeitar"}
            </Button>
          </>
        }
      >
        {decision && (
          <div className="space-y-3 text-sm">
            <p className="text-ink-2">{decision.a.summary}</p>
            {decision.approve && decision.a.actionType === "RESPOSTA_RASCUNHO" ? (
              <Notice tone="info">O texto abaixo vai para o cliente na conversa de teste. Se você editar, a mensagem aparece como “Corrigida” e o texto original do agente fica guardado.</Notice>
            ) : decision.approve && decision.a.actionType === "RASCUNHO_FORNECEDOR" ? (
              <Notice tone="neutral">Item antigo de um agente que foi removido. O Jett não trabalha mais com fornecedores: arquivar só fecha o item, nada é enviado.</Notice>
            ) : decision.approve && decision.a.actionType === "PROMOCAO_ESTOQUE" ? (
              <Notice tone="info">Aprovar muda o preço no Jett e na loja virtual até a data de fim. Depois, o preço original volta sozinho.</Notice>
            ) : decision.approve && decision.a.actionType === "OFERTA_PARADO" ? (
              <Notice tone="info">A mensagem vai só para os clientes que aceitaram receber novidades, com a opção de sair no final.</Notice>
            ) : decision.approve && typeof decision.a.payload.labId === "string" ? (
              <Notice tone="info">Concluir registra a decisão. Se você escrever uma resposta, ela entra na conversa como mensagem da equipe. O sistema nunca faz reembolso nem concede desconto.</Notice>
            ) : decision.approve ? (
              <Notice tone="info">Antes de executar, o sistema revalida permissões e condições atuais (ex.: pedido ainda em rascunho, limite de desconto do aprovador). Se mudaram, a solicitação fica como “não executada”.</Notice>
            ) : decision.a.actionType === "RESPOSTA_RASCUNHO" ? (
              <Notice tone="neutral">A resposta fica marcada como “não enviada” e a conversa passa para a equipe.</Notice>
            ) : (
              <Notice tone="neutral">A rejeição é auditada e não executa nenhuma ação comercial.</Notice>
            )}
            <Field
              label={
                !decision.approve
                  ? "Motivo da rejeição"
                  : decision.a.actionType === "RESPOSTA_RASCUNHO"
                    ? "Texto que será publicado (pode editar)"
                    : decision.a.actionType === "OFERTA_PARADO"
                        ? "Texto para os clientes (pode editar)"
                      : typeof decision.a.payload.labId === "string"
                        ? "Resposta ao cliente (opcional)"
                        : "Observação (opcional)"
              }
              htmlFor="apr-note"
            >
              <Textarea id="apr-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        )}
      </Modal>
    </Card>
  );
}

// ------------------------------------------------------------------ Usuários

const MATRIX: [string, Role[]][] = [
  ["Configurar organização, usuários e regras da IA", ["ADMIN"]],
  ["Editar dados da empresa, parâmetros e base de conhecimento", ["ADMIN", "GESTOR"]],
  ["Aprovar descontos, devoluções, e-mails e campanhas", ["ADMIN", "GESTOR"]],
  ["Ver custos, compras, pagamentos e capital imobilizado", ["ADMIN", "GESTOR"]],
  ["Cadastrar produtos, compras, ajustes e transferências", ["ADMIN", "GESTOR"]],
  ["Cancelar venda confirmada", ["ADMIN", "GESTOR"]],
  ["Atender clientes, registrar vendas e recebimentos", ["ADMIN", "GESTOR", "OPERADOR"]],
  ["Criar rascunhos de e-mail, tarefas e solicitações", ["ADMIN", "GESTOR", "OPERADOR"]],
  ["Consultar estoque (sem custos) e clientes", ["ADMIN", "GESTOR", "OPERADOR"]],
];

export function UsersTab() {
  return (
    <div className="space-y-5">
      <TeamSection />
      <Card>
        <CardHeader title="Matriz de permissões" subtitle="Aplicada em cada ação (no MVP, pelo backend a partir da sessão)" icon={<ShieldCheck className="size-4" />} />
        <Table>
          <thead>
            <tr>
              <Th>Capacidade</Th>
              {ROLES.map((r) => (
                <Th key={r} align="center">
                  {ROLE_LABEL[r]}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MATRIX.map(([cap, roles]) => (
              <Tr key={cap}>
                <Td>{cap}</Td>
                {ROLES.map((r) => (
                  <Td key={r} align="center">
                    {roles.includes(r) ? (
                      <span className="inline-flex items-center gap-1 text-ok">
                        <Check className="size-4" aria-hidden /> <span className="text-xs">Sim</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-ink-3">
                        <X className="size-4" aria-hidden /> <span className="text-xs">Não</span>
                      </span>
                    )}
                  </Td>
                ))}
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ Parâmetros (inventário + CRM)

export function InventoryParamsTab() {
  const { state, run } = useMock();
  const editable = can(state, "settings:write");
  const [inv, setInv] = useState(state.settings.inventory);
  const [crm, setCrm] = useState(state.settings.crm);
  const [ref, setRef] = useState(state.settings.referenceDate ?? "");
  const [highValue, setHighValue] = useState((state.settings.inventory.highValueLotCents / 100).toFixed(2).replace(".", ","));
  const [vip, setVip] = useState((state.settings.crm.vipMinTotalCents / 100).toFixed(2).replace(".", ","));
  const num = (v: string) => (v === "" ? NaN : Number(v));
  const intField = (label: string, id: string, value: number, onChange: (n: number) => void, hint?: string) => (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input id={id} type="number" min={0} value={Number.isNaN(value) ? "" : value} disabled={!editable} onChange={(e) => onChange(num(e.target.value))} />
    </Field>
  );
  const save = () =>
    run((d) => {
      const hv = parseBRL(highValue);
      const vp = parseBRL(vip);
      updateInventorySettings(d, { ...inv, highValueLotCents: hv ?? -1 }, { ...crm, vipMinTotalCents: vp ?? -1 }, ref || null);
    }, "Parâmetros salvos. Indicadores recalculados.");
  return (
    <div className="space-y-5">
      {!editable && <ReadOnlyNotice text="Gestores e administradores alteram parâmetros." />}
      <Card>
        <CardHeader title="Inventário inteligente" subtitle="Critérios do motor determinístico (estoque parado, giro e fila de prioridades)" icon={<SlidersHorizontal className="size-4" />} />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Janela de vendas" htmlFor="p-jan" hint="Usada em velocidade, cobertura e giro.">
            <Select id="p-jan" value={inv.salesWindowDays} disabled={!editable} onChange={(e) => setInv({ ...inv, salesWindowDays: Number(e.target.value) })}>
              {[30, 60, 90].map((n) => (
                <option key={n} value={n}>
                  {n} dias
                </option>
              ))}
            </Select>
          </Field>
          {intField("Lote parado acima de (dias)", "p-idade", inv.stagnantAgeDays, (n) => setInv({ ...inv, stagnantAgeDays: n }))}
          {intField("SKU sem venda há (dias)", "p-sv", inv.noSaleDays, (n) => setInv({ ...inv, noSaleDays: n }))}
          {intField("Excesso de cobertura acima de (dias)", "p-cob", inv.excessCoverageDays, (n) => setInv({ ...inv, excessCoverageDays: n }))}
          <Field label="Lote de alto valor a partir de (R$)" htmlFor="p-alto">
            <Input id="p-alto" inputMode="decimal" value={highValue} disabled={!editable} onChange={(e) => setHighValue(e.target.value)} />
          </Field>
          {intField("Parcela próxima em até (dias)", "p-venc", inv.dueSoonDays, (n) => setInv({ ...inv, dueSoonDays: n }))}
          <Field label="Data de referência dos cálculos" htmlFor="p-ref" hint={`Vazio = hoje no fuso da organização. Atual: ${ref ? formatDate(ref) : "hoje"}.`}>
            <div className="flex gap-2">
              <Input id="p-ref" type="date" value={ref} disabled={!editable} onChange={(e) => setRef(e.target.value)} />
              {ref && editable && (
                <Button variant="ghost" size="sm" className="h-10" onClick={() => setRef("")}>
                  Hoje
                </Button>
              )}
            </div>
          </Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Etiquetas de clientes (CRM)" subtitle="Critérios efetivamente implementados para Novo, Recorrente, Inativo e VIP (VIP também por atribuição manual)" />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {intField("Novo: cadastro há até (dias)", "c-novo", crm.newCustomerDays, (n) => setCrm({ ...crm, newCustomerDays: n }), "e no máximo 1 compra")}
          {intField("Recorrente: compras mínimas", "c-rec", crm.recurringMinOrders, (n) => setCrm({ ...crm, recurringMinOrders: n }))}
          {intField("Inativo: sem compra há mais de (dias)", "c-inat", crm.inactiveDays, (n) => setCrm({ ...crm, inactiveDays: n }))}
          <Field label="VIP: total comprado a partir de (R$)" htmlFor="c-vip" hint={`Atual: ${formatBRL(state.settings.crm.vipMinTotalCents)}`}>
            <Input id="c-vip" inputMode="decimal" value={vip} disabled={!editable} onChange={(e) => setVip(e.target.value)} />
          </Field>
        </CardBody>
      </Card>
      {editable && (
        <div className="flex justify-end">
          <Button icon={<Save className="size-4" />} onClick={save}>
            Salvar parâmetros
          </Button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Auditoria

export function AuditTab() {
  const { state } = useMock();
  const [actor, setActor] = useState("");
  const [q, setQ] = useState("");
  const allowed = can(state, "inventory:costs"); // auditoria completa: gestor/admin
  const rows = useMemo(
    () => state.audit.filter((a) => (!actor || a.actorType === actor) && (!q || `${a.action} ${a.entity} ${a.detail} ${a.actor}`.toLowerCase().includes(q.toLowerCase()))),
    [state.audit, actor, q],
  );
  if (!allowed)
    return (
      <Card>
        <CardBody>
          <EmptyState icon={<Lock className="size-5" />} title="Auditoria disponível para gestores e administradores" description="Seu perfil não tem acesso ao registro completo de ações." />
        </CardBody>
      </Card>
    );
  return (
    <Card>
      <CardHeader
        title="Auditoria"
        subtitle={`${rows.length} evento(s). Sem segredos ou dados pessoais desnecessários nos registros.`}
        actions={
          <>
            <Input aria-label="Buscar na auditoria" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-44" />
            <Select aria-label="Filtrar por origem" value={actor} onChange={(e) => setActor(e.target.value)} className="h-8 w-40">
              <option value="">Todas as origens</option>
              <option value="USER">Usuários</option>
              <option value="AI">IA</option>
              <option value="SYSTEM">Sistema</option>
              <option value="CUSTOMER">Cliente</option>
            </Select>
          </>
        }
      />
      <Table>
        <thead>
          <tr>
            <Th>Data</Th>
            <Th>Origem</Th>
            <Th>Autor</Th>
            <Th>Ação</Th>
            <Th>Entidade</Th>
            <Th>Detalhe</Th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <Td colSpan={6}>
                <EmptyState title="Nenhum evento com esses filtros" />
              </Td>
            </tr>
          )}
          {rows.slice(0, 200).map((a) => (
            <Tr key={a.id}>
              <Td className="whitespace-nowrap text-ink-3">{formatDateTime(a.at)}</Td>
              <Td>
                <Badge tone={a.actorType === "AI" ? "purple" : a.actorType === "SYSTEM" ? "info" : "neutral"} withIcon={false}>
                  {a.actorType === "AI" ? "IA" : a.actorType === "SYSTEM" ? "Sistema" : a.actorType === "CUSTOMER" ? "Cliente" : "Usuário"}
                </Badge>
              </Td>
              <Td className="whitespace-nowrap">{a.actor}</Td>
              <Td className="whitespace-nowrap font-mono text-xs">{a.action}</Td>
              <Td className="whitespace-nowrap">{a.entity}</Td>
              <Td className="min-w-[220px] text-ink-2">{a.detail}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
