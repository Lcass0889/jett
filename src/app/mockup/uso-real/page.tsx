"use client";

import { B } from "@/mockup/MockShell";

import Link from "next/link";
import { ArrowRight, Check, CircleDashed, ExternalLink, KeyRound, LogIn, Mail, MessageCircle, Rocket, ShieldCheck, UserPlus, UserRound } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Notice, PageHeader, cx } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { goLiveChecklist, readReal } from "@/mockup/extra-real";

const PUB = "/mockup-publico";

export default function UsoRealPage() {
  const { state } = useMock();
  const items = goLiveChecklist(state);
  const r = readReal(state);
  const done = items.filter((i) => i.done).length;
  const mariana = state.customers.find((c) => c.email === "mariana@example.com");
  const pendingInvite = r.invites.find((i) => i.state === "PENDENTE");

  const screens = [
    { icon: <Rocket className="size-4" />, title: "Cadastro da empresa", desc: "Como uma loja nova cria a conta e o primeiro administrador.", href: `${PUB}/cadastro` },
    { icon: <LogIn className="size-4" />, title: "Entrar e esqueci a senha", desc: "Tela de entrada sem contas de demonstração.", href: `${PUB}/entrar` },
    { icon: <UserPlus className="size-4" />, title: "Aceitar convite", desc: pendingInvite ? `Convite para ${pendingInvite.name}.` : "Crie um convite em Equipe e acesso para ver esta tela.", href: pendingInvite ? `${PUB}/convite/${pendingInvite.id}` : `${B}/configuracoes?tab=usuarios`, internal: !pendingInvite },
    { icon: <MessageCircle className="size-4" />, title: "Chat do cliente", desc: r.chat.enabled ? "Converse como cliente; a equipe responde no Atendimento." : "Abra o chat em Integrações (exige a política publicada).", href: `${PUB}/chat/${r.chat.slug}` },
    { icon: <Mail className="size-4" />, title: "Descadastro de marketing", desc: "O link que vai no rodapé de toda campanha (exemplo: Mariana F.).", href: mariana ? `${PUB}/descadastro/${mariana.id}` : `${PUB}/privacidade` },
    { icon: <ShieldCheck className="size-4" />, title: "Privacidade (LGPD)", desc: "Política pública e formulário para o cliente pedir ou apagar os próprios dados.", href: `${PUB}/privacidade` },
  ];

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        title="Colocar em uso real"
        subtitle="Como o Jett funciona no dia a dia, com a equipe e os clientes da loja. Nesta demonstração tudo é simulado: nenhum e-mail sai, nenhuma IA externa é chamada e nada é publicado."
      />

      <Card className="mb-5">
        <CardHeader title="Passos para começar" subtitle={`${done} de ${items.length} prontos nesta demonstração`} icon={<Check className="size-4" />} />
        <div className="px-5 pb-1">
          <div className="h-2 overflow-hidden rounded-full bg-line-2" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={items.length} aria-label="Passos concluídos">
            <div className="h-full origin-left rounded-full bg-ok transition-transform duration-300 ease-[var(--ease-out)] un:transition-none" style={{ transform: `scaleX(${done / items.length})` }} />
          </div>
        </div>
        <ol className="divide-y divide-line-2">
          {items.map((it, n) => (
            <li key={it.key} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 gap-3">
                <span className={cx("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold", it.done ? "bg-ok text-white" : "border border-line text-ink-3")}>{it.done ? <Check className="size-3.5" aria-label="Pronto" /> : n + 1}</span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                    {it.title}
                    {it.who === "VOCE" ? (
                      <Badge tone="purple" icon={<UserRound className="size-3" />}>
                        Na implantação
                      </Badge>
                    ) : (
                      !it.done && <Badge tone="neutral" icon={<CircleDashed className="size-3" />}>Nas Configurações</Badge>
                    )}
                  </p>
                  <p className="text-[13px] text-ink-3">{it.detail}</p>
                </div>
              </div>
              {it.href && (
                <Link href={it.href} className="inline-flex shrink-0 items-center gap-1 self-start text-sm font-medium text-brand-700 hover:underline sm:self-center">
                  {it.done ? "Ver" : "Fazer agora"} <ArrowRight className="size-4" />
                </Link>
              )}
            </li>
          ))}
        </ol>
      </Card>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-3">Veja como o cliente da loja usa</h2>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {screens.map((sc) =>
          sc.internal ? (
            <Link key={sc.title} href={sc.href} className="group rounded-xl border border-line bg-surface p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/40">
              <ScreenBody {...sc} />
            </Link>
          ) : (
            <a key={sc.title} href={sc.href} target="_blank" rel="noreferrer" className="group rounded-xl border border-line bg-surface p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/40">
              <ScreenBody {...sc} external />
            </a>
          ),
        )}
      </div>
      <p className="mb-5 text-[13px] text-ink-3">
        As telas para clientes aparecem sem o menu da equipe. Dentro do sistema, as novidades ficam em Configurações: <Link className="text-brand-700 hover:underline" href={`${B}/configuracoes?tab=usuarios`}>Equipe e acesso</Link>, <Link className="text-brand-700 hover:underline" href={`${B}/configuracoes?tab=integracoes`}>Integrações</Link> e <Link className="text-brand-700 hover:underline" href={`${B}/configuracoes?tab=privacidade`}>Privacidade (LGPD)</Link>.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Na implantação" subtitle="Feito uma vez, junto com a loja" icon={<KeyRound className="size-4" />} />
          <CardBody>
            <ul className="space-y-2 text-sm text-ink-2">
              <li>• Contratar hospedagem com banco de dados, provedor de IA e serviço de envio de e-mail.</li>
              <li>• Guardar as chaves de acesso no servidor, nunca em uma tela ou planilha.</li>
              <li>• Configurar o domínio da loja para os e-mails não caírem no spam (SPF, DKIM e DMARC).</li>
              <li>• Revisar a política de privacidade com um advogado ou contador.</li>
              <li>• Importar produtos, saldos e clientes e publicar o sistema com HTTPS.</li>
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="O que a loja ganha" icon={<Rocket className="size-4" />} />
          <CardBody>
            <ul className="space-y-2 text-sm text-ink-2">
              <li>• Cada pessoa da equipe com o próprio acesso, criado por convite.</li>
              <li>• Chat no site que responde na hora e passa para a equipe quando precisa.</li>
              <li>• IA com limite de gasto que nunca dá desconto, nunca confirma troca e não revela custos.</li>
              <li>• E-mails saindo do domínio da loja, sempre aprovados antes do envio.</li>
              <li>• Clientes no controle dos próprios dados, como pede a LGPD.</li>
            </ul>
          </CardBody>
        </Card>
      </div>
      <Notice tone="info" className="mt-5" title="Sobre esta demonstração">
        Os dados são fictícios e ficam só neste navegador. Para recomeçar do zero, use “Restaurar dados de demonstração” no menu do usuário.
      </Notice>
    </div>
  );
}

function ScreenBody({ icon, title, desc, external }: { icon: React.ReactNode; title: string; desc: string; external?: boolean }) {
  return (
    <>
      <p className="flex items-center justify-between gap-2 text-sm font-semibold text-ink">
        <span className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-brand-50 text-brand-700">{icon}</span>
          {title}
        </span>
        {external ? <ExternalLink className="size-4 text-ink-3 group-hover:text-brand-700" aria-label="Abre em outra aba" /> : <ArrowRight className="size-4 text-ink-3 group-hover:text-brand-700" />}
      </p>
      <p className="mt-2 text-[13px] text-ink-3">{desc}</p>
    </>
  );
}
