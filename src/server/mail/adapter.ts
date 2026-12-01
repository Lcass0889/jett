/**
 * Adaptadores de envio de e-mail.
 * - MAIL_MODE=simulation (padrão): nada sai da máquina; o envio fica registrado como simulado.
 * - MAIL_MODE=smtp: envio real por SMTP (Resend, Amazon SES, Brevo, Google Workspace etc.), com credenciais no
 *   ambiente do servidor (nunca no Git). Regras de aprovação e consentimento continuam no serviço MailX.
 * Envio real exige MAIL_FROM e APP_URL (links de descadastro). Sem isso, o adaptador falha de forma segura.
 */
import nodemailer, { type Transporter } from "nodemailer";
import { platformEnv } from "@/server/platform/env";

export type MailResult = { mode: "SIMULATION" | "REAL"; state: "SIMULADO" | "ENVIADO" | "FALHOU"; detail: string };
export type MailMessage = { to: string; subject: string; body: string; unsubscribeUrl?: string | null; fromName?: string | null; replyTo?: string | null };
export interface MailAdapter {
  readonly mode: "SIMULATION" | "REAL";
  send(msg: MailMessage): Promise<MailResult>;
}

const mask = (email: string) => email.replace(/(^.).*(@.*$)/, "$1***$2");

class SimulationAdapter implements MailAdapter {
  readonly mode = "SIMULATION" as const;
  async send(msg: MailMessage): Promise<MailResult> {
    return { mode: "SIMULATION", state: "SIMULADO", detail: `Envio simulado para ${mask(msg.to)} — nenhum e-mail real foi enviado.` };
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Corpo em texto simples (como foi aprovado) + versão HTML equivalente, sem conteúdo extra além do rodapé. */
export function renderBodies(msg: MailMessage) {
  const footer = msg.unsubscribeUrl ? `\n\n—\nPara não receber mais e-mails promocionais: ${msg.unsubscribeUrl}` : "";
  const text = `${msg.body}${footer}`;
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">${escapeHtml(msg.body).replace(/\n/g, "<br>")}</div>` +
    (msg.unsubscribeUrl ? `<p style="margin-top:24px;font-family:Arial,sans-serif;font-size:12px;color:#6b7280">Para não receber mais e-mails promocionais, <a href="${escapeHtml(msg.unsubscribeUrl)}">clique aqui</a>.</p>` : "");
  return { text, html };
}

class SmtpAdapter implements MailAdapter {
  readonly mode = "REAL" as const;
  private transporter: Transporter;
  constructor(private from: string) {
    const port = Number(platformEnv("SMTP_PORT") ?? 587);
    this.transporter = nodemailer.createTransport({
      host: platformEnv("SMTP_HOST"),
      port,
      secure: platformEnv("SMTP_SECURE") ? platformEnv("SMTP_SECURE") === "true" : port === 465,
      auth: platformEnv("SMTP_USER") ? { user: platformEnv("SMTP_USER"), pass: platformEnv("SMTP_PASS") } : undefined,
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
  }
  async send(msg: MailMessage): Promise<MailResult> {
    const { text, html } = renderBodies(msg);
    const from = msg.fromName ? { name: msg.fromName.replace(/[<>"]/g, ""), address: this.from.replace(/^.*<(.+)>$/, "$1") } : this.from;
    try {
      const info = await this.transporter.sendMail({
        from,
        to: msg.to,
        replyTo: msg.replyTo || undefined,
        subject: msg.subject,
        text,
        html,
        headers: msg.unsubscribeUrl ? { "List-Unsubscribe": `<${msg.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined,
      });
      return { mode: "REAL", state: "ENVIADO", detail: `Enviado para ${mask(msg.to)} (id ${String(info.messageId ?? "").slice(0, 80)}).` };
    } catch (e) {
      // o detalhe técnico fica no log do servidor; a tela recebe uma mensagem segura
      console.error("[email] falha SMTP:", e instanceof Error ? e.message : e);
      return { mode: "REAL", state: "FALHOU", detail: "O servidor de e-mail recusou ou não respondeu. Nada foi enviado; tente de novo." };
    }
  }
}

let cached: MailAdapter | null = null;
let cachedSig = "";
let override: MailAdapter | null = null;

/** Somente testes. */
export function setMailAdapterForTests(a: MailAdapter | null) {
  override = a;
}

export function mailMode(): "SIMULATION" | "REAL" {
  return (platformEnv("MAIL_MODE") || "simulation") === "smtp" ? "REAL" : "SIMULATION";
}

/** Conta de demonstração: e-mails da loja nunca saem de verdade (os clientes fictícios usam endereços @example). */
export function getMailAdapterForOrg(isDemo: boolean): MailAdapter {
  if (isDemo && !override) return (simulated ??= new SimulationAdapter());
  return getMailAdapter();
}
let simulated: SimulationAdapter | null = null;

export function getMailAdapter(): MailAdapter {
  if (override) return override;
  const mode = platformEnv("MAIL_MODE") || "simulation";
  if (mode === "simulation") return cached instanceof SimulationAdapter ? cached : (cached = new SimulationAdapter());
  if (mode === "smtp") {
    const from = platformEnv("MAIL_FROM");
    if (!platformEnv("SMTP_HOST") || !from || !platformEnv("APP_URL")) throw new Error("Envio real configurado sem SMTP_HOST, MAIL_FROM ou APP_URL.");
    // dados do servidor de e-mail mudaram no painel: refaz a conexão
    const sig = [platformEnv("SMTP_HOST"), platformEnv("SMTP_PORT"), platformEnv("SMTP_SECURE"), platformEnv("SMTP_USER"), platformEnv("SMTP_PASS"), from].join("|");
    if (!(cached instanceof SmtpAdapter) || cachedSig !== sig) {
      cached = new SmtpAdapter(from);
      cachedSig = sig;
    }
    return cached;
  }
  throw new Error(`MAIL_MODE inválido: ${mode} (use "simulation" ou "smtp").`);
}
