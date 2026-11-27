"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, MailX } from "lucide-react";
import { Button, Card, CardBody, Notice } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { unsubscribe } from "@/mockup/extra-real";
import { PublicFrame } from "../../_components/PublicFrame";

const mask = (e: string | null) => (e ? e.replace(/^(.).*(@.*)$/, "$1***$2") : "seu e-mail");

export default function DescadastroPage() {
  const { id } = useParams<{ id: string }>();
  const { state, run } = useMock();
  const c = state.customers.find((x) => x.id === id);
  const store = state.settings.company.displayName;
  const [done, setDone] = useState(false);

  return (
    <PublicFrame brand="loja">
      <div className="mx-auto max-w-md">
        {!c ? (
          <Notice tone="danger" title="Link inválido">
            Não encontramos esse cadastro. Se continuar recebendo e-mails, responda a qualquer um deles pedindo o descadastro.
          </Notice>
        ) : done || !c.marketingAllowed ? (
          <div className="text-center">
            <CheckCircle2 className="mx-auto size-12 text-ok" aria-hidden />
            <h1 className="mt-3 text-2xl font-semibold text-ink">{done ? "Pronto, descadastrado" : "Você já está descadastrado"}</h1>
            <p className="mt-2 text-sm text-ink-2">
              {mask(c.email)} não vai mais receber promoções e novidades da {store}. E-mails sobre os seus pedidos (confirmação, entrega e trocas) continuam chegando.
            </p>
            <p className="mt-4 text-xs text-ink-3">
              Mudou de ideia? Fale com a loja pelo chat ou por {state.settings.company.email}. Quer apagar todos os seus dados?{" "}
              <Link href="/mockup-publico/privacidade#pedido" className="underline">
                Faça um pedido de privacidade
              </Link>
              .
            </p>
          </div>
        ) : (
          <Card>
            <CardBody className="space-y-4 text-center">
              <MailX className="mx-auto size-10 text-ink-3" aria-hidden />
              <h1 className="text-xl font-semibold text-ink">Parar de receber e-mails de marketing?</h1>
              <p className="text-sm text-ink-2">
                {mask(c.email)} deixará de receber promoções e novidades da {store}. Isso não afeta e-mails sobre os seus pedidos.
              </p>
              <Button
                className="w-full"
                onClick={() => {
                  const r = run((d) => unsubscribe(d, c.id));
                  if (r) setDone(true);
                }}
              >
                Confirmar descadastro
              </Button>
              <p className="text-xs text-ink-3">Um clique, sem precisar entrar em conta nenhuma.</p>
            </CardBody>
          </Card>
        )}
      </div>
    </PublicFrame>
  );
}
