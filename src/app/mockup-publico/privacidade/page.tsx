"use client";

import { useState } from "react";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { Button, Card, CardBody, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { PRIVACY_TYPE_LABEL, readReal, submitPrivacyRequest, type MPrivacyRequest, type PrivacyType } from "@/mockup/extra-real";
import { PublicFrame, SimHint } from "../_components/PublicFrame";

export default function PrivacidadePage() {
  const { state, run } = useMock();
  const p = readReal(state).privacy;
  const store = p.controllerName || state.settings.company.displayName;
  const [f, setF] = useState({ name: "", email: "", type: "ACESSO" as PrivacyType, detail: "" });
  const [sent, setSent] = useState<MPrivacyRequest | null>(null);

  const sections: [string, React.ReactNode][] = [
    ["Quem cuida dos seus dados", <>A {store} é a responsável pelos dados pessoais tratados neste atendimento. O encarregado de dados é {p.dpoName || "[nome do encarregado]"}, pelo e-mail {p.dpoEmail || "[e-mail de privacidade]"}.</>],
    ["Quais dados coletamos", "Nome, e-mail e, se você informar, telefone; as mensagens do chat; o histórico de pedidos, trocas e atendimentos; e suas escolhas sobre receber e-mails de marketing."],
    ["Para que usamos", "Responder suas perguntas, cuidar dos seus pedidos e trocas, enviar avisos sobre compras e, só se você autorizar, promoções e novidades. Não vendemos seus dados."],
    ["Assistente virtual", "Um assistente virtual responde primeiro e consulta apenas preço, estoque, prazos, políticas da loja e os pedidos do seu cadastro depois que você confirma o e-mail. Ele não dá descontos nem confirma trocas: esses casos vão para uma pessoa da equipe."],
    ["Com quem compartilhamos", "Somente com empresas que prestam serviço para a loja e seguem a LGPD: hospedagem do sistema, o provedor de inteligência artificial que redige as respostas (recebe a mensagem e os dados necessários para aquela resposta) e o serviço de envio de e-mail."],
    ["Por quanto tempo guardamos", `Enquanto você for cliente e por até ${p.retentionMonths} meses depois do último contato. Registros de vendas e notas fiscais são guardados pelo prazo exigido em lei, mesmo após um pedido de exclusão, sem identificar você.`],
    ["Seus direitos", "Você pode saber quais dados temos, corrigir, pedir para apagar, parar de receber marketing a qualquer momento (há um link em todo e-mail promocional) e revogar o consentimento. Use o formulário abaixo."],
  ];

  return (
    <PublicFrame brand="loja">
      <div className="space-y-6">
        {!p.published && (
          <SimHint>
            Rascunho: esta política ainda não foi publicada pela administradora (Configurações → Privacidade). O texto é um modelo e deve ser revisado por um advogado ou contador antes do uso real.
          </SimHint>
        )}
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-brand-700">
            <ShieldCheck className="size-4" aria-hidden /> Privacidade
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-ink">Como a {store} cuida dos seus dados</h1>
          <p className="mt-1 text-sm text-ink-3">
            Versão {p.policyVersion} · atualizada em {formatDate(p.policyUpdatedAt)}
          </p>
        </div>

        <div className="space-y-5">
          {sections.map(([t, body]) => (
            <section key={t}>
              <h2 className="text-base font-semibold text-ink">{t}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">{body}</p>
            </section>
          ))}
        </div>

        <Card id="pedido">
          <CardBody className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Fazer um pedido sobre os seus dados</h2>
              <p className="mt-0.5 text-sm text-ink-3">Respondemos em até 15 dias no e-mail informado.</p>
            </div>
            {sent ? (
              <Notice tone="success" title={`Pedido #${sent.number} recebido`}>
                Vamos responder para {sent.email} até {formatDate(sent.dueAt)}. Para sua segurança, podemos pedir que você confirme que o e-mail é seu.
              </Notice>
            ) : (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const r = run((d) => submitPrivacyRequest(d, f));
                  if (r) setSent(r);
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Seu nome" htmlFor="pr-nome" required>
                    <Input id="pr-nome" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
                  </Field>
                  <Field label="E-mail usado na loja" htmlFor="pr-email" required>
                    <Input id="pr-email" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
                  </Field>
                </div>
                <Field label="O que você precisa?" htmlFor="pr-tipo">
                  <Select id="pr-tipo" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as PrivacyType })}>
                    {(Object.keys(PRIVACY_TYPE_LABEL) as PrivacyType[]).map((k) => (
                      <option key={k} value={k}>
                        {PRIVACY_TYPE_LABEL[k]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Detalhes" htmlFor="pr-det" hint={f.type === "CORRECAO" ? "Diga qual dado está errado e o valor correto." : "Opcional."}>
                  <Textarea id="pr-det" rows={3} value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} />
                </Field>
                <Button type="submit" icon={<CheckCircle2 className="size-4" />}>
                  Enviar pedido
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>
    </PublicFrame>
  );
}
