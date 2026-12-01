"use client";

import { describeAction, describeEntity, describeMetadata } from "@/lib/audit-labels";
import Link from "next/link";
import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useNavRouter } from "@/components/shell/nav-progress";
import { BookOpen, Building2, CalendarDays, Check, KeyRound, Lock, MessageCircleQuestion, Pencil, Plus, Save, ShieldCheck, SlidersHorizontal, Users, X } from "lucide-react";
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, Checkbox, EmptyState, Field, Input, Modal, Notice, PageHeader, Pagination, Select, SubTabs, Table, Tabs, Td, Textarea, Th, Tr, useToast, type Tone } from "@/components/ui";
import { BillingTab } from "./BillingTab";
import { StoreTab } from "./StoreTab";
import { APPROVAL_STATE_LABEL, APPROVAL_TYPE_LABEL, PRIVACY_STATUS_LABEL, PRIVACY_TYPE_LABEL, ROLES, ROLE_LABEL, type Role } from "@/lib/constants";
import { DEFAULT_RULES } from "@/lib/rules";
import { formatBRL, parseBRL } from "@/lib/money";
import { formatDate, formatDateTime, isDateKey } from "@/lib/dates";
import { api, useAction } from "@/lib/api";

type Any = any; // dados serializados do servidor
type Perms = { settings: boolean; rules: boolean; knowledge: boolean; approvals: boolean; users: boolean; audit: boolean; privacy: boolean; inventory: boolean };

function useNav() {
  const router = useNavRouter();
  const pathname = usePathname();
  return (patch: Record<string, string | null>, reset = false) => {
    const next = reset ? new URLSearchParams() : new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
}

/**
 * Tópico aberto dentro de uma aba (?topico=…). Troca na hora, sem buscar a página de novo no servidor:
 * só atualiza o endereço para o link continuar apontando para o mesmo tópico.
 */
function useTopic<K extends string>(keys: readonly K[], fallback: K): [K, (k: string) => void] {
  const sp = useSearchParams();
  const fromUrl = sp.get("topico") ?? "";
  const [topic, setTopic] = useState<K>((keys as readonly string[]).includes(fromUrl) ? (fromUrl as K) : fallback);
  const set = (k: string) => {
    if (!(keys as readonly string[]).includes(k)) return;
    setTopic(k as K);
    const url = new URL(window.location.href);
    if (k === fallback) url.searchParams.delete("topico");
    else url.searchParams.set("topico", k);
    window.history.replaceState(window.history.state, "", url);
  };
  return [topic, set];
}

function ReadOnlyNotice({ text }: { text: string }) {
  return (
    <Notice tone="info" title="Somente leitura para o seu perfil" className="mb-4">
      {text} O backend rejeita alterações sem permissão, mesmo que a requisição seja enviada diretamente.
    </Notice>
  );
}

export function ConfigView({ tab, org, data, role, perms, matrix, filters, storeNotice }: { tab: string; org: Any; data: Any; role: Role; perms: Perms; matrix: [string, string[]][]; filters: { aprov: string; origem: string; q: string; page: number }; storeNotice: { ok: boolean; error?: string; fromSignup: boolean } }) {
  const nav = useNav();
  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        title="Configurações"
        subtitle="Dados da empresa, o que a IA pode ou não fazer, respostas prontas, aprovações pendentes e quem tem acesso a quê."
      />
      <Tabs
        className="mb-5"
        active={tab}
        onChange={(k) => nav({ tab: k === "empresa" ? null : k }, true)}
        items={[
          // em ordem alfabética
          { key: "acesso", label: "Acesso" },
          { key: "aprovacoes", label: "Aprovações" },
          { key: "auditoria", label: "Auditoria" },
          { key: "conhecimento", label: "Base de conhecimento" },
          { key: "empresa", label: "Empresa" },
          { key: "equipe", label: "Equipe" },
          { key: "loja", label: "Loja virtual" },
          { key: "parametros", label: "Parâmetros" },
          { key: "plano", label: "Plano e cobrança" },
          { key: "privacidade", label: "Privacidade (LGPD)" },
          { key: "regras", label: "Regras da IA" },
        ]}
      />
      {tab === "acesso" && <AccessTab members={data.members} matrix={matrix} />}
      {tab === "aprovacoes" && <ApprovalsTab rows={data.approvals} reviewer={perms.approvals} filter={filters.aprov} onFilter={(v) => nav({ aprov: v === "pendentes" ? null : v })} />}
      {tab === "auditoria" && (perms.audit ? <AuditTab audit={data.audit} filters={filters} nav={nav} /> : <AuditDenied />)}
      {tab === "conhecimento" && <KnowledgeTab rows={data.knowledge} gaps={data.gaps ?? []} editable={perms.knowledge} />}
      {tab === "empresa" && <CompanyTab org={org} editable={perms.settings} />}
      {tab === "equipe" && <TeamTab members={data.members} invites={data.invites ?? []} admin={perms.users} />}
      {tab === "loja" && <StoreTab editable={perms.settings} canPublish={perms.inventory} fromSignup={storeNotice.fromSignup} notice={storeNotice} />}
      {tab === "parametros" && <ParamsTab settings={org.settings} editable={perms.settings} />}
      {tab === "plano" && <BillingTab b={data.billing} />}
      {tab === "privacidade" && (perms.privacy ? <PrivacyTab rows={data.privacy ?? []} slug={org.slug} policy={org.settings.privacy} consents={data.consents ?? []} /> : <ReadOnlyNotice text="Pedidos de privacidade são tratados por gestores e administradores." />)}
      {tab === "regras" && <RulesTab rules={data.rules} isAdmin={perms.rules} role={role} />}
    </div>
  );
}

// ------------------------------------------------------------------ Empresa

function CompanyTab({ org, editable }: { org: Any; editable: boolean }) {
  return (
    <div className="space-y-5">
      <CompanyInfoCard org={org} editable={editable} />
      <PublicChatCard org={org} />
    </div>
  );
}

