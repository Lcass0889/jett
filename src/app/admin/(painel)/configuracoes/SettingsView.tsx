"use client";

import { useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, Circle, Clock, Copy, Globe, KeyRound, Mail, Play, Send, Store, Trash2, UserPlus, Zap } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Modal, Notice, PageHeader, Select, Table, Tabs, Td, Th, Tr, cx, useToast } from "@/components/ui";
import type { PlatformConfigData } from "@/server/platform/admin-config";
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
  config: PlatformConfigData;
};

const TABS = [
  { key: "prontidao", label: "Prontidão" },
  { key: "geral", label: "Site e avisos" },
  { key: "ia", label: "IA" },
  { key: "email", label: "E-mail" },
  { key: "lojas", label: "Lojas virtuais" },
  { key: "agendador", label: "Agendador" },
  { key: "cobranca", label: "Cobrança e plano" },
  { key: "equipe", label: "Equipe do painel" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export function SettingsView({ d, meId }: { d: SettingsData; meId: string }) {
  const [tab, setTab] = useState<TabKey>("prontidao");
  const missing = d.config.readiness.filter((r) => !r.ok && r.level === "obrigatorio").length;
  return (
    <div className="space-y-5">
      <PageHeader title="Configurações" subtitle="Tudo o que precisa estar pronto para o Jett funcionar para todas as lojas. Senhas e chaves ficam guardadas cifradas e nunca aparecem de novo." />
      <Tabs
        active={tab}
        onChange={(k) => setTab(k as TabKey)}
        items={TABS.map((t) => ({ key: t.key, label: t.label, ...(t.key === "prontidao" && missing ? { count: missing } : {}) }))}
      />
      {tab === "prontidao" && <Readiness items={d.config.readiness} onGo={(t) => setTab(t as TabKey)} />}
      {tab === "geral" && <GeneralCard g={d.config.general} />}
      {tab === "ia" && <AiTab sv={d.services} />}
      {tab === "email" && <MailCard m={d.config.mail} />}
      {tab === "lojas" && <StoreAppsCard apps={d.config.storeApps} />}
      {tab === "agendador" && <SchedulerCard s={d.config.scheduler} />}
      {tab === "cobranca" && <BillingTab key={JSON.stringify(d.settings)} d={d} />}
      {tab === "equipe" && <TeamTab d={d} meId={meId} />}
    </div>
  );
}

const LEVEL_LABEL = { obrigatorio: "Obrigatório", recomendado: "Recomendado", opcional: "Opcional" } as const;

/** Lista do que está pronto e do que falta, com o atalho para a aba que resolve. */
function Readiness({ items, onGo }: { items: SettingsData["config"]["readiness"]; onGo: (tab: string) => void }) {
  const req = items.filter((i) => i.level === "obrigatorio");
  const okReq = req.filter((i) => i.ok).length;
  const groups = (["obrigatorio", "recomendado", "opcional"] as const).map((lv) => ({ lv, rows: items.filter((i) => i.level === lv) }));
  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="flex flex-wrap items-center gap-4">
          <span className={cx("grid size-12 shrink-0 place-items-center rounded-full", okReq === req.length ? "bg-ok-50 text-ok" : "bg-warn-50 text-warn")}>
            {okReq === req.length ? <CheckCircle2 className="size-6" aria-hidden /> : <AlertTriangle className="size-6" aria-hidden />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold text-ink">{okReq === req.length ? "Tudo o que é obrigatório está pronto" : `Falta${req.length - okReq === 1 ? "" : "m"} ${req.length - okReq} ${req.length - okReq === 1 ? "item obrigatório" : "itens obrigatórios"}`}</p>
            <p className="text-sm text-ink-2">
              {okReq} de {req.length} obrigatórios prontos. Os recomendados e opcionais melhoram a experiência das lojas.
            </p>
          </div>
        </CardBody>
      </Card>
      {groups.map(({ lv, rows }) => (
        <Card key={lv}>
          <CardHeader title={LEVEL_LABEL[lv]} />
          <ul className="divide-y divide-line-2 border-t border-line-2">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                {r.ok ? <CheckCircle2 className="size-5 shrink-0 text-ok" aria-label="Pronto" /> : <Circle className={cx("size-5 shrink-0", lv === "obrigatorio" ? "text-bad" : "text-ink-3")} aria-label="Falta" />}
                <div className="min-w-[min(100%,16rem)] flex-1">
                  <p className="font-medium text-ink">{r.title}</p>
                  <p className="break-words text-[13px] text-ink-3">{r.detail}</p>
                </div>
                {!r.ok && (
                  <Button size="sm" variant="secondary" onClick={() => onGo(r.tab)}>
                    Resolver
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

const SOURCE_BADGE = (src: "painel" | "servidor" | null) =>
  src === "painel" ? <Badge tone="success">Salvo neste painel</Badge> : src === "servidor" ? <Badge tone="info">Da hospedagem (Vercel)</Badge> : <Badge tone="warning">Não configurado</Badge>;

type EnvView = SettingsData["config"]["general"]["APP_URL"];

/** Campo de configuração: mostra o valor (ou só o final, se for secreto) e de onde ele vem. */
function EnvField({ v, value, onChange, type = "text", placeholder, hint }: { v: EnvView; value: string; onChange: (s: string) => void; type?: string; placeholder?: string; hint?: React.ReactNode }) {
  return (
    <Field label={v.label} htmlFor={`env-${v.name}`} hint={hint ?? (v.secret ? (v.hint ? `Guardada: ${v.hint}. Deixe em branco para manter.` : "Fica guardada cifrada e não aparece de novo.") : undefined)}>
      <Input id={`env-${v.name}`} type={v.secret ? "password" : type} autoComplete="off" spellCheck={false} placeholder={v.secret ? (v.hint ?? placeholder) : placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <span className="mt-1 flex">{SOURCE_BADGE(v.source)}</span>
      {v.unreadable && <span className="mt-1 block text-xs text-warn">O valor guardado não abre mais (o segredo do servidor mudou): salve de novo.</span>}
    </Field>
  );
}

function GeneralCard({ g }: { g: SettingsData["config"]["general"] }) {
  const { cmd, pending } = useAdminCmd();
  const init = { APP_URL: g.APP_URL.value ?? "", AI_DAILY_LIMIT: g.AI_DAILY_LIMIT.value ?? "", PLATFORM_ADMIN_EMAILS: g.PLATFORM_ADMIN_EMAILS.value ?? "" };
  const [f, setF] = useState(init);
  const dirty = JSON.stringify(f) !== JSON.stringify(init);
  return (
    <Card>
      <CardHeader title="Site e avisos" subtitle="Valem para todas as lojas." icon={<Globe className="size-4" />} />
      <CardBody>
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            cmd({ type: "saveGeneral", general: f });
          }}
        >
          <div className="md:col-span-2">
            <EnvField v={g.APP_URL} value={f.APP_URL} onChange={(x) => setF({ ...f, APP_URL: x })} placeholder="https://jett-lovat.vercel.app" hint="Os links dos e-mails (convites, senha nova, descadastro, cobrança) apontam para este endereço." />
          </div>
          <EnvField v={g.AI_DAILY_LIMIT} value={f.AI_DAILY_LIMIT} onChange={(x) => setF({ ...f, AI_DAILY_LIMIT: x })} placeholder="1000" hint="Respostas redigidas pela IA por loja em 24 h. Acima disso, a loja recebe respostas prontas (sem custo). 0 = sem limite." />
          <EnvField v={g.PLATFORM_ADMIN_EMAILS} value={f.PLATFORM_ADMIN_EMAILS} onChange={(x) => setF({ ...f, PLATFORM_ADMIN_EMAILS: x })} placeholder="financeiro@jett.com.br" hint="Além da equipe do painel, quem recebe os avisos de loja nova e pagamento para conferir. Separe por vírgula." />
          <div className="md:col-span-2">
            <Button type="submit" disabled={!dirty || pending}>
              Salvar
            </Button>
          </div>
        </form>
        <Notice tone="info" className="mt-5" title="O que fica só na Vercel">
          Um segredo não pode ficar aqui, porque protege o próprio painel: <code>SESSION_SECRET</code> (32 caracteres ou mais; protege os logins e as chaves salvas). Opcional: <code>STORE_CREDENTIALS_KEY</code>, uma chave separada para as credenciais das lojas virtuais. Configure em Vercel → Settings → Environment Variables (Production) e depois publique de novo em Deployments → Redeploy: sem isso a variável não vale. Não troque o <code>SESSION_SECRET</code> depois.
        </Notice>
      </CardBody>
    </Card>
  );
}

function AiTab({ sv }: { sv: SettingsData["services"] }) {
  const { cmd, pending } = useAdminCmd();
  return (
    <Card>
      <CardHeader title="IA do atendimento" subtitle="Vale para todas as lojas (vem no plano). As lojas não veem nem mexem nesta parte." icon={<Bot className="size-4" />} actions={<Badge tone={sv.ai.live ? "success" : "warning"}>{sv.ai.live ? "Ligada" : "Modo demonstração"}</Badge>} />
      <CardBody className="space-y-4">
        <AiKeyBox ai={sv.ai} />
        {!sv.ai.live && <p className="text-[13px] text-ink-2">Sem a IA ligada, as lojas recebem respostas prontas do sistema e as conversas difíceis vão para a equipe delas.</p>}
        <Button size="sm" variant="secondary" icon={<Zap className="size-4" />} disabled={pending} onClick={() => cmd({ type: "testAi" })}>
          Testar a IA
        </Button>
      </CardBody>
    </Card>
  );
}

const MAIL_PRESETS = [
  { label: "Gmail / Google Workspace", host: "smtp.gmail.com", port: "465", secure: "true", tip: "Use uma senha de app (myaccount.google.com → Segurança → Senhas de app)." },
  { label: "Resend", host: "smtp.resend.com", port: "465", secure: "true", tip: "Usuário: resend. Senha: a chave da API (re_…)." },
  { label: "Brevo", host: "smtp-relay.brevo.com", port: "587", secure: "false", tip: "Usuário e senha SMTP ficam em Brevo → SMTP e API." },
] as const;

function MailCard({ m }: { m: SettingsData["config"]["mail"] }) {
  const { cmd, pending } = useAdminCmd();
  const init = { MAIL_MODE: (m.MAIL_MODE.value || "simulation") as "smtp" | "simulation", SMTP_HOST: m.SMTP_HOST.value ?? "", SMTP_PORT: m.SMTP_PORT.value ?? "", SMTP_SECURE: (m.SMTP_SECURE.value ?? "") as "" | "true" | "false", SMTP_USER: m.SMTP_USER.value ?? "", SMTP_PASS: "", MAIL_FROM: m.MAIL_FROM.value ?? "" };
  const [f, setF] = useState(init);
  const [tip, setTip] = useState<string | null>(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(init);
  const live = init.MAIL_MODE === "smtp";
  return (
    <Card>
      <CardHeader title="Envio de e-mail" subtitle="Confirmações, convites, senha nova, campanhas e cobranças de todas as lojas saem por aqui." icon={<Mail className="size-4" />} actions={<Badge tone={live ? "success" : "warning"}>{live ? "Enviando de verdade" : "Simulação"}</Badge>} />
      <CardBody className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <span className="self-center text-[13px] text-ink-3">Preencher com:</span>
          {MAIL_PRESETS.map((p) => (
            <Button key={p.label} size="sm" variant="secondary" onClick={() => (setF({ ...f, MAIL_MODE: "smtp", SMTP_HOST: p.host, SMTP_PORT: p.port, SMTP_SECURE: p.secure }), setTip(p.tip))}>
              {p.label}
            </Button>
          ))}
        </div>
        {tip && <Notice tone="info">{tip}</Notice>}
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            cmd({ type: "saveMail", mail: f });
          }}
        >
          <Field label="Modo" htmlFor="m-mode">
            <Select id="m-mode" value={f.MAIL_MODE} onChange={(e) => setF({ ...f, MAIL_MODE: e.target.value as "smtp" | "simulation" })}>
              <option value="smtp">Enviar de verdade (SMTP)</option>
              <option value="simulation">Simulação (nada sai)</option>
            </Select>
          </Field>
          <EnvField v={m.MAIL_FROM} value={f.MAIL_FROM} onChange={(x) => setF({ ...f, MAIL_FROM: x })} placeholder="Jett <naoresponda@seudominio.com.br>" hint="O nome da loja aparece no lugar de “Jett” nos e-mails de cada loja." />
          <EnvField v={m.SMTP_HOST} value={f.SMTP_HOST} onChange={(x) => setF({ ...f, SMTP_HOST: x })} placeholder="smtp.gmail.com" />
          <div className="grid grid-cols-2 gap-4">
            <EnvField v={m.SMTP_PORT} value={f.SMTP_PORT} onChange={(x) => setF({ ...f, SMTP_PORT: x })} placeholder="587" />
            <Field label="Conexão segura" htmlFor="m-sec">
              <Select id="m-sec" value={f.SMTP_SECURE} onChange={(e) => setF({ ...f, SMTP_SECURE: e.target.value as "" | "true" | "false" })}>
                <option value="">Automático pela porta</option>
                <option value="true">SSL (porta 465)</option>
                <option value="false">STARTTLS (porta 587)</option>
              </Select>
            </Field>
          </div>
          <EnvField v={m.SMTP_USER} value={f.SMTP_USER} onChange={(x) => setF({ ...f, SMTP_USER: x })} />
          <EnvField v={m.SMTP_PASS} value={f.SMTP_PASS} onChange={(x) => setF({ ...f, SMTP_PASS: x })} />
          <div className="flex flex-wrap items-center gap-2 md:col-span-2">
            <Button type="submit" disabled={!dirty || pending}>
              {pending ? "Conferindo o servidor…" : f.MAIL_MODE === "smtp" ? "Conferir e salvar" : "Salvar"}
            </Button>
            <Button type="button" variant="secondary" icon={<Send className="size-4" />} disabled={pending || dirty} onClick={() => cmd({ type: "testMail" })}>
              Enviar e-mail de teste para mim
            </Button>
            <span className="text-xs text-ink-3">Antes de salvar, o Jett confere a conexão e o login no servidor de e-mail.</span>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function StoreAppsCard({ apps }: { apps: SettingsData["config"]["storeApps"] }) {
  return (
    <div className="space-y-5">
      <Notice tone="info" title="Como funciona">
        Para as lojas conectarem a loja virtual com um clique, o Jett precisa estar cadastrado como aplicativo em cada plataforma (uma vez, por você). Cadastre lá com os endereços abaixo e cole aqui as chaves que a plataforma der. WooCommerce, VTEX e API própria não precisam disso: cada loja cola as próprias chaves.
      </Notice>
      {apps.map((a) => (
        <StoreAppBox key={a.id} a={a} />
      ))}
    </div>
  );
}

function StoreAppBox({ a }: { a: SettingsData["config"]["storeApps"][number] }) {
  const { cmd, pending } = useAdminCmd();
  const toast = useToast();
  const init = Object.fromEntries(a.fields.map((f) => [f.name, f.secret ? "" : (f.value ?? "")]));
  const [f, setF] = useState<Record<string, string>>(init);
  const dirty = JSON.stringify(f) !== JSON.stringify(init);
  const ready = a.fields.filter((x) => x.name !== "NUVEMSHOP_CHAT_SCRIPT_ID" && x.name !== "TRAY_WEBHOOK_TOKEN").every((x) => x.source);
  const fromPanel = a.fields.some((x) => x.source === "painel");
  return (
    <Card>
      <CardHeader title={a.name} subtitle={a.where} icon={<Store className="size-4" />} actions={<Badge tone={ready ? "success" : "neutral"}>{ready ? "Pronto para conectar" : "Não cadastrado"}</Badge>} />
      <CardBody className="space-y-4">
        <div className="space-y-2 rounded-xl border border-line-2 p-4">
          <p className="text-[13px] font-semibold text-ink">Endereços para colar no cadastro do aplicativo</p>
          {a.urls.map((u) => (
            <div key={u.label} className="space-y-1 text-[13px]">
              <p className="text-ink-3">{u.label}</p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-md bg-canvas px-2 py-1.5 font-mono text-[12px] text-ink">{u.value}</code>
                <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => navigator.clipboard?.writeText(u.value).then(() => toast("Copiado.", "success"))}>
                  Copiar
                </Button>
              </div>
            </div>
          ))}
        </div>
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            cmd({ type: "saveStoreApp", app: a.id, values: f });
          }}
        >
          {a.fields.map((x) => (
            <EnvField key={x.name} v={x} value={f[x.name] ?? ""} onChange={(val) => setF({ ...f, [x.name]: val })} />
          ))}
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <Button type="submit" disabled={!dirty || pending}>
              Salvar
            </Button>
            {fromPanel && (
              <Button type="button" variant="ghost" icon={<Trash2 className="size-4" />} disabled={pending} onClick={() => cmd({ type: "removeStoreApp", app: a.id })}>
                Remover do painel
              </Button>
            )}
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function SchedulerCard({ s }: { s: SettingsData["config"]["scheduler"] }) {
  const { cmd, pending } = useAdminCmd();
  return (
    <Card>
      <CardHeader
        title="Agendador das automações"
        subtitle="A cada 10 minutos, o próprio banco (Supabase) chama o Jett para rodar as automações das lojas, os e-mails agendados e conferir as lojas virtuais. Sem custo."
        icon={<Clock className="size-4" />}
        actions={<Badge tone={s.on ? "success" : "warning"}>{s.on ? "Ligado" : "Desligado"}</Badge>}
      />
      <CardBody className="space-y-4">
        {!s.available && s.reason && <Notice tone="warning">{s.reason}</Notice>}
        {!s.on && s.available && <p className="text-sm text-ink-2">Desligado, as automações rodam só uma vez por dia (reserva da Vercel): um lembrete de carrinho de “3 horas depois” sairia no dia seguinte.</p>}
        <div className="flex flex-wrap gap-2">
          {s.on ? (
            <Button variant="secondary" disabled={pending} onClick={() => cmd({ type: "schedulerOff" })}>
              Desligar
            </Button>
          ) : (
            <Button disabled={pending || !s.available} onClick={() => cmd({ type: "schedulerOn" })}>
              Ligar o agendador
            </Button>
          )}
          <Button variant="secondary" icon={<Play className="size-4" />} disabled={pending} onClick={() => cmd({ type: "runTick" })}>
            Rodar uma rodada agora
          </Button>
        </div>
        {s.runs.length > 0 && (
          <Table>
            <thead>
              <tr>
                <Th>Quando</Th>
                <Th>Resultado</Th>
              </tr>
            </thead>
            <tbody>
              {s.runs.map((r) => (
                <Tr key={r.at}>
                  <Td className="whitespace-nowrap text-ink-3">{fmtDateTime(r.at)}</Td>
                  <Td>{r.ok ? <Badge tone="success">{r.message}</Badge> : <span className="text-bad">{r.message}</span>}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {"lastHttp" in s && s.lastHttp && (
          <p className="text-[13px] text-ink-3">
            Última resposta do Jett ao agendador: {s.lastHttp.status === 200 ? "certa (200)" : `código ${s.lastHttp.status ?? "sem resposta"}`} em {fmtDateTime(s.lastHttp.at)}.
          </p>
        )}
        <p className="text-xs text-ink-3">Ao ligar, o painel cria uma senha nova para o agendador e guarda no cofre do Supabase. Nada precisa ser feito na Vercel.</p>
      </CardBody>
    </Card>
  );
}

function BillingTab({ d }: { d: SettingsData }) {
  const { cmd, pending } = useAdminCmd();
  const [s, setS] = useState(d.settings);
  const dirty = JSON.stringify(s) !== JSON.stringify(d.settings);
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Recebimento por Pix" subtitle={`Aparece nas faturas das lojas e no e-mail de cobrança. Cobrança: ${d.mode === "manual" ? "manual (você confirma cada Pix em Pagamentos)" : "simulação"}.`} />
        <CardBody>
          {!d.settings.pixKey && <Notice tone="warning" className="mb-4">Sem chave Pix, as lojas não sabem como pagar. Preencha antes de divulgar.</Notice>}
          <form
            className="grid gap-4 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              cmd({ type: "saveSettings", settings: s });
            }}
          >
            <Field label="Chave Pix" htmlFor="c-pix" hint="CPF, CNPJ, e-mail, telefone ou chave aleatória. Também dá para colar o código Pix Copia e Cola.">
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
      <PlanCard d={d} />
    </div>
  );
}

function PlanCard({ d }: { d: SettingsData }) {
  return (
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
  );
}

function TeamTab({ d, meId }: { d: SettingsData; meId: string }) {
  const { cmd, pending } = useAdminCmd();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [na, setNa] = useState({ name: "", email: "" });
  const [created, setCreated] = useState<{ email: string; tempPassword: string } | null>(null);
  return (
    <div className="space-y-5">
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
