"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Bot, Headset, Lock, MailCheck, RotateCcw, Send, ShieldCheck } from "lucide-react";
import { Button, Card, Checkbox, Field, Input, Textarea, cx } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { useArrivals } from "@/mockup/motion";
import { chatSend, confirmChatCode, readReal, requestChatCode, startChat } from "@/mockup/extra-real";
import { PublicFrame, SimHint, StoreMark } from "../../_components/PublicFrame";

const time = (iso: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export default function ChatPage() {
  const { slug } = useParams<{ slug: string }>();
  const { state, run } = useMock();
  const r = readReal(state);
  const store = state.settings.company.displayName;
  const storageKey = `xiters-chat-${slug}`;
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", message: "", policy: false, marketing: false });
  const [text, setText] = useState("");
  const [code, setCode] = useState<{ message: string; code: string | null } | null>(null);
  const [typed, setTyped] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setSessionId(sessionStorage.getItem(storageKey));
    } catch {
      /* sem armazenamento: começa do zero */
    }
    setLoaded(true);
  }, [storageKey]);

  const session = sessionId ? r.chatSessions.find((x) => x.id === sessionId) : undefined;
  const conv = session ? state.conversations.find((c) => c.id === session.conversationId) : undefined;
  const visible = conv?.messages.filter((m) => m.author !== "SYSTEM") ?? [];
  const isNew = useArrivals(conv?.id ?? "", visible.map((m) => m.id));

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [visible.length]);

  const remember = (id: string | null) => {
    setSessionId(id);
    try {
      if (id) sessionStorage.setItem(storageKey, id);
      else sessionStorage.removeItem(storageKey);
    } catch {
      /* ignora */
    }
  };

  if (!loaded) return null;

  if (!r.chat.enabled || slug !== r.chat.slug) {
    return (
      <PublicFrame brand="loja">
        <div className="mx-auto max-w-md text-center">
          <Lock className="mx-auto size-10 text-ink-3" aria-hidden />
          <h1 className="mt-3 text-xl font-semibold text-ink">Chat indisponível no momento</h1>
          <p className="mt-2 text-sm text-ink-2">
            Fale com a {store} pelo e-mail {state.settings.company.email} ou pelo telefone {state.settings.company.phone}.
          </p>
          <SimHint className="mt-6 text-left">
            O chat desta loja está fechado. Quem liga é a equipe do Jett, no{" "}
            <Link className="underline" href="/mockup-publico/admin/lojas/loja-movimento-demo">
              painel de administração
            </Link>
            .
          </SimHint>
        </div>
      </PublicFrame>
    );
  }

  const statusLine =
    conv?.status === "WAITING_HUMAN"
      ? { icon: <Headset className="size-4" />, text: "Um atendente vai continuar a conversa por aqui. Se precisar sair, respondemos também no seu e-mail.", tone: "warning" as const }
      : conv?.status === "HUMAN"
        ? { icon: <Headset className="size-4" />, text: `Você está falando com ${conv.assignedTo ?? "um atendente"}.`, tone: "success" as const }
        : conv?.status === "RESOLVED"
          ? { icon: <ShieldCheck className="size-4" />, text: "Conversa encerrada. Se escrever de novo, ela é reaberta.", tone: "info" as const }
          : null;

  return (
    <PublicFrame brand="loja" footer={false}>
      <Card className="mx-auto flex h-[calc(100dvh-7.5rem)] max-w-2xl flex-col overflow-hidden sm:h-[calc(100dvh-9rem)]">
        <div className="flex items-center justify-between gap-3 border-b border-line-2 px-4 py-3">
          <div className="min-w-0">
            <StoreMark name={store} />
            <p className="mt-0.5 truncate pl-[42px] text-xs text-ink-3">
              Assistente virtual responde na hora · atendentes {state.settings.company.businessHours.toLowerCase()}
            </p>
          </div>
          {session && (
            <Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => (remember(null), setCode(null))}>
              <span className="hidden sm:inline">Nova conversa</span>
            </Button>
          )}
        </div>

        {!session || !conv ? (
          <div className="flex-1 overflow-y-auto p-4 scroll-thin sm:p-6">
            <Bubble who="AI" name="Assistente virtual" text={r.chat.greeting} />
            <form
              className="mt-6 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const sess = run((d) => startChat(d, { name: f.name, email: f.email, phone: f.phone, acceptPolicy: f.policy, marketing: f.marketing, firstMessage: f.message }));
                if (sess) remember(sess.id);
              }}
            >
              <Field label="Seu nome" htmlFor="ch-nome" required>
                <Input id="ch-nome" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Seu e-mail" htmlFor="ch-email" hint="Para responder se você sair do chat.">
                  <Input id="ch-email" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
                </Field>
                <Field label="Seu telefone ou WhatsApp" htmlFor="ch-fone" hint="Opcional, com DDD.">
                  <Input id="ch-fone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 98765-4321" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
                </Field>
              </div>
              <Field label="Como podemos ajudar?" htmlFor="ch-msg" required>
                <Textarea id="ch-msg" rows={3} placeholder="Ex.: Tem o tênis Run Pro no 42?" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
              </Field>
              <div className="space-y-2 rounded-xl border border-line-2 bg-canvas/60 p-3">
                <Checkbox
                  checked={f.policy}
                  onChange={(v) => setF({ ...f, policy: v })}
                  label={
                    <>
                      Li e aceito a{" "}
                      <Link href="/mockup-publico/privacidade" target="_blank" className="text-brand-700 underline">
                        política de privacidade
                      </Link>
                      . Entendo que um assistente virtual responde primeiro.
                    </>
                  }
                />
                <Checkbox checked={f.marketing} onChange={(v) => setF({ ...f, marketing: v })} label="Quero receber novidades e promoções por e-mail (opcional; dá para cancelar quando quiser)" />
              </div>
              <Button type="submit" className="w-full sm:w-auto" icon={<Send className="size-4" />}>
                Começar conversa
              </Button>
              {r.chat.autoRegister !== false && (
                <SimHint>
                  Quem informa e-mail ou telefone que ainda não está no cadastro vira cliente da loja automaticamente, sem acesso a pedidos até confirmar a identidade. Se o contato já é de um cliente, nada é vinculado: a equipe confirma antes.
                </SimHint>
              )}
            </form>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 scroll-thin sm:p-6" aria-live="polite">
              <Bubble who="AI" name="Assistente virtual" text={r.chat.greeting} />
              {visible.map((m) => (
                <Bubble key={m.id} who={m.author as "CUSTOMER" | "AI" | "AGENT"} name={m.author === "AGENT" ? m.authorName ?? "Atendente" : m.author === "AI" ? "Assistente virtual" : session.name} text={m.content} at={m.at} fresh={isNew(m.id)} />
              ))}
              <div ref={endRef} />
            </div>

            {statusLine && (
              <div className={cx("flex items-start gap-2 border-t px-4 py-2 text-[13px]", statusLine.tone === "warning" ? "border-amber-200 bg-warn-50 text-warn" : statusLine.tone === "success" ? "border-emerald-200 bg-ok-50 text-ok" : "border-line-2 bg-canvas text-ink-2")}>
                <span className="mt-0.5 shrink-0">{statusLine.icon}</span>
                {statusLine.text}
              </div>
            )}

            {!session.verified && session.email && (
              <div className="border-t border-line-2 bg-canvas/60 px-4 py-2.5">
                {code === null ? (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
                    <MailCheck className="size-4 text-ink-3" aria-hidden /> Quer saber de um pedido? Confirme seu e-mail primeiro.
                    <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setCode(run((d) => requestChatCode(d, session.id)) ?? null)}>
                      Enviar código
                    </button>
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[13px] text-ink-2">{code.message}</p>
                    {code.code !== null && (
                    <form
                      className="flex flex-wrap items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const ok = run((d) => confirmChatCode(d, session.id, typed), "E-mail confirmado.");
                        if (ok !== undefined) setCode(null);
                      }}
                    >
                      <label htmlFor="ch-code" className="text-[13px] text-ink-2">
                        Código de 6 dígitos:
                      </label>
                      <Input id="ch-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={typed} onChange={(e) => setTyped(e.target.value)} className="h-8 w-28 text-center font-mono tracking-[0.2em]" />
                      <Button size="sm" type="submit">
                        Confirmar
                      </Button>
                    </form>
                    )}
                    <SimHint>
                      {code.code
                        ? `Na demonstração nenhum e-mail sai. O código seria ${code.code}.`
                        : session.autoRegistered
                          ? "Na demonstração: o cadastro foi criado agora, nesta conversa, então nenhum código é enviado (só vão códigos para e-mails que já estavam no cadastro). A equipe confirma a identidade no Atendimento."
                          : "Na demonstração: este e-mail não está no cadastro da loja (ou pertence a mais de um cliente), então nenhum código foi enviado. A resposta é a mesma de propósito, para não revelar quem é cliente."}
                    </SimHint>
                  </div>
                )}
              </div>
            )}

            <form
              className="flex items-end gap-2 border-t border-line-2 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                const t = text.trim();
                if (!t) return;
                const ok = run((d) => chatSend(d, session.id, t));
                if (ok !== undefined) setText("");
              }}
            >
              <label htmlFor="ch-input" className="sr-only">
                Mensagem
              </label>
              <Textarea
                id="ch-input"
                rows={1}
                value={text}
                placeholder="Escreva sua mensagem"
                className="max-h-32 flex-1 resize-none"
                style={{ minHeight: "2.5rem" }}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    (e.currentTarget.form as HTMLFormElement | null)?.requestSubmit();
                  }
                }}
              />
              <Button type="submit" aria-label="Enviar" icon={<Send className="size-4" />}>
                <span className="hidden sm:inline">Enviar</span>
              </Button>
            </form>
            <p className="px-4 pb-2 text-center text-[11px] text-ink-3">
              O assistente virtual pode errar e nunca promete descontos ou trocas: esses casos vão para a equipe. Conversa iniciada em {formatDateTime(conv.createdAt)}.
            </p>
          </>
        )}
      </Card>
    </PublicFrame>
  );
}

function Bubble({ who, name, text, at, fresh }: { who: "CUSTOMER" | "AI" | "AGENT"; name: string; text: string; at?: string; fresh?: boolean }) {
  const mine = who === "CUSTOMER";
  return (
    <div className={cx("flex gap-2", mine && "flex-row-reverse", fresh && "v2-msg-in")}>
      {!mine && (
        <span className={cx("mt-5 grid size-7 shrink-0 place-items-center rounded-full", who === "AI" ? "bg-brand-50 text-brand-700" : "bg-ok-50 text-ok")} aria-hidden>
          {who === "AI" ? <Bot className="size-4" /> : <Headset className="size-4" />}
        </span>
      )}
      <div className={cx("max-w-[85%] sm:max-w-[75%]", mine && "text-right")}>
        <p className="mb-0.5 text-[11px] text-ink-3">
          {name}
          {at && ` · ${time(at)}`}
        </p>
        <div className={cx("inline-block whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-left text-sm leading-relaxed", mine ? "rounded-tr-sm bg-brand text-white" : "rounded-tl-sm border border-line-2 bg-surface text-ink")}>{text}</div>
      </div>
    </div>
  );
}