/** Chat do site: ligado e ajustado pela equipe do Jett (painel de administração). A loja vê o link e o código para o site. */
function PublicChatCard({ org }: { org: Any }) {
  const toast = useToast();
  const pc = org.settings.publicChat ?? { enabled: false };
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const url = `${origin}/chat/${org.slug}`;
  const button = `<script src="${origin}/jett-chat.js?loja=${org.slug}" async></script>`;
  const embed = `<iframe src="${url}" title="Atendimento" style="width:100%;max-width:420px;height:620px;border:0;border-radius:16px"></iframe>`;
  const copy = (text: string, msg: string) => navigator.clipboard?.writeText(text).then(() => toast(msg, "success"));
  return (
    <Card>
      <CardHeader
        title="Chat do site"
        subtitle="Página pública em que os clientes conversam com a assistente virtual. Quando a IA não pode resolver, a conversa aparece em Atendimento para a equipe."
        icon={<BookOpen className="size-4" />}
        actions={<Badge tone={pc.enabled ? "success" : "neutral"}>{pc.enabled ? "Ativo" : "Desativado"}</Badge>}
      />
      <CardBody className="space-y-4">
        {pc.enabled ? (
          <div className="space-y-3">
            <Field label="Link para divulgar" htmlFor="pc-url">
              <div className="flex gap-2">
                <Input id="pc-url" readOnly value={url} />
                <Button variant="secondary" onClick={() => navigator.clipboard?.writeText(url).then(() => toast("Link copiado.", "success"))}>
                  Copiar
                </Button>
                <ButtonLink href={`/chat/${org.slug}`} variant="secondary">
                  Abrir
                </ButtonLink>
              </div>
            </Field>
            <Field label="Botão de chat no site da loja" htmlFor="pc-button" hint="Quem cuida do site cola este código uma vez: aparece um botão no canto da tela que abre o chat.">
              <div className="flex gap-2">
                <Textarea id="pc-button" readOnly rows={2} value={button} className="font-mono text-xs" />
                <Button variant="secondary" className="self-start" onClick={() => copy(button, "Código copiado.")}>
                  Copiar
                </Button>
              </div>
            </Field>
            <details className="text-[13px] text-ink-2">
              <summary className="cursor-pointer font-medium text-ink-2">Prefere o chat dentro da página, sem botão?</summary>
              <div className="mt-2 flex gap-2">
                <Textarea id="pc-embed" aria-label="Código do chat dentro da página" readOnly rows={2} value={embed} className="font-mono text-xs" />
                <Button variant="secondary" className="self-start" onClick={() => copy(embed, "Código copiado.")}>
                  Copiar
                </Button>
              </div>
            </details>
          </div>
        ) : (
          <p className="text-sm text-ink-2">O chat do site está desligado. Para ligar ou mudar a mensagem de boas-vindas, fale com a equipe do Jett.</p>
        )}
        <Notice tone="info" title="Antes de divulgar">
          Revise o{" "}
          <a href={`/privacidade/${org.slug}`} target="_blank" rel="noopener" className="underline">
            aviso de privacidade
          </a>{" "}
          com a assessoria jurídica da loja, confira o e-mail e o telefone de contato acima e cadastre as respostas da Base de conhecimento. O visitante só vê pedidos depois que a equipe confirmar a identidade dele.
        </Notice>
      </CardBody>
    </Card>
  );
}

