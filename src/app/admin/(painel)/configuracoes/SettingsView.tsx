"use client";

import { useState } from "react";
import { Bot, Copy, KeyRound, Mail, Send, Trash2, UserPlus, Zap } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Modal, Notice, PageHeader, Select, Table, Td, Th, Tr, useToast } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { PLAN_IDS, priceOf, type Plan, type PlanId } from "@/lib/plans";
import { ChangePassword } from "../../_components/ChangePassword";
import { fmtDateTime, useAdminCmd } from "../../_components/shared";
import { useAdminEnv } from "../../_components/env";

export type SettingsData = {
  settings: { pixKey: string; pixHolder: string; contact: string };
  admins: { id: string; name: string; email: string; active: boolean; lastLoginAt: string | null }[];
  mode: string;
  plans: Record<PlanId, Plan>;
  services: {
    ai: {
      live: boolean;
      provider: string;
      model: string;
      keyFound: boolean;
      source: "painel" | "servidor" | null;
      keyHint: string | null;
      keyUnreadable: boolean;
      savedAt: string | null;
      savedBy: string | null;
      models: { value: string; label: string }[];
    };
    mail: { live: boolean; host: string | null; from: string | null };
  };
};

export function SettingsView({ d, meId }: { d: SettingsData; meId: string }) {
  const { cmd, pending } = useAdminCmd();
  const toast = useToast();
  const [s, setS] = useState(d.settings);
  const dirty = JSON.stringify(s) !== JSON.stringify(d.settings);
  const [adding, setAdding] = useState(false);
  const [na, setNa] = useState({ name: "", email: "" });
  const [created, setCreated] = useState<{ email: string; tempPassword: string } | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader title="Configurações" subtitle="Dados de cobrança, planos e quem acessa este painel." />

      <Card>
        <CardHeader title="Recebimento por Pix" subtitle="Aparece nas faturas das lojas e no e-mail de cobrança." />
        <CardBody>
          {!d.settings.pixKey && <Notice tone="warning" className="mb-4">Sem chave Pix, as lojas não sabem como pagar. Preencha antes de divulgar.</Notice>}
          <form
            className="grid gap-4 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              cmd({ type: "saveSettings", settings: s });
            }}
          >
            <Field label="Chave Pix" htmlFor="c-pix" hint="CNPJ, e-mail, telefone ou chave aleatória.">
              <Input id="c-pix" value={s.pixKey} onChange={(e) => setS({ ...s, pixKey: e.target.value })} />
            </Field>
            <Field label="Nome do titular" htmlFor="c-holder">
              <Input id="c-holder" value={s.pixHolder} onChange={(e) => setS({ ...s, pixHolder: e.target.value })} />
            </Field>
            <Field label="Contato de cobrança" htmlFor="c-contact" hint="WhatsApp ou e-mail para dúvidas.">
              <Input id="c-contact" value={s.contact} onChange={(e) => setS({ ...s, contact: e.target.value })} />
            </Field>
            <div className="md:col-span-3">
              <Button type="submit" disabled={!dirty || pending}>
                Salvar
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <ServicesCard sv={d.services} />

      <Card>
        <CardHeader title="Plano" subtitle="Plano único, mensal. Preço e limites atuais. Para mudar, peça ao Claude: eles ficam no código (src/lib/plans.ts) e valem para o site e para o sistema." />
        <Table>
          <thead>
            <tr>
              <Th>Plano</Th>
              <Th className="text-right">Mensal</Th>
              <Th className="text-right">Pessoas</Th>
              <Th className="text-right">Conversas IA/mês</Th>
              <Th className="text-right">E-mails/mês</Th>
              <Th>Agentes</Th>
            </tr>
          </thead>
          <tbody>
            {PLAN_IDS.map((id) => {
              const p = d.plans[id];
              return (
                <Tr key={id}>
                  <Td className="font-medium text-ink">{p.name}</Td>
                  <Td className="text-right font-figures">{formatBRL(priceOf(id, "MENSAL"))}</Td>
                  <Td className="text-right">{p.users ?? "sem limite"}</Td>
                  <Td className="text-right">{p.aiConversations.toLocaleString("pt-BR")}</Td>
                  <Td className="text-right">{p.emails.toLocaleString("pt-BR")}</Td>
                  <Td>{p.agents ? "Sim" : "Assistente único"}</Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader
          title="Equipe do painel"
          subtitle="Quem pode entrar aqui. Cada pessoa recebe uma senha temporária e cria a própria no primeiro acesso."
          actions={
            <Button size="sm" variant="secondary" icon={<UserPlus className="size-4" />} onClick={() => (setAdding(true), setCreated(null), setNa({ name: "", email: "" }))}>
              Adicionar pessoa
            </Button>
          }
        />
        <Table>
          <thead>
            <tr>
              <Th>Pessoa</Th>
              <Th>Último acesso</Th>
              <Th>Situação</Th>
              <Th className="w-[1%]">
                <span className="sr-only">Ações</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {d.admins.map((a) => (
              <Tr key={a.id}>
                <Td>
                  <span className="font-medium text-ink">{a.name}</span>
                  {a.id === meId && <span className="ml-1 text-xs text-ink-3">(você)</span>}
                  <span className="block text-xs text-ink-3">{a.email}</span>
                </Td>
                <Td className="text-sm text-ink-2">{fmtDateTime(a.lastLoginAt)}</Td>
                <Td>{a.active ? <Badge tone="success">Ativo</Badge> : <Badge tone="neutral">Desativado</Badge>}</Td>
                <Td>
                  {a.id !== meId && (
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => cmd({ type: "setAdminActive", id: a.id, active: !a.active })}>
                      {a.active ? "Desativar" : "Reativar"}
                    </Button>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <ChangePassword />

      {adding && (
        <Modal
          open
          onClose={() => setAdding(false)}
          title={created ? "Acesso criado" : "Adicionar pessoa ao painel"}
          footer={
            created ? (
              <Button onClick={() => setAdding(false)}>Fechar</Button>
            ) : (
              <>
                <Button variant="ghost" onClick={() => setAdding(false)}>
                  Cancelar
                </Button>
                <Button
                  disabled={pending}
                  onClick={async () => {
                    const r = await cmd<{ email?: string; tempPassword?: string; message?: string }>({ type: "createAdmin", admin: na }, "Acesso criado.");
                    if (r?.tempPassword && r.email) setCreated({ email: r.email, tempPassword: r.tempPassword });
                  }}
                >
                  Criar acesso
                </Button>
              </>
            )
          }
        >
          {created ? (
            <div className="space-y-3 text-sm text-ink-2">
              <p>
                Login: <strong>{created.email}</strong> em /admin/entrar
              </p>
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2">
                <span className="text-ink-3">Senha temporária:</span>
                <code className="font-mono text-ink">{created.tempPassword}</code>
                <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => navigator.clipboard?.writeText(created.tempPassword).then(() => toast("Senha copiada.", "success"))}>
                  Copiar
                </Button>
              </div>
              <Notice tone="warning">Envie por um canal privado: ela não aparece de novo.</Notice>
            </div>
          ) : (
            <div className="space-y-4">
              <Field label="Nome" htmlFor="na-name">
                <Input id="na-name" value={na.name} onChange={(e) => setNa({ ...na, name: e.target.value })} />
              </Field>
              <Field label="E-mail" htmlFor="na-email">
                <Input id="na-email" type="email" value={na.email} onChange={(e) => setNa({ ...na, email: e.target.value })} />
              </Field>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

/** IA e e-mail: valem para todas as lojas (já vêm no plano). A loja não vê nem altera nada disso. */
function ServicesCard({ sv }: { sv: SettingsData["services"] }) {
  const { cmd, pending } = useAdminCmd();
  const { demo } = useAdminEnv();
  const where = demo ? "no servidor da hospedagem" : "na Vercel → Settings → Environment Variables (depois, um novo deploy)";
  return (
    <Card>
      <CardHeader title="IA e e-mail" subtitle="Incluídos no plano e iguais para todas as lojas. As lojas não veem nem mexem nesta parte." />
      <CardBody>
        <AiKeyBox ai={sv.ai} />
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-line-2 p-4">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
              <Bot className="size-4" /> IA no atendimento
              <Badge tone={sv.ai.live ? "success" : "warning"}>{sv.ai.live ? "Ligada" : "Modo demonstração"}</Badge>
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-ink-3">Provedor</dt>
              <dd className="text-ink">{sv.ai.provider}</dd>
              <dt className="text-ink-3">Modelo</dt>
              <dd className="break-all text-ink">{sv.ai.models.find((m) => m.value === sv.ai.model)?.label.split(" — ")[0] ?? (sv.ai.model || "—")}</dd>
              <dt className="text-ink-3">Chave</dt>
              <dd>
                {sv.ai.source === "painel" ? (
                  <Badge tone="success">Salva neste painel</Badge>
                ) : sv.ai.source === "servidor" ? (
                  <Badge tone="success">Da hospedagem</Badge>
                ) : (
                  <Badge tone="warning">Nenhuma</Badge>
                )}
              </dd>
            </dl>
            {!sv.ai.live && <p className="text-[13px] text-ink-2">Sem a IA ligada, as lojas recebem respostas prontas do sistema e as conversas difíceis vão para a equipe delas.</p>}
            <Button size="sm" variant="secondary" icon={<Zap className="size-4" />} disabled={pending} onClick={() => cmd({ type: "testAi" })}>
              Testar a IA
            </Button>
          </div>
          <div className="space-y-3 rounded-xl border border-line-2 p-4">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
              <Mail className="size-4" /> Envio de e-mail
              <Badge tone={sv.mail.live ? "success" : "warning"}>{sv.mail.live ? "Enviando de verdade" : "Simulação"}</Badge>
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-ink-3">Servidor</dt>
              <dd className="break-all text-ink">{sv.mail.host ?? "—"}</dd>
              <dt className="text-ink-3">Remetente</dt>
              <dd className="break-all text-ink">{sv.mail.from ?? "—"}</dd>
            </dl>
            <p className="text-[13px] text-ink-2">Usado nos e-mails das lojas (confirmações, campanhas) e nas cobranças do Jett.</p>
            <Button size="sm" variant="secondary" icon={<Send className="size-4" />} disabled={pending} onClick={() => cmd({ type: "testMail" })}>
              Enviar e-mail de teste para mim
            </Button>
          </div>
        </div>
        <p className="mt-4 text-xs text-ink-3">
          Os dados do e-mail ficam guardados {where} e nunca aparecem nesta tela.
          {!demo && (
            <>
              {" "}
              Variáveis: <code>MAIL_MODE</code>, <code>SMTP_HOST</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code>, <code>MAIL_FROM</code>.
            </>
          )}
        </p>
      </CardBody>
    </Card>
  );
}

/**
 * Chave da API da Anthropic: alimenta a IA do atendimento de todas as lojas.
 * Ao salvar, o servidor testa a chave antes; depois ela fica cifrada e a tela só mostra o final.
 */
function AiKeyBox({ ai }: { ai: SettingsData["services"]["ai"] }) {
  const { cmd, pending } = useAdminCmd();
  const [key, setKey] = useState("");
  const [model, setModel] = useState(ai.source === "painel" ? ai.model : (ai.models[0]?.value ?? ""));
  const [confirmRemove, setConfirmRemove] = useState(false);
  const saved = ai.source === "painel";
  const canSave = key.trim().length > 0 || (saved && model !== ai.model);
  return (
    <div className="space-y-4 rounded-xl border border-line-2 p-4">
      <div className="space-y-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
          <KeyRound className="size-4" /> Chave da IA
          {saved ? <Badge tone="success">Salva · {ai.keyHint}</Badge> : <Badge tone="warning">Não cadastrada</Badge>}
        </p>
        <p className="text-[13px] text-ink-2">
          Esta chave alimenta a IA do atendimento de <strong>todas as lojas</strong>. Os custos de uso aparecem na sua conta da Anthropic.
          {saved && ai.savedAt && (
            <span className="text-ink-3">
              {" "}
              Salva em {fmtDateTime(ai.savedAt)}
              {ai.savedBy ? ` por ${ai.savedBy}` : ""}.
            </span>
          )}
        </p>
      </div>
      {ai.keyUnreadable && <Notice tone="warning">A chave salva não pode mais ser lida (o segredo do servidor mudou). Cole a chave de novo e salve.</Notice>}
      {!saved && ai.source === "servidor" && <Notice tone="info">Hoje a IA usa a chave das variáveis da hospedagem. Se salvar uma chave aqui, ela passa a valer no lugar.</Notice>}
      <form
        className="grid gap-4 md:grid-cols-[1fr_minmax(0,18rem)]"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await cmd({ type: "saveAiKey", ai: { apiKey: key.trim(), model } });
          if (r) setKey("");
        }}
      >
        <Field label={saved ? "Trocar a chave" : "Chave da API da Anthropic"} htmlFor="ai-key" hint={<>Começa com sk-ant-. Crie em console.anthropic.com → API Keys.{saved ? " Deixe em branco para manter a atual." : ""}</>}>
          <Input id="ai-key" type="password" autoComplete="off" spellCheck={false} placeholder={saved ? (ai.keyHint ?? "") : "sk-ant-..."} value={key} onChange={(e) => setKey(e.target.value)} />
        </Field>
        <Field label="Modelo" htmlFor="ai-model" hint="Para atendimento, o Haiku basta: responde rápido e custa pouco.">
          <Select id="ai-model" value={model} onChange={(e) => setModel(e.target.value)}>
            {ai.models.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex flex-wrap items-center gap-2 md:col-span-2">
          <Button type="submit" disabled={!canSave || pending}>
            {pending ? "Testando a chave…" : saved && !key.trim() ? "Salvar modelo" : "Testar e salvar"}
          </Button>
          {saved && (
            <Button type="button" variant="ghost" icon={<Trash2 className="size-4" />} disabled={pending} onClick={() => setConfirmRemove(true)}>
              Remover chave
            </Button>
          )}
          <span className="text-xs text-ink-3">A chave é testada antes de salvar e fica guardada cifrada. Ninguém consegue vê-la de novo, nem por aqui.</span>
        </div>
      </form>
      {confirmRemove && (
        <Modal
          open
          onClose={() => setConfirmRemove(false)}
          title="Remover a chave da IA?"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmRemove(false)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                disabled={pending}
                onClick={async () => {
                  await cmd({ type: "removeAiKey" });
                  setConfirmRemove(false);
                }}
              >
                Remover
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-2">O atendimento de todas as lojas volta para as respostas prontas do sistema (ou para a chave da hospedagem, se houver) até você salvar outra chave.</p>
        </Modal>
      )}
    </div>
  );
}
