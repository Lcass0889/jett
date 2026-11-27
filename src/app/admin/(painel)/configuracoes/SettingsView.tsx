"use client";

import { useState } from "react";
import { Bot, Copy, Mail, Send, UserPlus, Zap } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Modal, Notice, PageHeader, Table, Td, Th, Tr, useToast } from "@/components/ui";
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
  services: { ai: { live: boolean; provider: string; model: string; keyFound: boolean }; mail: { live: boolean; host: string | null; from: string | null } };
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
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-line-2 p-4">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
              <Bot className="size-4" /> IA no atendimento
              <Badge tone={sv.ai.live ? "success" : "warning"}>{sv.ai.live ? "Ligada" : "Modo demonstração"}</Badge>
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-ink-3">Provedor</dt>
              <dd className="text-ink">{sv.ai.provider}</dd>
              <dt className="text-ink-3">Modelo</dt>
              <dd className="break-all text-ink">{sv.ai.model || "—"}</dd>
              <dt className="text-ink-3">Chave</dt>
              <dd>{sv.ai.keyFound ? <Badge tone="success">Encontrada no servidor</Badge> : <Badge tone="warning">Não encontrada</Badge>}</dd>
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
          Chaves e senhas ficam guardadas {where} e nunca aparecem nesta tela.
          {!demo && (
            <>
              {" "}
              Variáveis: <code>AI_MODE</code>, <code>AI_PROVIDER</code>, <code>AI_MODEL</code>, <code>AI_API_KEY</code>; <code>MAIL_MODE</code>, <code>SMTP_HOST</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code>, <code>MAIL_FROM</code>.
            </>
          )}
        </p>
      </CardBody>
    </Card>
  );
}
