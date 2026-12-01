"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, MailCheck, Send, ShieldCheck, User } from "lucide-react";
import { useArrivals } from "@/components/use-arrivals";
import { Input, Textarea } from "@/components/ui";

type Msg = { id: string; from: "visitor" | "ai" | "agent" | "notice"; text: string; author?: string; at: string };
type View = { status: "ai" | "human" | "closed"; messages: Msg[]; verified?: boolean; canVerify?: boolean };
type Org = { slug: string; name: string; greeting: string; businessHours: string };

async function call<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? "Não foi possível enviar. Tente de novo.");
  return j as T;
}

const storeKey = (slug: string) => `xiters-chat:${slug}`;
const readToken = (slug: string) => {
  try {
    return localStorage.getItem(storeKey(slug));
  } catch {
    return null;
  }
};
const writeToken = (slug: string, t: string | null) => {
  try {
    if (t) localStorage.setItem(storeKey(slug), t);
    else localStorage.removeItem(storeKey(slug));
  } catch {}
};

export function PublicChat({ org }: { org: Org }) {
  const base = `/api/public/chat/${encodeURIComponent(org.slug)}`;
  const [token, setToken] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "", consent: false, marketing: false, website: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // respostas que chegam com a conversa aberta entram com movimento; o histórico ao reabrir aparece parado
  const isNew = useArrivals(token ?? "", (view?.messages ?? []).map((m) => m.id));
  const [verify, setVerify] = useState<{ open: boolean; sent: string | null; code: string; busy: boolean }>({ open: false, sent: null, code: "", busy: false });

  const requestCode = async () => {
    if (!token) return;
    setError(null);
    setVerify((v) => ({ ...v, open: true, busy: true }));
    try {
      const r = await call<{ message: string }>(`${base}/verify/request`, { token });
      setVerify((v) => ({ ...v, sent: r.message, busy: false }));
    } catch (err) {
      setVerify((v) => ({ ...v, busy: false }));
      setError(err instanceof Error ? err.message : "Não foi possível enviar o código.");
    }
  };
  const confirmCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setVerify((v) => ({ ...v, busy: true }));
    try {
      setView(await call<View>(`${base}/verify/confirm`, { token, code: verify.code }));
      setVerify({ open: false, sent: null, code: "", busy: false });
    } catch (err) {
      setVerify((v) => ({ ...v, busy: false }));
      setError(err instanceof Error ? err.message : "Código inválido.");
    }
  };

  // retoma a conversa salva neste navegador
  useEffect(() => {
    const t = readToken(org.slug);
    if (!t) return setReady(true);
    call<View>(`${base}/poll`, { token: t })
      .then((v) => {
        setToken(t);
        setView(v);
      })
      .catch(() => writeToken(org.slug, null))
      .finally(() => setReady(true));
  }, [base, org.slug]);

  const poll = useCallback(() => {
    if (!token || document.hidden) return;
    call<View>(`${base}/poll`, { token }).then(setView).catch(() => {});
  }, [base, token]);
  useEffect(() => {
    if (!token) return;
    const t = setInterval(poll, 5000);
    return () => clearInterval(t);
  }, [poll, token]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [view?.messages.length]);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.consent) return setError("Para conversar, aceite o aviso de privacidade.");
    setSending(true);
    try {
      const r = await call<{ token: string; conversation: View }>(`${base}/start`, { ...form, message: text });
      writeToken(org.slug, r.token);
      setToken(r.token);
      setView(r.conversation);
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao iniciar.");
    } finally {
      setSending(false);
    }
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !token) return;
    setError(null);
    setSending(true);
    const pending = text;
    setText("");
    try {
      setView(await call<View>(`${base}/messages`, { token, content: pending }));
    } catch (err) {
      setText(pending);
      setError(err instanceof Error ? err.message : "Falha ao enviar.");
    } finally {
      setSending(false);
    }
  };
  const restart = () => {
    writeToken(org.slug, null);
    setToken(null);
    setView(null);
    setVerify({ open: false, sent: null, code: "", busy: false });
  };

  return (
    <main className="flex h-dvh flex-col bg-canvas">
      <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{org.name}</p>
          <p className="truncate text-xs text-ink-3">
            {view?.status === "human" ? "Atendimento com a equipe" : "Assistente virtual (IA)"} · {org.businessHours}
          </p>
        </div>
        {token && (
          <button onClick={restart} className="shrink-0 text-xs text-ink-3 underline hover:text-ink">
            Nova conversa
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        <div className="mx-auto max-w-xl space-y-3">
          <Bubble from="ai" author="Assistente virtual" text={org.greeting} />
          {!token && ready && (
            <p className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-3">
              Você está falando com uma assistente virtual (inteligência artificial). Ela não faz compras, não concede descontos e não confirma trocas: quando precisar, uma pessoa da equipe continua o atendimento.
            </p>
          )}
          {view?.messages.map((m) =>
            m.from === "notice" ? (
              <p key={m.id} className={`text-center text-xs text-ink-3 ${isNew(m.id) ? "v2-msg-in" : ""}`}>
                {m.text}
              </p>
            ) : (
              <Bubble key={m.id} from={m.from} author={m.author} text={m.text} fresh={isNew(m.id)} />
            ),
          )}
          {sending && token && <p className="text-xs text-ink-3">Respondendo…</p>}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-line bg-surface px-4 py-3">
        <div className="mx-auto max-w-xl">
          {error && (
            <p role="alert" className="mb-2 text-sm text-bad">
              {error}
            </p>
          )}
          {token && view?.canVerify && view.status !== "closed" && (
            <div className="mb-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-2">
              {!verify.open ? (
                <button onClick={requestCode} className="flex items-center gap-1.5 font-medium text-brand-700 hover:underline">
                  <MailCheck className="size-4" /> Confirmar meu e-mail para consultar pedidos
                </button>
              ) : (
                <form onSubmit={confirmCode} className="space-y-2">
                  <p>{verify.sent ?? "Enviando código…"}</p>
                  <div className="flex gap-2">
                    <label htmlFor="code" className="sr-only">
                      Código de 6 dígitos
                    </label>
                    <input
                      id="code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="000000"
                      value={verify.code}
                      onChange={(e) => setVerify((v) => ({ ...v, code: e.target.value.replace(/\D/g, "") }))}
                      className="h-9 w-28 rounded-lg border border-line bg-surface px-2 text-center text-base tracking-[0.3em] outline-none focus:border-brand"
                    />
                    <button type="submit" disabled={verify.busy || verify.code.length !== 6} className="h-9 rounded-lg bg-brand px-3 text-sm font-medium text-white disabled:opacity-50">
                      Confirmar
                    </button>
                    <button type="button" onClick={requestCode} disabled={verify.busy} className="text-xs text-ink-3 underline">
                      Reenviar
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
          {token && view?.verified && <p className="mb-2 text-xs text-ok">Identidade confirmada nesta conversa.</p>}
          {!ready ? null : token ? (
            <form onSubmit={send} className="flex gap-2">
              <label htmlFor="msg" className="sr-only">
                Mensagem
              </label>
              <input
                id="msg"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={1000}
                placeholder="Escreva sua mensagem"
                className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[15px] outline-none focus:border-brand"
                autoComplete="off"
              />
              <button type="submit" disabled={sending || !text.trim()} className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-white disabled:opacity-50" aria-label="Enviar">
                <Send className="size-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={start} className="space-y-2.5">
              <div className="grid gap-2 sm:grid-cols-3">
                <div>
                  <Input aria-label="Seu nome" placeholder="Seu nome *" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <input aria-label="E-mail (opcional)" type="email" placeholder="E-mail (opcional)" maxLength={160} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-10 rounded-lg border border-line px-3 text-sm outline-none focus:border-brand" />
                <input aria-label="Telefone (opcional)" placeholder="Telefone (opcional)" maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-10 rounded-lg border border-line px-3 text-sm outline-none focus:border-brand" />
              </div>
              {/* campo invisível para robôs */}
              <input tabIndex={-1} aria-hidden autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="absolute -left-[9999px] h-0 w-0" name="website" />
              <Textarea
                aria-label="Mensagem"
                required
                maxLength={1000}
                rows={2}
                placeholder="Como podemos ajudar?"
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="!min-h-0 resize-none"
              />
              <label className="flex items-start gap-2 text-xs text-ink-2">
                <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} className="mt-0.5" />
                <span>
                  Li o{" "}
                  <a href={`/privacidade/${org.slug}`} target="_blank" rel="noopener" className="text-brand-700 underline">
                    aviso de privacidade
                  </a>{" "}
                  e concordo com o uso dos meus dados para este atendimento. Não enviaremos marketing sem a sua autorização.
                </span>
              </label>
              {form.email.trim() && (
                <label className="flex items-start gap-2 text-xs text-ink-2">
                  <input type="checkbox" checked={form.marketing} onChange={(e) => setForm({ ...form, marketing: e.target.checked })} className="mt-0.5" />
                  <span>Quero receber novidades e ofertas da {org.name} por e-mail (opcional; dá para sair a qualquer momento).</span>
                </label>
              )}
              <button type="submit" disabled={sending} className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand text-sm font-medium text-white disabled:opacity-50">
                <ShieldCheck className="size-4" /> {sending ? "Enviando…" : "Iniciar conversa"}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}

function Bubble({ from, author, text, fresh }: { from: "visitor" | "ai" | "agent"; author?: string; text: string; fresh?: boolean }) {
  const mine = from === "visitor";
  return (
    <div className={`flex gap-2 ${mine ? "justify-end" : ""} ${fresh ? "v2-msg-in" : ""}`}>
      {!mine && (
        <span className={`grid size-7 shrink-0 place-items-center rounded-full ${from === "ai" ? "bg-brand-100 text-brand-700" : "bg-line-2 text-ink-2"}`} aria-hidden>
          {from === "ai" ? <Bot className="size-4" /> : <User className="size-4" />}
        </span>
      )}
      <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[15px] leading-snug ${mine ? "bg-brand text-white" : "border border-line bg-surface text-ink"}`}>
        {!mine && author && <p className="mb-0.5 text-[11px] font-medium text-ink-3">{author}</p>}
        <p className="whitespace-pre-wrap break-words">{text}</p>
      </div>
    </div>
  );
}
