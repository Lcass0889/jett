"use client";

import Link from "next/link";
import { Ban, Bot, History, ShieldCheck, Trash2, Zap } from "lucide-react";
import { AssistantPanel } from "@/components/assistant/AssistantPanel";
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { STAFF_SUGGESTIONS } from "@/lib/ai-intents";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B, useMockAssistant } from "@/mockup/MockShell";

const LEVELS = [
  {
    icon: Zap,
    tone: "success" as const,
    title: "Automático",
    text: "Consultar preço e estoque autorizados, responder dúvidas da base de conhecimento, informar status de pedido ao cliente verificado. Executa após validar identidade, organização, dados e regras.",
  },
  {
    icon: ShieldCheck,
    tone: "warning" as const,
    title: "Com aprovação",
    text: "Enviar e-mail ou campanha, desconto excepcional, devolução ou ajuste de estoque pedido pela IA. Cria proposta ou rascunho; um usuário autorizado aprova e as condições são revalidadas antes de executar.",
  },
  {
    icon: Ban,
    tone: "danger" as const,
    title: "Bloqueado / humano",
    text: "Expor dados de outro cliente, custos ou pagamentos a fornecedores, inventar estoque, burlar política, pagamento/estorno real. Não executa: explica a limitação ou transfere para humano.",
  },
];

export default function AssistentePage() {
  const { state } = useMock();
  const assistant = useMockAssistant();
  const aiActions = state.audit.filter((a) => a.actorType === "AI");

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="Assistente"
        actions={
          <>
            <Badge tone="warning">IA simulada / modo demonstração</Badge>
            {assistant.messages.length > 0 && (
              <Button variant="secondary" size="sm" icon={<Trash2 className="size-4" />} onClick={assistant.clear}>
                Limpar conversa
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="flex h-[calc(100vh-230px)] min-h-[520px] flex-col">
          <CardHeader title="Conversa com o assistente" subtitle="O histórico é compartilhado com o botão “Assistente” do topo" icon={<Bot className="size-4" />} />
          <AssistantPanel
            className="min-h-0 flex-1"
            messages={assistant.messages}
            onSend={assistant.send}
            suggestions={STAFF_SUGGESTIONS}
            modeLabel="IA simulada / modo demonstração — respostas determinísticas a partir dos dados da demonstração. Perguntas fora do conjunto suportado recebem uma mensagem de limitação."
          />
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader title="Níveis de autonomia" subtitle="Aplicados no servidor, independentemente do texto do usuário ou do modelo" icon={<ShieldCheck className="size-4" />} />
            <div className="divide-y divide-line-2">
              {LEVELS.map((l) => (
                <div key={l.title} className="flex gap-3 px-5 py-3">
                  <Badge tone={l.tone} icon={<l.icon className="size-3.5" />} className="h-fit shrink-0">
                    {l.title}
                  </Badge>
                  <p className="text-[13px] leading-relaxed text-ink-2">{l.text}</p>
                </div>
              ))}
            </div>
            <div className="border-t border-line-2 px-5 py-3 text-xs text-ink-3">
              Solicitações pendentes: <Link className="font-medium text-brand-700 hover:underline" href={`${B}/configuracoes?tab=aprovacoes`}>{state.approvals.filter((a) => a.state === "PENDENTE").length} em Aprovações</Link>
            </div>
          </Card>
          <Card>
            <CardHeader title="Histórico de ações da IA" subtitle={`${aiActions.length} registro(s) na auditoria`} icon={<History className="size-4" />} />
            <div className="max-h-[420px] divide-y divide-line-2 overflow-y-auto scroll-thin">
              {aiActions.length === 0 && <EmptyState title="A IA ainda não registrou ações" description="Converse no Atendimento ou com o assistente para gerar registros." />}
              {aiActions.slice(0, 80).map((a) => (
                <div key={a.id} className="px-5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-brand-700">{a.action}</span>
                    <span className="shrink-0 text-[11px] text-ink-3">{formatDateTime(a.at)}</span>
                  </div>
                  <p className="mt-0.5 text-[13px] text-ink-2">
                    {a.entity}
                    {a.detail ? ` — ${a.detail}` : ""}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