function CompanyInfoCard({ org, editable }: { org: Any; editable: boolean }) {
  const { run, pending } = useAction();
  const [f, setF] = useState(org.settings.company as Record<string, string>);
  const [dataMode, setDataMode] = useState<string>(org.settings.dataMode);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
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
          <Field label="Horário de atendimento" htmlFor="co-hor" hint="A IA usa este texto ao responder perguntas sobre horário.">
            <Input id="co-hor" value={f.businessHours} onChange={set("businessHours")} disabled={!editable} />
          </Field>
          <Field label="Modo dos dados" htmlFor="co-modo" hint="Em “Piloto”, a aba de validação deixa de rotular os dados como demonstrativos.">
            <Select id="co-modo" value={dataMode} onChange={(e) => setDataMode(e.target.value)} disabled={!editable}>
              <option value="DEMO">Demonstração (dados fictícios)</option>
              <option value="PILOTO">Piloto (dados reais de teste)</option>
              <option value="REAL">Uso real</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line-2 pt-4">
          <p className="text-xs text-ink-3">
            Organização: {org.name} · fuso {org.timezone}
          </p>
          {editable && (
            <Button loading={pending} icon={<Save className="size-4" />} onClick={() => run(() => api("/api/settings", { method: "PUT", body: { company: f, dataMode } }), "Informações da empresa salvas.")}>
              Salvar
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ Regras

const RULE_TOPICS = [
  { key: "ia", label: "Comportamento da IA", title: "Comportamento da IA", subtitle: "O que a IA pode fazer sozinha e quando passa a conversa para a equipe", match: (k: string) => k.startsWith("ai.") },
  { key: "descontos", label: "Descontos", title: "Limites de desconto", subtitle: "Acima do limite de cada função, o desconto vai para aprovação", match: (k: string) => k.startsWith("sales.") },
  { key: "entrega", label: "Entrega e troca", title: "Entrega e troca", subtitle: "Prazos que a IA informa aos clientes", match: (k: string) => k.startsWith("policy.") },
] as const;

function RulesTab({ rules, isAdmin, role }: { rules: Record<string, string>; isAdmin: boolean; role: Role }) {
  const { run, pending } = useAction();
  const [topic, setTopic] = useTopic(["ia", "descontos", "entrega"] as const, "ia");
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...rules }));
  const allKeys = Object.keys(DEFAULT_RULES);
  const changed = (k: string) => (values[k] ?? "") !== (rules[k] ?? "");
  const dirty = allKeys.filter(changed).length;
  const t = RULE_TOPICS.find((x) => x.key === topic) ?? RULE_TOPICS[0];
  const keys = allKeys.filter(t.match);
  const save = () => {
    const changedValues = Object.fromEntries(Object.entries(values).filter(([k, v]) => rules[k] !== v));
    run(() => api<{ changed: number }>("/api/rules", { method: "PUT", body: { values: changedValues } }), (r) => `${r.changed} regra(s) atualizada(s) e auditada(s).`);
  };
  return (
    <div className="space-y-5">
      {!isAdmin && (
        <Notice tone="warning" title="Somente administradores alteram regras da IA">
          Seu perfil ({ROLE_LABEL[role]}) pode consultar as regras, mas o backend rejeita alterações (HTTP 403).
        </Notice>
      )}
      <SubTabs
        label="Tópicos das regras da IA"
        active={topic}
        onChange={setTopic}
        items={RULE_TOPICS.map((x) => ({ key: x.key, label: x.label, count: allKeys.filter(x.match).filter(changed).length || undefined }))}
      />
      <Card>
        <CardHeader title={t.title} subtitle={t.subtitle} icon={topic === "ia" ? <ShieldCheck className="size-4" /> : <SlidersHorizontal className="size-4" />} />
        <div className="divide-y divide-line-2">
          {keys.map((k) => {
            const def = DEFAULT_RULES[k];
            const v = values[k] ?? def.value;
            return (
              <div key={k} className="grid gap-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,360px)] md:items-center">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{def.label}</p>
                  <p className="text-xs text-ink-3">{def.help}</p>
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
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty > 0 && <p className="mr-auto text-xs text-ink-3">{dirty === 1 ? "1 alteração não salva" : `${dirty} alterações não salvas`}</p>}
          <Button variant="secondary" disabled={!dirty} onClick={() => setValues({ ...rules })}>
            Descartar
          </Button>
          <Button loading={pending} icon={<Save className="size-4" />} disabled={!dirty} onClick={save}>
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
const STOP_KW = new Set(["voces", "vocês", "qual", "quais", "como", "para", "pode", "posso", "tem", "uma", "um", "que", "com", "sobre", "minha", "meu", "aceita", "aceitam"]);
const suggestKeywords = (q: string) =>
  [...new Set(q.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP_KW.has(w)))].slice(0, 6).join(", ");

function KnowledgeTab({ rows, gaps, editable }: { rows: Any[]; gaps: { id: string; conversationId: string; question: string; at: string }[]; editable: boolean }) {
  const { run, pending } = useAction();
  const [form, setForm] = useState<KForm | null>(null);
  const [q, setQ] = useState("");
  const list = rows.filter((k) => !q || `${k.title} ${k.keywords} ${k.content}`.toLowerCase().includes(q.toLowerCase()));
  const save = async () => {
    if (!form) return;
    const body = { title: form.title, content: form.content, keywords: form.keywords, active: form.active };
    const r = await run(
      async () => {
        const k = form.id ? await api(`/api/knowledge/${form.id}`, { method: "PUT", body }) : await api("/api/knowledge", { body });
        if (form.gapId) await api(`/api/knowledge/gaps/${form.gapId}`, { body: { status: "RESOLVIDA" } });
        return k;
      },
      form.gapId ? "Resposta cadastrada. A IA já pode usá-la." : "Entrada salva.",
    );
    if (r) setForm(null);
  };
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
                  <Link href={`/atendimento?c=${g.conversationId}`} className="text-brand-700 hover:underline">
                    Ver conversa
                  </Link>
                </p>
              </div>
              {editable && (
                <div className="flex shrink-0 gap-1.5">
                  <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ title: g.question.slice(0, 80), content: "", keywords: suggestKeywords(g.question), active: true, gapId: g.id, question: g.question })}>
                    Cadastrar resposta
                  </Button>
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => api(`/api/knowledge/gaps/${g.id}`, { body: { status: "IGNORADA" } }), "Pergunta ignorada.")}>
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
        {list.length === 0 && <EmptyState title="Nenhuma entrada encontrada" />}
        {list.map((k) => (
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
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => api(`/api/knowledge/${k.id}`, { method: "PATCH", body: { active: !k.active } }), k.active ? "Entrada desativada." : "Entrada ativada.")}>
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
            <Button loading={pending} icon={<Save className="size-4" />} onClick={save}>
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

const STATE_TONE: Record<string, Tone> = { PENDENTE: "warning", APROVADA: "info", REJEITADA: "neutral", EXECUTADA: "success", FALHOU: "danger" };

function payloadSummary(a: Any) {
  const p = a.payload ?? {};
  const parts: React.ReactNode[] = [];
  if (p.pct != null) parts.push(`${p.pct}% de desconto`);
  if (p.orderId) parts.push(<Link key="o" className="text-brand-700 hover:underline" href={`/vendas/${p.orderId}`}>pedido</Link>);
  if (p.conversationId)
    parts.push(
      <Link key="c" className="text-brand-700 hover:underline" href={p.lab ? `/agentes?tab=laboratorio&c=${p.conversationId}` : `/atendimento?c=${p.conversationId}`}>
        {p.lab ? "conversa de teste" : "conversa"}
      </Link>,
    );
  if (p.supplierName) parts.push(`fornecedor ${p.supplierName}`);
  if (p.emailId) parts.push(<Link key="e" className="text-brand-700 hover:underline" href={`/mailx/${p.emailId}`}>e-mail</Link>);
  if (p.campaignId) parts.push(<Link key="cp" className="text-brand-700 hover:underline" href={`/mailx/campanhas/${p.campaignId}`}>campanha</Link>);
  if (p.productId) parts.push(<Link key="p" className="text-brand-700 hover:underline" href={`/inventario/sku/${p.productId}`}>produto</Link>);
  if (p.delta != null) parts.push(`ajuste ${Number(p.delta) > 0 ? "+" : ""}${p.delta} un.`);
  if (p.quantity != null) parts.push(`${p.quantity} un.`);
  if (p.days != null) parts.push(`${p.days} dias`);
  if (Array.isArray(p.customerIds)) parts.push(`${p.customerIds.length} cliente${p.customerIds.length === 1 ? "" : "s"}`);
  return parts.flatMap((x, i) => (i ? [" · ", x] : [x]));
}

/** Rascunhos escritos pelos agentes: o texto aparece no campo para revisar e editar antes de aprovar. */
const DRAFT_TYPES = ["RESPOSTA_RASCUNHO", "OFERTA_PARADO"];

function ApprovalsTab({ rows, reviewer, filter, onFilter }: { rows: Any[]; reviewer: boolean; filter: string; onFilter: (v: string) => void }) {
  const { run, pending } = useAction();
  const toast = useToast();
  const [decision, setDecision] = useState<{ a: Any; approve: boolean } | null>(null);
  const [note, setNote] = useState("");
  const decide = async () => {
    if (!decision) return;
    const r = await run(
      () => api<{ state: string; result: string | null }>(`/api/approvals/${decision.a.id}`, { body: { approve: decision.approve, note: note || undefined } }),
      (x) => (x.state === "FALHOU" ? null : decision.approve ? "Solicitação aprovada e executada." : "Solicitação rejeitada — nenhuma ação executada."),
    );
    if (r?.state === "FALHOU") toast(`Aprovação registrada, mas a ação não foi executada: ${r.result ?? "as condições mudaram."}`, "warning");
    setDecision(null);
  };
  return (
    <Card>
      <CardHeader
        title="Solicitações de aprovação"
        subtitle="Registra solicitante, aprovador, data, estado, versão e resultado. Ao aprovar, as condições atuais são revalidadas antes de executar."
        icon={<ShieldCheck className="size-4" />}
        actions={
          <Select aria-label="Filtro" value={filter} onChange={(e) => onFilter(e.target.value)} className="h-8 w-40">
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
                <p className="text-ink">{a.reason}</p>
                {typeof a.payload?.text === "string" && <p className="mt-1 line-clamp-3 rounded-md bg-canvas px-2 py-1 text-[13px] text-ink-2">“{a.payload.text}”</p>}
                <p className="text-xs text-ink-3">
                  {payloadSummary(a)} · versão {a.version}
                </p>
              </Td>
              <Td className="whitespace-nowrap">
                {a.requestedByType === "AI" ? (
                  <Badge tone="purple" withIcon={false}>
                    IA Jett
                  </Badge>
                ) : (
                  a.requestedByName
                )}
                <p className="text-xs text-ink-3">{formatDateTime(a.createdAt)}</p>
              </Td>
              <Td>
                <Badge tone={STATE_TONE[a.state] ?? "neutral"}>{APPROVAL_STATE_LABEL[a.state] ?? a.state}</Badge>
              </Td>
              <Td className="min-w-[200px] text-xs text-ink-2">
                {a.reviewedByName ? (
                  <>
                    {a.reviewedByName} · {formatDateTime(a.reviewedAt)}
                  </>
                ) : (
                  "—"
                )}
                {a.result && <p className="mt-0.5 text-ink-3">{a.result}</p>}
              </Td>
              <Td align="right">
                {a.state === "PENDENTE" && reviewer ? (
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" icon={<Check className="size-3.5" />} onClick={() => (setNote(DRAFT_TYPES.includes(a.actionType) ? String(a.payload?.text ?? "") : ""), setDecision({ a, approve: true }))}>
                      Aprovar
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
        title={decision?.approve ? "Aprovar solicitação" : "Rejeitar solicitação"}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecision(null)}>
              Voltar
            </Button>
            <Button variant={decision?.approve ? "primary" : "danger"} loading={pending} onClick={decide}>
              {!decision?.approve ? "Rejeitar" : decision.a.actionType === "RESPOSTA_RASCUNHO" ? "Aprovar e publicar" : decision.a.actionType === "OFERTA_PARADO" ? "Aprovar e enviar" : decision.a.actionType === "PROMOCAO_ESTOQUE" ? "Aprovar e mudar o preço" : decision.a.actionType === "RASCUNHO_FORNECEDOR" ? "Arquivar" : "Aprovar e executar"}
            </Button>
          </>
        }
      >
        {decision && (
          <div className="space-y-3 text-sm">
            <p className="text-ink-2">{decision.a.reason}</p>
            {decision.approve && decision.a.actionType === "RESPOSTA_RASCUNHO" ? (
              <Notice tone="info">A resposta vai para o cliente assim que você aprovar. Se editar o texto, a versão editada é publicada e a original fica registrada como correção.</Notice>
            ) : decision.approve && decision.a.actionType === "RASCUNHO_FORNECEDOR" ? (
              <Notice tone="neutral">Item antigo de um agente que foi removido. O Jett não trabalha mais com fornecedores: arquivar só fecha o item, nada é enviado.</Notice>
            ) : decision.approve && decision.a.actionType === "PROMOCAO_ESTOQUE" ? (
              <Notice tone="info">O preço muda agora no Jett e na loja virtual (se estiver ligada) e volta sozinho no fim. Se o preço do produto mudou desde o pedido, nada é feito.</Notice>
            ) : decision.approve && decision.a.actionType === "OFERTA_PARADO" ? (
              <Notice tone="info">Sai um e-mail para cada cliente que ainda aceita receber novidades, com o link para não receber mais. Use {"{{cliente}}"} onde o primeiro nome deve aparecer.</Notice>
            ) : !decision.approve && decision.a.actionType === "RESPOSTA_RASCUNHO" ? (
              <Notice tone="neutral">O cliente não vê a resposta e a conversa vai para uma pessoa da equipe.</Notice>
            ) : decision.approve ? (
              <Notice tone="info">Antes de executar, o sistema revalida permissões e condições atuais (ex.: pedido ainda em rascunho, limite de desconto do aprovador, versão do conteúdo). Se mudaram, a solicitação fica como “não executada”.</Notice>
            ) : (
              <Notice tone="neutral">A rejeição é auditada e não executa nenhuma ação comercial.</Notice>
            )}
            <Field label={!decision.approve ? "Motivo da rejeição" : DRAFT_TYPES.includes(decision.a.actionType) ? "Texto (pode editar antes de aprovar)" : "Observação (opcional)"} htmlFor="apr-note">
              <Textarea id="apr-note" rows={DRAFT_TYPES.includes(decision.a.actionType) && decision.approve ? 5 : 3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        )}
      </Modal>
    </Card>
  );
}

// ------------------------------------------------------------------ Usuários

const PERM_LABEL: Record<string, string> = {
  "rules:write": "Alterar regras da IA e políticas comerciais",
  "users:manage": "Gerenciar usuários e funções",
  "billing:manage": "Gerenciar plano e cobrança",
  "settings:write": "Editar dados da empresa e parâmetros",
  "knowledge:write": "Editar base de conhecimento",
  "approvals:review": "Aprovar/rejeitar solicitações",
  "inventory:costs": "Ver custos, compras, pagamentos e capital",
  "inventory:write": "Cadastrar produtos, compras, ajustes e transferências",
  "inventory:read": "Consultar estoque (sem custos)",
  "orders:write": "Registrar vendas e orçamentos",
  "orders:cancel": "Cancelar venda confirmada",
  "receipts:write": "Registrar recebimentos de clientes",
  "crm:write": "Clientes, pós-venda, tarefas e satisfação",
  "returns:approve": "Aprovar devoluções",
  "conversations:write": "Atender conversas",
  "mail:write": "Criar e editar e-mails e campanhas",
  "mail:approve": "Aprovar e-mails e campanhas",
  "audit:read": "Ver auditoria completa",
  "pilot:write": "Registrar medições do piloto",
  "reports:read": "Ver relatórios e indicadores",
  "privacy:manage": "Tratar pedidos de privacidade e exportar dados (LGPD)",
  "privacy:erase": "Anonimizar dados de clientes (LGPD)",
};

function TeamTab({ members, invites, admin }: { members: Any[]; invites: Any[]; admin: boolean }) {
  const { run, pending } = useAction();
  const [topic, setTopic] = useTopic(["ativas", "convites", "desativadas"] as const, "ativas");
  const activeCount = members.filter((u) => u.active).length;
  const rows = members.filter((u) => (topic === "ativas" ? u.active : !u.active));
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", role: "OPERADOR" as Role });
  const [secret, setSecret] = useState<{ email: string; password: string; title: string } | null>(null);
  const [confirmOff, setConfirmOff] = useState<Any | null>(null);
  const [resetFor, setResetFor] = useState<Any | null>(null);
  const add = async () => {
    const r = await run(() => api<{ invited: boolean; existingAccount: boolean }>("/api/invites", { body: form }), (x) => (x.existingAccount ? `${form.email} já tinha conta no Jett e agora tem acesso a esta loja.` : `Convite enviado para ${form.email}. O link vale por 72 horas.`));
    if (!r) return;
    setAdding(false);
    setForm({ name: "", email: "", role: "OPERADOR" });
    if (r.invited) setTopic("convites");
  };
  const resetByEmail = async (u: Any) => {
    setResetFor(null);
    await run(() => api<{ message: string }>(`/api/users/${u.userId}/reset-password`, { body: {} }), (x) => x.message);
  };
  const resetTemp = async (u: Any) => {
    setResetFor(null);
    const r = await run(() => api<{ tempPassword: string }>(`/api/users/${u.userId}/reset-password`, { body: { mode: "temporaria" } }));
    if (r) setSecret({ email: u.email, password: r.tempPassword, title: "Senha temporária" });
  };
  const inviteAction = (i: Any, action: "reenviar" | "cancelar") => run(() => api<{ message: string }>(`/api/invites/${i.id}`, { body: { action } }), (x) => x.message);
  return (
    <div className="space-y-5">
      <SubTabs
        label="Tópicos da equipe"
        active={topic}
        onChange={setTopic}
        items={[
          { key: "ativas", label: "Pessoas ativas", count: activeCount },
          { key: "convites", label: "Convites", count: invites.length || undefined },
          { key: "desativadas", label: "Desativadas", count: members.length - activeCount || undefined },
        ]}
      />
      {topic === "convites" ? (
        <Card>
          <CardHeader
            title="Convites enviados"
            subtitle="A pessoa recebe um link pessoal por e-mail, válido por 72 horas, e cria a própria senha. Ninguém vê nem repassa senha."
            icon={<Users className="size-4" />}
            actions={
              admin ? (
                <Button size="sm" onClick={() => setAdding(true)}>
                  <Plus className="size-4" /> Convidar pessoa
                </Button>
              ) : undefined
            }
          />
          <Table>
            <thead>
              <tr>
                <Th>Nome</Th>
                <Th>E-mail</Th>
                <Th>Função</Th>
                <Th>Situação</Th>
                {admin && <Th align="right">Ações</Th>}
              </tr>
            </thead>
            <tbody>
              {invites.length === 0 && (
                <tr>
                  <Td colSpan={admin ? 5 : 4}>
                    <EmptyState title="Nenhum convite esperando resposta" />
                  </Td>
                </tr>
              )}
              {invites.map((i) => (
                <Tr key={i.id}>
                  <Td className="font-medium">{i.name}</Td>
                  <Td className="text-ink-2">{i.email}</Td>
                  <Td>{ROLE_LABEL[i.role as Role] ?? i.role}</Td>
                  <Td>{i.expired ? <Badge tone="neutral">Venceu</Badge> : <Badge tone="warning">Vale até {formatDateTime(i.expiresAt)}</Badge>}</Td>
                  {admin && (
                    <Td align="right">
                      <span className="inline-flex gap-1.5">
                        <Button size="sm" variant="secondary" disabled={pending} onClick={() => inviteAction(i, "reenviar")}>
                          Reenviar
                        </Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => inviteAction(i, "cancelar")}>
                          Cancelar
                        </Button>
                      </span>
                    </Td>
                  )}
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : (
      <Card>
        <CardHeader
          title={topic === "ativas" ? "Pessoas da equipe" : "Acessos desativados"}
          subtitle={topic === "ativas" ? "Quem entra no sistema e com qual função. Alterar a função ou desativar encerra as sessões abertas da pessoa." : "Essas pessoas não entram mais no sistema. O histórico delas continua guardado e dá para reativar."}
          icon={<Users className="size-4" />}
          actions={
            admin ? (
              <Button size="sm" onClick={() => setAdding(true)}>
                <Plus className="size-4" /> Convidar pessoa
              </Button>
            ) : undefined
          }
        />
        {!admin && (
          <CardBody className="pb-0">
            <ReadOnlyNotice text="Somente administradores adicionam pessoas, alteram funções e redefinem senhas." />
          </CardBody>
        )}
        <Table>
          <thead>
            <tr>
              <Th>Nome</Th>
              <Th>E-mail</Th>
              <Th>Função</Th>
              <Th>Situação</Th>
              {admin && <Th align="right">Ações</Th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <Td colSpan={admin ? 5 : 4}>
                  <EmptyState title={topic === "ativas" ? "Nenhuma pessoa ativa" : "Nenhum acesso desativado"} />
                </Td>
              </tr>
            )}
            {rows.map((u) => (
              <Tr key={u.userId}>
                <Td className="font-medium">
                  {u.name}{" "}
                  {u.isMe && (
                    <Badge tone="purple" withIcon={false}>
                      você
                    </Badge>
                  )}
                </Td>
                <Td className="text-ink-2">{u.email}</Td>
                <Td>
                  {admin && !u.isMe && u.active ? (
                    <Select
                      aria-label={`Função de ${u.name}`}
                      value={u.role}
                      disabled={pending}
                      onChange={(e) => run(() => api(`/api/users/${u.userId}`, { method: "PUT", body: { role: e.target.value } }), `Função de ${u.name} atualizada.`)}
                      className="h-8 w-48"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    ROLE_LABEL[u.role as Role] ?? u.role
                  )}
                </Td>
                <Td>
                  {!u.active ? (
                    <Badge tone="neutral">Desativado</Badge>
                  ) : u.pendingFirstAccess ? (
                    <Badge tone="warning">Aguardando 1º acesso</Badge>
                  ) : (
                    <Badge tone="success">Ativo</Badge>
                  )}
                </Td>
                {admin && (
                  <Td align="right">
                    {!u.isMe && (
                      <span className="inline-flex gap-1.5">
                        {u.active && (
                          <Button size="sm" variant="secondary" disabled={pending} onClick={() => setResetFor(u)}>
                            Nova senha
                          </Button>
                        )}
                        {u.active ? (
                          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirmOff(u)}>
                            Desativar
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => api(`/api/users/${u.userId}`, { method: "PUT", body: { active: true } }), `Acesso de ${u.name} reativado.`)}>
                            Reativar
                          </Button>
                        )}
                      </span>
                    )}
                  </Td>
                )}
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
      )}
      <Modal
        open={!!resetFor}
        onClose={() => setResetFor(null)}
        title={`Senha nova para ${resetFor?.name ?? ""}`}
        description="O jeito mais seguro é mandar um link por e-mail: a pessoa cria a senha e você não vê nada."
        footer={
          <>
            <Button variant="ghost" disabled={pending} onClick={() => resetTemp(resetFor)}>
              Gerar senha temporária
            </Button>
            <Button disabled={pending} onClick={() => resetByEmail(resetFor)}>
              Enviar link por e-mail
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-2">
          O link vai para <strong>{resetFor?.email}</strong> e vale por 1 hora. A senha temporária é para quem não consegue abrir o e-mail agora: você entrega em mãos e a pessoa troca no primeiro acesso.
        </p>
      </Modal>
      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Convidar pessoa"
        description="A pessoa recebe um link pessoal por e-mail, válido por 72 horas, e cria a própria senha. Se ela já usa o Jett em outra loja, o acesso sai na hora."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Cancelar
            </Button>
            <Button onClick={add} disabled={pending || !form.name.trim() || !form.email.trim()}>
              Enviar convite
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nome" htmlFor="m-name" required>
            <Input id="m-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="E-mail de acesso" htmlFor="m-email" required>
            <Input id="m-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Função" htmlFor="m-role">
            <Select id="m-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>
      <Modal
        open={!!secret}
        onClose={() => setSecret(null)}
        title={secret?.title ?? ""}
        description="Anote ou copie agora: por segurança, esta senha não será mostrada de novo."
        footer={<Button onClick={() => setSecret(null)}>Já anotei</Button>}
      >
        {secret && (
          <div className="space-y-3">
            <p className="text-sm text-ink-2">
              Acesso: <strong>{secret.email}</strong>
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg border border-line bg-canvas px-3 py-2 text-base font-semibold tracking-wider">{secret.password}</code>
              <Button size="sm" variant="secondary" onClick={() => navigator.clipboard?.writeText(secret.password)}>
                Copiar
              </Button>
            </div>
            <p className="text-xs text-ink-3">Entregue pessoalmente ou por um canal privado. Não envie pelo grupo da equipe.</p>
          </div>
        )}
      </Modal>
      <Modal
        open={!!confirmOff}
        onClose={() => setConfirmOff(null)}
        title={`Desativar o acesso de ${confirmOff?.name ?? ""}?`}
        description="A pessoa sai do sistema na hora e não consegue mais entrar. O histórico (vendas, atendimentos, auditoria) é mantido. Dá para reativar depois."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOff(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={async () => {
                const u = confirmOff;
                setConfirmOff(null);
                await run(() => api(`/api/users/${u.userId}`, { method: "PUT", body: { active: false } }), `Acesso de ${u.name} desativado.`);
              }}
            >
              Desativar
            </Button>
          </>
        }
      />
    </div>
  );
}

// ------------------------------------------------------------------ Acesso

function AccessTab({ members, matrix }: { members: Any[]; matrix: [string, string[]][] }) {
  const [topic, setTopic] = useTopic(["permissoes", "senha"] as const, "permissoes");
  const me = members.find((u) => u.isMe);
  const count = (r: Role) => members.filter((u) => u.role === r && u.active).length;
  return (
    <div className="space-y-5">
      <SubTabs
        label="Tópicos de acesso"
        active={topic}
        onChange={setTopic}
        items={[
          { key: "permissoes", label: "Permissões por função" },
          { key: "senha", label: "Sua senha" },
        ]}
      />
      {topic === "permissoes" && (
        <Card>
          <CardHeader title="Permissões por função" subtitle="O que cada função pode fazer. A função de cada pessoa é escolhida na aba Equipe." icon={<ShieldCheck className="size-4" />} />
          <Table>
            <thead>
              <tr>
                <Th>Capacidade</Th>
                {ROLES.map((r) => (
                  <Th key={r} align="center">
                    {ROLE_LABEL[r]}
                    <span className="block text-[11px] font-normal normal-case tracking-normal text-ink-3">{count(r) === 1 ? "1 pessoa" : `${count(r)} pessoas`}</span>
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map(([perm, roles]) => (
                <Tr key={perm}>
                  <Td>{PERM_LABEL[perm] ?? perm}</Td>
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
      )}
      {topic === "senha" && (
        <Card>
          <CardHeader
            title="Sua senha"
            subtitle={me ? `${me.name} · ${me.email}` : undefined}
            icon={<KeyRound className="size-4" />}
            actions={
              <ButtonLink size="sm" variant="secondary" href="/trocar-senha">
                Trocar senha
              </ButtonLink>
            }
          />
          <CardBody>
            <p className="text-sm text-ink-2">Ninguém vê a sua senha, nem os administradores. Esqueceu a senha? Na tela de entrada há o link “Esqueci minha senha”.</p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Parâmetros (inventário + CRM)

function ParamsTab({ settings, editable }: { settings: Any; editable: boolean }) {
  const { run, pending } = useAction();
  const [topic, setTopic] = useTopic(["estoque", "clientes", "calculos"] as const, "estoque");
  const toast = useToast();
  const [inv, setInv] = useState(settings.inventory as Record<string, number>);
  const [crm, setCrm] = useState(settings.crm as Record<string, number>);
  const [ref, setRef] = useState<string>(settings.referenceDate ?? "");
  const [highValue, setHighValue] = useState((settings.inventory.highValueLotCents / 100).toFixed(2).replace(".", ","));
  const [vip, setVip] = useState((settings.crm.vipMinTotalCents / 100).toFixed(2).replace(".", ","));
  const num = (v: string) => (v === "" ? NaN : Number(v));
  const intField = (label: string, id: string, value: number, onChange: (n: number) => void, hint?: string) => (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input id={id} type="number" min={0} value={Number.isNaN(value) ? "" : value} disabled={!editable} onChange={(e) => onChange(num(e.target.value))} />
    </Field>
  );
  const save = () => {
    const hv = parseBRL(highValue);
    const vp = parseBRL(vip);
    if (hv == null || vp == null) return toast("Valores em R$ inválidos.", "danger");
    if (ref && !isDateKey(ref)) return toast("Data de referência inválida.", "danger");
    const all = [...Object.values(inv), ...Object.values(crm)];
    if (all.some((n) => !Number.isFinite(n))) return toast("Preencha todos os campos numéricos.", "danger");
    run(() => api("/api/settings", { method: "PUT", body: { inventory: { ...inv, highValueLotCents: hv }, crm: { ...crm, vipMinTotalCents: vp }, referenceDate: ref || null } }), "Parâmetros salvos. Indicadores serão recalculados.");
  };
  return (
    <div className="space-y-5">
      {!editable && <ReadOnlyNotice text="Gestores e administradores alteram parâmetros." />}
      <SubTabs
        label="Tópicos dos parâmetros"
        active={topic}
        onChange={setTopic}
        items={[
          { key: "estoque", label: "Estoque" },
          { key: "clientes", label: "Clientes (CRM)" },
          { key: "calculos", label: "Cálculos" },
        ]}
      />
      {topic === "estoque" && (
        <Card>
          <CardHeader title="Estoque" subtitle="Quando um produto conta como parado, sem venda ou em excesso nos avisos e na fila de prioridades. Alterar recalcula os indicadores." icon={<SlidersHorizontal className="size-4" />} />
          <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {intField("Lote parado acima de (dias)", "p-idade", inv.stagnantAgeDays, (n) => setInv({ ...inv, stagnantAgeDays: n }))}
            {intField("SKU sem venda há (dias)", "p-sv", inv.noSaleDays, (n) => setInv({ ...inv, noSaleDays: n }))}
            {intField("Excesso de cobertura acima de (dias)", "p-cob", inv.excessCoverageDays, (n) => setInv({ ...inv, excessCoverageDays: n }))}
            <Field label="Lote de alto valor a partir de (R$)" htmlFor="p-alto" hint={`Atual: ${formatBRL(settings.inventory.highValueLotCents)}`}>
              <Input id="p-alto" inputMode="decimal" value={highValue} disabled={!editable} onChange={(e) => setHighValue(e.target.value)} />
            </Field>
            {intField("Parcela próxima em até (dias)", "p-venc", inv.dueSoonDays, (n) => setInv({ ...inv, dueSoonDays: n }))}
          </CardBody>
        </Card>
      )}
      {topic === "clientes" && (
        <Card>
          <CardHeader title="Etiquetas de clientes (CRM)" subtitle="Critérios para Novo, Recorrente, Inativo e VIP (VIP também pode ser marcado à mão)" icon={<Users className="size-4" />} />
          <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {intField("Novo: cadastro há até (dias)", "c-novo", crm.newCustomerDays, (n) => setCrm({ ...crm, newCustomerDays: n }), "e no máximo 1 compra")}
            {intField("Recorrente: compras mínimas", "c-rec", crm.recurringMinOrders, (n) => setCrm({ ...crm, recurringMinOrders: n }))}
            {intField("Inativo: sem compra há mais de (dias)", "c-inat", crm.inactiveDays, (n) => setCrm({ ...crm, inactiveDays: n }))}
            <Field label="VIP: total comprado a partir de (R$)" htmlFor="c-vip" hint={`Atual: ${formatBRL(settings.crm.vipMinTotalCents)}`}>
              <Input id="c-vip" inputMode="decimal" value={vip} disabled={!editable} onChange={(e) => setVip(e.target.value)} />
            </Field>
          </CardBody>
        </Card>
      )}
      {topic === "calculos" && (
        <Card>
          <CardHeader title="Cálculos" subtitle="Período e data usados em velocidade de venda, cobertura e giro" icon={<CalendarDays className="size-4" />} />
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
            <Field label="Data de referência dos cálculos" htmlFor="p-ref" hint={`Vazio = hoje no fuso da organização. Atual: ${settings.referenceDate ? formatDate(settings.referenceDate) : "hoje"}.`}>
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
      )}
      {editable && (
        <div className="flex justify-end">
          <Button loading={pending} icon={<Save className="size-4" />} onClick={save}>
            Salvar parâmetros
          </Button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Auditoria

function AuditDenied() {
  return (
    <Card>
      <CardBody>
        <EmptyState icon={<Lock className="size-5" />} title="Auditoria disponível para gestores e administradores" description="Seu perfil não tem acesso ao registro completo de ações." />
      </CardBody>
    </Card>
  );
}

function AuditTab({ audit, filters, nav }: { audit: Any; filters: { origem: string; q: string; page: number }; nav: (p: Record<string, string | null>) => void }) {
  const [q, setQ] = useState(filters.q);
  return (
    <Card>
      <CardHeader
        title="Auditoria"
        subtitle={`${audit.total.toLocaleString("pt-BR")} evento(s). Sem segredos ou dados pessoais desnecessários nos registros.`}
        actions={
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                nav({ q, page: null });
              }}
            >
              <Input aria-label="Buscar na auditoria" placeholder="Ação, entidade ou detalhe…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-52" />
            </form>
            <Select aria-label="Filtrar por origem" value={filters.origem} onChange={(e) => nav({ origem: e.target.value, page: null })} className="h-8 w-40">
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
          {audit.items.length === 0 && (
            <tr>
              <Td colSpan={6}>
                <EmptyState title="Nenhum evento com esses filtros" />
              </Td>
            </tr>
          )}
          {audit.items.map((a: Any) => (
            <Tr key={a.id}>
              <Td className="whitespace-nowrap text-ink-3">{formatDateTime(a.createdAt)}</Td>
              <Td>
                <Badge tone={a.actorType === "AI" ? "purple" : a.actorType === "SYSTEM" ? "info" : "neutral"} withIcon={false}>
                  {a.actorType === "AI" ? "IA" : a.actorType === "SYSTEM" ? "Sistema" : a.actorType === "CUSTOMER" ? "Cliente" : "Usuário"}
                </Badge>
              </Td>
              <Td className="whitespace-nowrap">{a.actorName}</Td>
              <Td className="min-w-[200px]">{describeAction(a.action)}</Td>
              <Td className="whitespace-nowrap">{describeEntity(a.entityType)}</Td>
              <Td className="min-w-[220px] max-w-md break-words text-xs text-ink-2">{describeMetadata(a.metadata) || "—"}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      <Pagination page={audit.page} pageSize={audit.pageSize} total={audit.total} onPage={(p) => nav({ page: p === 1 ? null : String(p) })} />
    </Card>
  );
}

// ------------------------------------------------------------------ Privacidade (LGPD)

const PRIVACY_TONE: Record<string, Tone> = { ABERTO: "warning", EM_ANDAMENTO: "info", CONCLUIDO: "success", RECUSADO: "neutral" };

function PrivacyTab({ rows: all, slug, policy, consents }: { rows: Any[]; slug: string; policy: Any; consents: Any[] }) {
  const [sel, setSel] = useState<Any | null>(null);
  const isOpen = (r: Any) => r.status === "ABERTO" || r.status === "EM_ANDAMENTO";
  const open = all.filter(isOpen);
  const [topic, setTopic] = useTopic(["abertos", "respondidos", "aviso", "consentimentos"] as const, "abertos");
  const rows = topic === "abertos" ? open : all.filter((r) => !isOpen(r));
  const now = Date.now();
  return (
    <div className="space-y-5">
      <SubTabs
        label="Tópicos de privacidade"
        active={topic}
        onChange={setTopic}
        items={[
          { key: "abertos", label: "Pedidos em aberto", count: open.length || undefined },
          { key: "respondidos", label: "Pedidos respondidos", count: all.length - open.length || undefined },
          { key: "aviso", label: "Política de privacidade" },
          { key: "consentimentos", label: "Consentimentos", count: consents.length || undefined },
        ]}
      />
      {topic === "aviso" ? (
        <PolicyCard policy={policy} slug={slug} />
      ) : topic === "consentimentos" ? (
        <ConsentsCard rows={consents} />
      ) : (
      <Card>
        <CardHeader
          title={topic === "abertos" ? "Pedidos em aberto" : "Pedidos respondidos"}
          subtitle={topic === "abertos" ? "Pedidos dos titulares (LGPD art. 18) feitos pelo formulário do aviso de privacidade. Prazo de resposta: 15 dias." : "Pedidos já concluídos ou recusados, com a resposta registrada."}
          icon={<Lock className="size-4" />}
          actions={topic === "abertos" ? <Badge tone={open.length ? "warning" : "success"}>{open.length} em aberto</Badge> : undefined}
        />
        {rows.length === 0 ? (
          <CardBody>
            <EmptyState
              title={topic === "abertos" ? (all.length ? "Nenhum pedido em aberto" : "Nenhum pedido recebido") : "Nenhum pedido respondido ainda"}
              description={
                <>
                  Clientes fazem pedidos pelo formulário em{" "}
                  <a href={`/privacidade/${slug}#pedido`} target="_blank" rel="noopener" className="underline">
                    /privacidade/{slug}
                  </a>
                  .
                </>
              }
            />
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Nº</Th>
                <Th>Pedido</Th>
                <Th>Titular</Th>
                <Th>Prazo</Th>
                <Th>Situação</Th>
                <Th align="right"> </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const late = (r.status === "ABERTO" || r.status === "EM_ANDAMENTO") && new Date(r.dueAt).getTime() < now;
                return (
                  <Tr key={r.id}>
                    <Td className="tabular">{r.number}</Td>
                    <Td>{PRIVACY_TYPE_LABEL[r.type] ?? r.type}</Td>
                    <Td>
                      <span className="font-medium">{r.name}</span>
                      <span className="block text-xs text-ink-3">{r.email}</span>
                    </Td>
                    <Td>{late ? <Badge tone="danger">Atrasado ({formatDate(r.dueAt)})</Badge> : formatDate(r.dueAt)}</Td>
                    <Td>
                      <Badge tone={PRIVACY_TONE[r.status] ?? "neutral"}>{PRIVACY_STATUS_LABEL[r.status] ?? r.status}</Badge>
                    </Td>
                    <Td align="right">
                      <Button size="sm" variant="secondary" onClick={() => setSel(r)}>
                        Abrir
                      </Button>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      )}
      {sel && <PrivacyRequestModal req={sel} onClose={() => setSel(null)} />}
    </div>
  );
}

const CONSENT_KIND: Record<string, string> = { AVISO_PRIVACIDADE: "Aceitou o aviso de privacidade", MARKETING_SIM: "Aceitou receber novidades", MARKETING_NAO: "Não quer receber novidades" };
const CONSENT_SOURCE: Record<string, string> = { CHAT_SITE: "Chat do site", DESCADASTRO: "Link do e-mail", CRM: "Cadastro (equipe)", PEDIDO_PRIVACIDADE: "Pedido de privacidade" };

function PolicyCard({ policy, slug }: { policy: Any; slug: string }) {
  const { run, pending } = useAction();
  const [f, setF] = useState({ controllerName: policy.controllerName ?? "", dpoName: policy.dpoName ?? "", dpoEmail: policy.dpoEmail ?? "", retentionMonths: String(policy.retentionMonths ?? 24) });
  const dirty = f.controllerName !== (policy.controllerName ?? "") || f.dpoName !== (policy.dpoName ?? "") || f.dpoEmail !== (policy.dpoEmail ?? "") || Number(f.retentionMonths) !== policy.retentionMonths;
  const save = () => run(() => api<{ message: string }>("/api/privacy-policy", { body: { action: "salvar", controllerName: f.controllerName, dpoName: f.dpoName, dpoEmail: f.dpoEmail, retentionMonths: Number(f.retentionMonths) } }), (r) => r.message);
  const publish = () => run(() => api<{ message: string }>("/api/privacy-policy", { body: { action: "publicar" } }), (r) => r.message);
  return (
    <Card>
      <CardHeader
        title="Política de privacidade"
        subtitle="Página pública que explica aos clientes como os dados deles são usados. Cada aceite fica registrado com a versão publicada."
        icon={<ShieldCheck className="size-4" />}
        actions={policy.publishedAt ? <Badge tone="success">Versão {policy.version} publicada</Badge> : <Badge tone="warning">Texto-base, ainda não publicada</Badge>}
      />
      <CardBody className="space-y-4 text-sm text-ink-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Empresa responsável pelos dados (controlador)" htmlFor="pp-ctrl" hint="Razão social e CNPJ, se quiser.">
            <Input id="pp-ctrl" value={f.controllerName} onChange={(e) => setF({ ...f, controllerName: e.target.value })} />
          </Field>
          <Field label="Por quanto tempo guarda os dados" htmlFor="pp-ret" hint="Depois disso, os dados de quem não compra mais são apagados ou anonimizados.">
            <Select id="pp-ret" value={f.retentionMonths} onChange={(e) => setF({ ...f, retentionMonths: e.target.value })}>
              {[12, 24, 36, 60].map((m) => (
                <option key={m} value={m}>
                  {m} meses
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Encarregado (DPO)" htmlFor="pp-dpo" hint="A pessoa que responde pelos dados na loja.">
            <Input id="pp-dpo" value={f.dpoName} onChange={(e) => setF({ ...f, dpoName: e.target.value })} />
          </Field>
          <Field label="E-mail do encarregado" htmlFor="pp-dpoe">
            <Input id="pp-dpoe" type="email" value={f.dpoEmail} onChange={(e) => setF({ ...f, dpoEmail: e.target.value })} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!dirty || pending} onClick={save}>
            Salvar
          </Button>
          <Button disabled={dirty || pending} onClick={publish}>
            {policy.publishedAt ? "Publicar nova versão" : "Publicar política"}
          </Button>
          <a href={`/privacidade/${slug}`} target="_blank" rel="noopener" className="inline-flex h-10 items-center px-2 text-sm font-medium text-brand-700 hover:underline">
            Ver página pública
          </a>
        </div>
        <p className="text-[13px] text-ink-3">
          Os clientes leem a política e fazem pedidos sobre os próprios dados (ver, corrigir ou apagar) em /privacidade/{slug}. Cada pedido aparece em “Pedidos em aberto”, com prazo de resposta de 15 dias. Revise o texto com a assessoria jurídica da loja.
        </p>
      </CardBody>
    </Card>
  );
}

function ConsentsCard({ rows }: { rows: Any[] }) {
  return (
    <Card>
      <CardHeader title="Registro de consentimentos" subtitle="Quem aceitou ou recusou o quê, quando, por onde e sob qual versão da política. Serve de prova em caso de questionamento." icon={<ShieldCheck className="size-4" />} />
      <Table>
        <thead>
          <tr>
            <Th>Quando</Th>
            <Th>Quem</Th>
            <Th>O quê</Th>
            <Th>Por onde</Th>
            <Th>Versão</Th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <Td colSpan={5}>
                <EmptyState title="Nenhum consentimento registrado ainda" description="Aceites no chat do site, descadastros e mudanças de permissão de marketing aparecem aqui." />
              </Td>
            </tr>
          )}
          {rows.map((r) => (
            <Tr key={r.id}>
              <Td className="whitespace-nowrap text-ink-3">{formatDateTime(r.createdAt)}</Td>
              <Td>
                {r.customerId ? (
                  <Link href={`/crm/clientes/${r.customerId}`} className="font-medium hover:underline">
                    {r.customerName ?? "Cliente"}
                  </Link>
                ) : (
                  <span className="font-medium">Visitante</span>
                )}
                {r.email && <span className="block text-xs text-ink-3">{r.email}</span>}
              </Td>
              <Td>{CONSENT_KIND[r.kind] ?? r.kind}</Td>
              <Td className="whitespace-nowrap">{CONSENT_SOURCE[r.source] ?? r.source}</Td>
              <Td className="whitespace-nowrap text-ink-3">{r.policyVersion}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}

function PrivacyRequestModal({ req, onClose }: { req: Any; onClose: () => void }) {
  const { run, pending } = useAction();
  const [customerId, setCustomerId] = useState<string>(req.customerId ?? (req.candidates.length === 1 ? req.candidates[0].id : ""));
  const [checked, setChecked] = useState<boolean>(req.identityChecked);
  const [resolution, setResolution] = useState<string>(req.resolution ?? "");
  const closed = req.status === "CONCLUIDO" || req.status === "RECUSADO";
  const save = (status?: string) =>
    run(() => api(`/api/privacy-requests/${req.id}`, { method: "PUT", body: { customerId: customerId || null, identityChecked: checked, resolution, ...(status ? { status } : {}) } }), status === "CONCLUIDO" ? "Pedido concluído." : status === "RECUSADO" ? "Pedido recusado." : "Pedido atualizado.").then((r) => {
      if (r) onClose();
    });
  const guide: Record<string, string> = {
    ACESSO: "Confirme a identidade, abra o cliente e use “Exportar dados do cliente (JSON)”. Envie o arquivo ao titular por canal seguro.",
    CORRECAO: "Confirme a identidade e edite o cadastro do cliente no CRM.",
    EXCLUSAO: "Confirme a identidade, escolha o cliente e conclua: o Jett apaga nome, e-mail, telefone e mensagens (somente administradores). Pedidos e valores ficam guardados sem identificação, como exige a lei. O titular recebe a resposta por e-mail.",
    REVOGAR_MARKETING: "Confirme a identidade, escolha o cliente e conclua: o marketing é desligado e fica registrado. O titular recebe a resposta por e-mail.",
    OUTRO: "Leia os detalhes e responda ao titular pelo e-mail informado.",
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Pedido nº ${req.number} — ${PRIVACY_TYPE_LABEL[req.type] ?? req.type}`}
      description={`Recebido em ${formatDateTime(req.createdAt)} · responder até ${formatDate(req.dueAt)}`}
      footer={
        closed ? (
          <Button onClick={onClose}>Fechar</Button>
        ) : (
          <>
            <Button variant="ghost" disabled={pending} onClick={() => save("RECUSADO")}>
              Recusar
            </Button>
            <Button variant="secondary" disabled={pending} onClick={() => save("EM_ANDAMENTO")}>
              Salvar andamento
            </Button>
            <Button disabled={pending || !resolution.trim()} onClick={() => save("CONCLUIDO")}>
              Concluir
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4 text-sm">
        {!closed && <p className="text-[13px] text-ink-3">Ao concluir ou recusar, a resposta abaixo vai por e-mail para {req.email}.</p>}
        <div className="rounded-lg border border-line p-3">
          <p className="font-medium">{req.name}</p>
          <p className="text-xs text-ink-3">
            {req.email}
            {req.phone ? ` · ${req.phone}` : ""}
          </p>
          {req.details && <p className="mt-2 whitespace-pre-wrap text-ink-2">{req.details}</p>}
          <p className="mt-2 text-[11px] text-ink-3">Dados digitados no formulário público, sem verificação.</p>
        </div>
        <Notice tone="info" title="Como atender">
          {guide[req.type] ?? guide.OUTRO}
        </Notice>
        <Field label="Cliente correspondente" htmlFor="pr-cust" hint={req.candidates.length ? "Clientes com o mesmo e-mail." : "Nenhum cliente com este e-mail no cadastro."}>
          <div className="flex gap-2">
            <Select id="pr-cust" value={customerId} onChange={(e) => setCustomerId(e.target.value)} disabled={closed}>
              <option value="">Nenhum</option>
              {req.candidates.map((c: Any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            {customerId && (
              <ButtonLink href={`/crm/clientes/${customerId}`} variant="secondary">
                Abrir cliente
              </ButtonLink>
            )}
          </div>
        </Field>
        <Checkbox label="Identidade do titular conferida" hint="Ex.: confirmação respondida do e-mail do cadastro, número de um pedido ou documento apresentado na loja." checked={checked} onChange={setChecked} />
        <Field label="Resposta dada ao titular" htmlFor="pr-res" hint="Obrigatória para concluir ou recusar. Fica registrada como comprovação.">
          <Textarea id="pr-res" rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} disabled={closed} />
        </Field>
      </div>
    </Modal>
  );
}
