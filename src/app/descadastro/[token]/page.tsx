import { unsubscribeInfo } from "@/server/services/unsubscribe";
import { UnsubscribeButton } from "./UnsubscribeButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cancelar e-mails promocionais", robots: { index: false } };

/** A página não descadastra sozinha (leitores de link de antivírus abririam e cancelariam); exige clique. */
export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await unsubscribeInfo(token);
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas p-6">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-sm">
        {!info ? (
          <>
            <h1 className="text-xl font-semibold">Link inválido</h1>
            <p className="mt-2 text-sm text-ink-3">Este link de descadastro não é válido. Se continuar recebendo e-mails, responda a um deles pedindo o cancelamento.</p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">E-mails promocionais de {info.storeName}</h1>
            {info.subscribed ? (
              <>
                <p className="mt-2 text-sm text-ink-2">Olá, {info.firstName}. Confirme abaixo para não receber mais ofertas e campanhas. E-mails sobre os seus pedidos continuam chegando normalmente.</p>
                <UnsubscribeButton token={token} />
              </>
            ) : (
              <p className="mt-2 text-sm text-ink-2">Pronto, {info.firstName}: você não recebe mais e-mails promocionais desta loja.</p>
            )}
            <p className="mt-5 border-t border-line-2 pt-4 text-xs text-ink-3">
              Quer ver, corrigir ou apagar todos os seus dados?{" "}
              <a href={`/privacidade/${info.slug}#pedido`} className="font-medium text-brand-700 underline">
                Faça um pedido de privacidade
              </a>
              .
            </p>
          </>
        )}
      </div>
    </main>
  );
}
