import { notFound } from "next/navigation";
import { getAIProvider } from "@/server/ai/provider";
import { privacyInfo } from "@/server/services/public-chat";
import { AppError } from "@/server/errors";
import { PrivacyRequestForm } from "./PrivacyRequestForm";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  try {
    const i = await privacyInfo((await params).slug);
    return { title: `Aviso de privacidade · ${i.name}` };
  } catch {
    return { title: "Aviso de privacidade" };
  }
}

/** Aviso de privacidade do atendimento (LGPD). Texto-base: a loja deve revisá-lo com a sua assessoria jurídica. */
export default async function PrivacyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let info: Awaited<ReturnType<typeof privacyInfo>>;
  try {
    info = await privacyInfo(slug);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
  const externalAI = (await getAIProvider()).mode === "provider";
  const contact = [info.email, info.phone].filter(Boolean).join(" · ") || "pelos canais de atendimento da loja";
  return (
    <main className="min-h-screen bg-canvas px-4 py-10">
      <article className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-line bg-surface p-6 text-[15px] leading-relaxed text-ink-2 sm:p-8">
        <h1 className="text-2xl font-semibold text-ink">Aviso de privacidade do atendimento</h1>
        <p>
          Este aviso explica como <strong>{info.controller || info.name}</strong> trata os seus dados pessoais quando você usa o atendimento on-line e recebe e-mails da loja, conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).
        </p>
        <section>
          <h2 className="mb-1 font-semibold text-ink">Quais dados usamos</h2>
          <p>Nome, e-mail e telefone que você informar, o conteúdo das mensagens e, se você for cliente, os dados dos seus pedidos necessários para responder. Registros técnicos (como data e hora de acesso) são mantidos para segurança.</p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-ink">Para que usamos</h2>
          <p>Para responder às suas perguntas, acompanhar pedidos, trocas e solicitações, e melhorar o atendimento. Se você informar e-mail ou telefone, a loja guarda esses dados no cadastro de clientes para continuar o atendimento depois. Comunicações de marketing só são enviadas com a sua autorização, e você pode cancelá-las a qualquer momento pelo link presente em cada e-mail.</p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-ink">Assistente virtual</h2>
          <p>
            O primeiro atendimento é feito por uma assistente virtual (inteligência artificial) que consulta apenas informações autorizadas, como preços, disponibilidade e políticas da loja. Ela não faz compras, não concede descontos e não confirma trocas: essas decisões são sempre de uma pessoa da equipe.
            {externalAI && " Para redigir as respostas, as mensagens podem ser processadas por um fornecedor de inteligência artificial contratado pela loja, que pode estar fora do Brasil, com obrigações de confidencialidade."}
          </p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-ink">Com quem compartilhamos</h2>
          <p>Somente com fornecedores necessários para operar o atendimento (hospedagem do sistema, envio de e-mails{externalAI ? ", inteligência artificial" : ""}). Não vendemos os seus dados.</p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-ink">Por quanto tempo</h2>
          <p>Pelo tempo necessário para o atendimento e para cumprir obrigações legais: até {info.retentionMonths} meses depois do seu último contato ou compra. Depois disso, os dados são excluídos ou anonimizados. Pedidos e valores de compras podem ser guardados pelo prazo exigido em lei.</p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-ink">Seus direitos</h2>
          <p>Você pode pedir confirmação de tratamento, acesso, correção, exclusão, portabilidade e informações sobre compartilhamento, além de revogar consentimentos, pelo formulário abaixo ou falando com a loja: {contact}.</p>
        </section>
        {(info.dpoName || info.dpoEmail) && (
          <section>
            <h2 className="mb-1 font-semibold text-ink">Encarregado pelos dados (DPO)</h2>
            <p>
              {info.dpoName}
              {info.dpoEmail && (
                <>
                  {info.dpoName ? " · " : ""}
                  <a href={`mailto:${info.dpoEmail}`} className="underline">
                    {info.dpoEmail}
                  </a>
                </>
              )}
            </p>
          </section>
        )}
        <section id="pedido" className="border-t border-line-2 pt-5">
          <h2 className="mb-1 font-semibold text-ink">Fazer um pedido sobre os seus dados</h2>
          <p className="mb-3 text-sm">A loja confirma a sua identidade antes de entregar ou apagar dados, e responde em até 15 dias. Pedidos e valores de compras podem ser guardados pelo prazo exigido em lei, sem uso para outras finalidades.</p>
          <PrivacyRequestForm slug={slug} />
        </section>
        <p className="border-t border-line-2 pt-4 text-xs text-ink-3">
          Versão: privacidade-v{info.version}
          {info.publishedAt ? `, publicada em ${new Date(info.publishedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}.
        </p>
      </article>
    </main>
  );
}
