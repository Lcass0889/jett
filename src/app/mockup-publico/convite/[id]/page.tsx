"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, UserPlus } from "lucide-react";
import { Button, Card, CardBody, Checkbox, Field, Input, Notice } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { acceptInvite, inviteStatus, passwordProblems, readReal } from "@/mockup/extra-real";
import { PasswordRules, PublicFrame } from "../../_components/PublicFrame";

export default function ConvitePage() {
  const { id } = useParams<{ id: string }>();
  const { state, run } = useMock();
  const router = useRouter();
  const inv = readReal(state).invites.find((i) => i.id === id);
  const [f, setF] = useState({ name: inv?.name ?? "", password: "", confirm: "", terms: false });
  const [doneUserId, setDoneUserId] = useState<string | null>(null);
  const store = state.settings.company.displayName;

  if (!inv) {
    return (
      <PublicFrame brand="xiters">
        <Notice tone="danger" title="Convite não encontrado">
          O link pode estar incompleto. Peça um novo convite ao administrador da empresa.
        </Notice>
      </PublicFrame>
    );
  }
  const st = inviteStatus(inv);
  const problems = passwordProblems(f.password, inv.email);

  if (doneUserId) {
    return (
      <PublicFrame brand="xiters">
        <div className="mx-auto max-w-md text-center">
          <CheckCircle2 className="mx-auto size-12 text-ok" aria-hidden />
          <h1 className="mt-3 text-2xl font-semibold text-ink">Tudo pronto, {f.name.split(" ")[0]}!</h1>
          <p className="mt-2 text-sm text-ink-2">
            Sua conta na {store} foi criada como {ROLE_LABEL[inv.role].toLowerCase()}. A partir de agora, entre com {inv.email} e a senha que você escolheu.
          </p>
          <Button
            className="mt-6"
            onClick={() => {
              run((d) => (d.currentUserId = doneUserId));
              router.push("/mockup");
            }}
          >
            Entrar no Jett <ArrowRight className="size-4" />
          </Button>
        </div>
      </PublicFrame>
    );
  }

  return (
    <PublicFrame brand="xiters">
      <div className="mx-auto max-w-md">
        <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <UserPlus className="size-5" aria-hidden />
        </span>
        <h1 className="mt-3 text-2xl font-semibold text-ink">Você foi convidado(a) para a {store}</h1>
        <p className="mt-1 text-sm text-ink-3">
          {inv.invitedBy} convidou {inv.email} como <strong>{ROLE_LABEL[inv.role].toLowerCase()}</strong>.
        </p>

        {st !== "PENDENTE" ? (
          <Notice tone={st === "ACEITO" ? "info" : "warning"} className="mt-6" title={st === "ACEITO" ? "Convite já usado" : st === "EXPIRADO" ? "Convite expirado" : "Convite cancelado"}>
            {st === "ACEITO" ? (
              <>
                Entre com seu e-mail e senha.{" "}
                <Link href="/mockup-publico/entrar" className="underline">
                  Ir para a entrada
                </Link>
              </>
            ) : (
              "Peça um novo convite ao administrador da empresa."
            )}
          </Notice>
        ) : (
          <Card className="mt-6">
            <CardBody className="space-y-4">
              <Field label="E-mail" htmlFor="cv-email">
                <Input id="cv-email" value={inv.email} disabled />
              </Field>
              <Field label="Seu nome" htmlFor="cv-nome" required>
                <Input id="cv-nome" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              </Field>
              <Field label="Crie uma senha" htmlFor="cv-pw" required>
                <Input id="cv-pw" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
              </Field>
              <Field label="Repita a senha" htmlFor="cv-pw2" required>
                <Input id="cv-pw2" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
              </Field>
              <PasswordRules problems={problems} typed={f.password.length > 0} />
              <Checkbox
                checked={f.terms}
                onChange={(v) => setF({ ...f, terms: v })}
                label={
                  <>
                    Li e aceito os termos de uso e a{" "}
                    <Link href="/mockup-publico/privacidade" target="_blank" className="text-brand-700 underline">
                      política de privacidade
                    </Link>
                  </>
                }
              />
              <Button
                className="w-full"
                onClick={() => {
                  const u = run((d) => acceptInvite(d, inv.id, { name: f.name, password: f.password, confirm: f.confirm, acceptTerms: f.terms }), "Conta criada.");
                  if (u) setDoneUserId(u.id);
                }}
              >
                Criar minha conta
              </Button>
              <p className="text-center text-xs text-ink-3">Este link vale até {formatDateTime(inv.expiresAt)} e só pode ser usado uma vez.</p>
            </CardBody>
          </Card>
        )}
      </div>
    </PublicFrame>
  );
}
