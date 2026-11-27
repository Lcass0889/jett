"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, KeyRound } from "lucide-react";
import { Button, Card, CardBody, Field, Input, Notice } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { completeReset, passwordProblems, readReal } from "@/mockup/extra-real";
import { PasswordRules, PublicFrame } from "../../_components/PublicFrame";

export default function RedefinirPage() {
  const { id } = useParams<{ id: string }>();
  const { state, run } = useMock();
  const link = readReal(state).resets.find((r) => r.id === id);
  const user = link ? state.users.find((u) => u.id === link.userId) : undefined;
  const [pw, setPw] = useState({ next: "", confirm: "" });
  const [done, setDone] = useState(false);
  const valid = !!link && !link.used && link.expiresAt > new Date().toISOString() && !!user;

  return (
    <PublicFrame brand="xiters">
      <div className="mx-auto max-w-sm">
        {done ? (
          <div className="text-center">
            <CheckCircle2 className="mx-auto size-12 text-ok" aria-hidden />
            <h1 className="mt-3 text-2xl font-semibold text-ink">Senha alterada</h1>
            <p className="mt-2 text-sm text-ink-2">Por segurança, todas as sessões abertas com a sua conta foram encerradas.</p>
            <Link href="/mockup-publico/entrar" className="mt-6 inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-600">
              Entrar
            </Link>
          </div>
        ) : !valid ? (
          <Notice tone="danger" title="Link inválido ou expirado">
            Links de redefinição valem por 1 hora e só uma vez.{" "}
            <Link href="/mockup-publico/entrar" className="underline">
              Peça um novo
            </Link>
            .
          </Notice>
        ) : (
          <>
            <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <KeyRound className="size-5" aria-hidden />
            </span>
            <h1 className="mt-3 text-2xl font-semibold text-ink">Criar nova senha</h1>
            <p className="mt-1 text-sm text-ink-3">Para {user!.email}</p>
            <Card className="mt-6">
              <CardBody className="space-y-4">
                <Field label="Nova senha" htmlFor="r-pw">
                  <Input id="r-pw" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
                </Field>
                <Field label="Repita a nova senha" htmlFor="r-pw2">
                  <Input id="r-pw2" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
                </Field>
                <PasswordRules problems={passwordProblems(pw.next, user!.email)} typed={pw.next.length > 0} />
                <Button
                  className="w-full"
                  onClick={() => {
                    const u = run((d) => completeReset(d, id, pw.next, pw.confirm));
                    if (u) setDone(true);
                  }}
                >
                  Salvar nova senha
                </Button>
              </CardBody>
            </Card>
          </>
        )}
      </div>
    </PublicFrame>
  );
}
