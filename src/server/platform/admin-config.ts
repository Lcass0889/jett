import "server-only";
/**
 * Configurações da plataforma no painel /admin: tudo o que precisa estar pronto para o Jett funcionar para todas
 * as lojas (endereço do site, e-mail, IA, Pix, agendador das automações, aplicativos das lojas virtuais, avisos).
 * Cada item tem uma linha na "Prontidão", com o que falta e onde resolver.
 */
import { randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { z } from "zod";
import { prisma } from "../db";
import { audit } from "../audit/audit";
import { badRequest } from "../errors";
import { getAIProvider } from "../ai/provider";
import { getPlatformSettings } from "../admin/settings";
import { billingMode } from "../billing/mode";
import { PLATFORM_ENV, loadPlatformEnv, platformEnv, platformEnvView, savePlatformEnv, type PlatformEnvName } from "./env";

const SYS = { orgId: "plataforma", userId: null, actorType: "SYSTEM" as const };
const appUrl = () => (platformEnv("APP_URL") ?? "").replace(/\/+$/, "");
const isHttps = (u: string) => /^https:\/\/[^/\s]+/.test(u);

// ------------------------------------------------------------------ endereço do site, limites e avisos

export const generalInput = z.object({
  APP_URL: z
    .string()
    .trim()
    .max(200)
    .refine((v) => !v || /^https?:\/\/[^/\s]+$/.test(v.replace(/\/+$/, "")), "Use só o endereço, ex.: https://jett-lovat.vercel.app"),
  AI_DAILY_LIMIT: z.string().trim().max(7).refine((v) => !v || /^\d+$/.test(v), "Use um número (0 = sem limite)."),
  PLATFORM_ADMIN_EMAILS: z
    .string()
    .trim()
    .max(600)
    .refine((v) => !v || v.split(",").every((e) => z.email().safeParse(e.trim()).success), "Separe os e-mails por vírgula."),
});

export async function saveGeneralConfig(by: string, raw: unknown) {
  const i = generalInput.parse(raw);
  await savePlatformEnv(by, { APP_URL: i.APP_URL.replace(/\/+$/, ""), AI_DAILY_LIMIT: i.AI_DAILY_LIMIT, PLATFORM_ADMIN_EMAILS: i.PLATFORM_ADMIN_EMAILS.toLowerCase() });
  await audit(prisma, SYS, "plataforma.geral", "PlatformSetting", null, { por: by });
  return "Salvo. Já vale para todas as lojas.";
}

// ------------------------------------------------------------------ e-mail

export const mailInput = z.object({
  MAIL_MODE: z.enum(["smtp", "simulation"]),
  SMTP_HOST: z.string().trim().max(200),
  SMTP_PORT: z.string().trim().max(5).refine((v) => !v || /^\d{2,5}$/.test(v), "Porta inválida."),
  SMTP_SECURE: z.enum(["", "true", "false"]),
  SMTP_USER: z.string().trim().max(200),
  SMTP_PASS: z.string().max(300), // em branco = manter a atual
  MAIL_FROM: z.string().trim().max(200),
});

/** Salva o e-mail. No modo de envio real, primeiro confere a conexão e o login no servidor de e-mail. */
export async function saveMailConfig(by: string, raw: unknown) {
  const i = mailInput.parse(raw);
  if (i.MAIL_MODE === "smtp") {
    if (!i.SMTP_HOST || !i.MAIL_FROM) throw badRequest("Para enviar de verdade, informe o servidor SMTP e o remetente.");
    if (!/^(.+<)?[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>?$/.test(i.MAIL_FROM)) throw badRequest("Remetente inválido. Ex.: Jett <naoresponda@seudominio.com.br>");
    if (!appUrl()) throw badRequest("Antes, salve o endereço do site (os e-mails levam links para ele).");
    const pass = i.SMTP_PASS || platformEnv("SMTP_PASS") || "";
    const port = Number(i.SMTP_PORT || 587);
    const t = nodemailer.createTransport({
      host: i.SMTP_HOST,
      port,
      secure: i.SMTP_SECURE ? i.SMTP_SECURE === "true" : port === 465,
      auth: i.SMTP_USER ? { user: i.SMTP_USER, pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 8_000,
      socketTimeout: 15_000,
    });
    try {
      await t.verify();
    } catch (e) {
      console.error("[plataforma] servidor de e-mail recusou", e instanceof Error ? e.message : e);
      throw badRequest("O servidor de e-mail não aceitou a conexão ou o login. Confira servidor, porta, usuário e senha (no Gmail, use uma senha de app). Nada foi salvo.");
    } finally {
      t.close();
    }
  }
  await savePlatformEnv(by, { ...i, SMTP_SECURE: i.SMTP_SECURE || "" });
  await audit(prisma, SYS, "plataforma.email", "PlatformSetting", null, { modo: i.MAIL_MODE, por: by });
  return i.MAIL_MODE === "smtp" ? "Conexão com o servidor de e-mail conferida e salva. Envie um e-mail de teste para confirmar a entrega." : "Salvo: os e-mails ficam em simulação (nada sai).";
}

// ------------------------------------------------------------------ aplicativos das lojas virtuais

export const STORE_APPS = {
  SHOPIFY: { name: "Shopify", fields: ["SHOPIFY_API_KEY", "SHOPIFY_API_SECRET"], where: "partners.shopify.com → Apps → seu app → Client credentials" },
  NUVEMSHOP: { name: "Nuvemshop", fields: ["NUVEMSHOP_APP_ID", "NUVEMSHOP_CLIENT_SECRET", "NUVEMSHOP_CHAT_SCRIPT_ID"], where: "partners.nuvemshop.com.br → Aplicativos → seu app" },
  TRAY: { name: "Tray", fields: ["TRAY_CONSUMER_KEY", "TRAY_CONSUMER_SECRET", "TRAY_WEBHOOK_TOKEN"], where: "Painel de parceiros da Tray (as chaves chegam pelo suporte de parceiros)" },
  LOJA_INTEGRADA: { name: "Loja Integrada", fields: ["LOJA_INTEGRADA_APP_KEY"], where: "Programa de parceiros da Loja Integrada (chave de aplicação)" },
} as const satisfies Record<string, { name: string; fields: PlatformEnvName[]; where: string }>;
export type StoreAppId = keyof typeof STORE_APPS;

/** Endereços que cada plataforma pede no cadastro do aplicativo. */
function storeAppUrls(id: StoreAppId) {
  const base = appUrl() || "https://SEU-ENDERECO";
  const p = id.toLowerCase();
  if (id === "SHOPIFY")
    return [
      { label: "URL de redirecionamento (OAuth)", value: `${base}/api/lojas/oauth/${p}/retorno` },
      { label: "Webhooks de privacidade (customers/data_request, customers/redact, shop/redact)", value: `${base}/api/lojas/privacidade/shopify` },
    ];
  if (id === "NUVEMSHOP")
    return [
      { label: "URL de redirecionamento", value: `${base}/api/lojas/oauth/${p}/retorno` },
      { label: "Store redact", value: `${base}/api/lojas/privacidade/nuvemshop?tipo=store_redact` },
      { label: "Customers redact", value: `${base}/api/lojas/privacidade/nuvemshop?tipo=customers_redact` },
      { label: "Customers data request", value: `${base}/api/lojas/privacidade/nuvemshop?tipo=customers_data_request` },
      { label: "Script do chat (cadastre como script do app e cole o ID acima)", value: `${base}/jett-chat.js` },
    ];
  if (id === "TRAY")
    return [
      { label: "URL de retorno", value: `${base}/api/lojas/oauth/${p}/retorno` },
      { label: "URL das notificações (com o token)", value: `${base}/api/lojas/webhook/tray?t=TOKEN-DAS-NOTIFICACOES` },
    ];
  return [{ label: "Endereço do Jett", value: base }];
}

export async function saveStoreApp(by: string, id: StoreAppId, raw: unknown) {
  const app = STORE_APPS[id];
  const values = z.record(z.string(), z.string().max(400)).parse(raw);
  const patch: Partial<Record<PlatformEnvName, string>> = {};
  for (const f of app.fields) if (values[f] !== undefined) patch[f] = values[f];
  await savePlatformEnv(by, patch);
  await audit(prisma, SYS, "plataforma.app_loja", "PlatformSetting", null, { plataforma: app.name, por: by });
  return `${app.name}: salvo. As lojas já veem a opção de conectar.`;
}

export async function removeStoreApp(by: string, id: StoreAppId) {
  const app = STORE_APPS[id];
  await savePlatformEnv(by, Object.fromEntries(app.fields.map((f) => [f, null])));
  await audit(prisma, SYS, "plataforma.app_loja_remover", "PlatformSetting", null, { plataforma: app.name, por: by });
  return `${app.name}: dados removidos do painel.`;
}

// ------------------------------------------------------------------ agendador (Supabase pg_cron + pg_net)

const JOB = "jett-automacoes";

export async function schedulerStatus() {
  try {
    const ext = await prisma.$queryRaw<{ extname: string }[]>`SELECT extname FROM pg_extension WHERE extname IN ('pg_cron','pg_net')`;
    const has = new Set(ext.map((e) => e.extname));
    if (!has.has("pg_cron") || !has.has("pg_net")) {
      const avail = await prisma.$queryRaw<{ name: string }[]>`SELECT name FROM pg_available_extensions WHERE name IN ('pg_cron','pg_net')`;
      return { available: avail.length === 2, on: false, schedule: null as string | null, runs: [] as { at: string; ok: boolean; message: string }[], reason: avail.length === 2 ? null : "Este banco não tem o agendador (pg_cron). No Supabase ele existe; aqui no computador, não." };
    }
    const job = await prisma.$queryRaw<{ jobid: bigint; schedule: string; active: boolean }[]>`SELECT jobid, schedule, active FROM cron.job WHERE jobname = ${JOB}`;
    if (!job.length) return { available: true, on: false, schedule: null, runs: [], reason: null };
    const runs = await prisma.$queryRaw<{ status: string; return_message: string | null; start_time: Date }[]>`SELECT status, return_message, start_time FROM cron.job_run_details WHERE jobid = ${job[0].jobid} ORDER BY start_time DESC LIMIT 6`;
    // resposta da última chamada ao Jett (pg_net guarda por algumas horas)
    const http = await prisma.$queryRaw<{ status_code: number | null; created: Date }[]>`SELECT status_code, created FROM net._http_response ORDER BY created DESC LIMIT 1`.catch(() => []);
    return {
      available: true,
      on: job[0].active,
      schedule: job[0].schedule,
      runs: runs.map((r) => ({ at: r.start_time.toISOString(), ok: r.status === "succeeded", message: r.status === "succeeded" ? "Chamou o Jett" : (r.return_message ?? r.status).slice(0, 160) })),
      lastHttp: http[0] ? { at: http[0].created.toISOString(), status: http[0].status_code } : null,
      reason: null,
    };
  } catch (e) {
    console.error("[plataforma] agendador: status", e);
    return { available: false, on: false, schedule: null, runs: [], reason: "Não foi possível ler o agendador neste banco." };
  }
}
export type SchedulerStatus = Awaited<ReturnType<typeof schedulerStatus>>;

/** Liga o agendador: gera a senha das rotinas, guarda no cofre do Supabase e agenda a chamada a cada 10 minutos. */
export async function turnOnScheduler(by: string) {
  const app = appUrl();
  if (!isHttps(app)) throw badRequest("Salve antes o endereço do site com https:// (o agendador chama esse endereço).");
  const st = await schedulerStatus();
  if (!st.available) throw badRequest(st.reason ?? "Este banco não tem o agendador.");
  const secret = randomBytes(32).toString("base64url");
  await savePlatformEnv(by, { CRON_PANEL_SECRET: secret });
  try {
    await prisma.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_cron");
    await prisma.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_net");
    for (const [name, value] of [["jett_cron_secret", secret], ["jett_app_url", app]] as const) {
      const ex = await prisma.$queryRaw<{ id: string }[]>`SELECT id::text FROM vault.secrets WHERE name = ${name}`;
      if (ex.length) await prisma.$queryRaw`SELECT vault.update_secret(${ex[0].id}::uuid, ${value})`;
      else await prisma.$queryRaw`SELECT vault.create_secret(${value}, ${name})`;
    }
    const command = `SELECT net.http_post(url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'jett_app_url') || '/api/cron/automacoes', headers := jsonb_build_object('Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'jett_cron_secret')), timeout_milliseconds := 60000);`;
    await prisma.$queryRaw`SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = ${JOB}`;
    await prisma.$queryRaw`SELECT cron.schedule(${JOB}, '*/10 * * * *', ${command})`;
  } catch (e) {
    console.error("[plataforma] agendador: ligar", e);
    throw badRequest("O banco não deixou ligar o agendador. No Supabase, confira se as extensões pg_cron e pg_net estão permitidas (Database → Extensions).");
  }
  await audit(prisma, SYS, "plataforma.agendador_ligar", "PlatformSetting", null, { por: by, endereco: app });
  return "Agendador ligado: a cada 10 minutos o Supabase chama o Jett para rodar as automações, os e-mails agendados e as lojas virtuais.";
}

export async function turnOffScheduler(by: string) {
  try {
    await prisma.$queryRaw`SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = ${JOB}`;
  } catch (e) {
    console.error("[plataforma] agendador: desligar", e);
    throw badRequest("Não foi possível desligar o agendador neste banco.");
  }
  await audit(prisma, SYS, "plataforma.agendador_desligar", "PlatformSetting", null, { por: by });
  return "Agendador desligado. As automações passam a rodar só uma vez por dia (reserva da Vercel).";
}

/** "Rodar agora": uma rodada completa, para conferir sem esperar o agendador. */
export async function runTickNow(by: string) {
  const { runAutomationsTick } = await import("../automations/run");
  const r = await runAutomationsTick(45_000);
  await audit(prisma, SYS, "plataforma.rodada_manual", "PlatformSetting", null, { por: by, lojas: r.processed });
  return `Rodada feita: ${r.processed} de ${r.orgs} lojas, ${r.scheduledMails} e-mails agendados enviados.`;
}

// ------------------------------------------------------------------ prontidão

export type ReadyItem = { id: string; title: string; ok: boolean; level: "obrigatorio" | "recomendado" | "opcional"; detail: string; tab: string };

/**
 * Segredos que só podem ficar na hospedagem. SESSION_SECRET é o obrigatório; STORE_CREDENTIALS_KEY é opcional
 * (sem ela, as credenciais das lojas usam uma chave derivada do SESSION_SECRET). Variável salva na Vercel só
 * passa a valer depois de publicar de novo (Deployments → Redeploy).
 */
export function serverSecrets(): { ok: boolean; detail: string } {
  const redeploy = " Depois de salvar em Vercel → Settings → Environment Variables (ambiente Production), publique de novo em Deployments → ⋯ → Redeploy: a variável só vale para publicações novas.";
  const session = (process.env.SESSION_SECRET ?? "").trim().length;
  const store = process.env.STORE_CREDENTIALS_KEY?.trim();
  if (session < 32) return { ok: false, detail: (session ? `SESSION_SECRET tem só ${session} caracteres; precisa de 32 ou mais.` : "Falta SESSION_SECRET (32 caracteres ou mais).") + redeploy };
  if (store && store.length < 32) return { ok: false, detail: `STORE_CREDENTIALS_KEY tem só ${store.length} caracteres; precisa de 32 ou mais (ou apague essa variável: ela é opcional).` + redeploy };
  return { ok: true, detail: store ? "SESSION_SECRET e STORE_CREDENTIALS_KEY estão na hospedagem." : "SESSION_SECRET está na hospedagem. As chaves das lojas virtuais usam uma chave derivada dele (STORE_CREDENTIALS_KEY é opcional)." };
}

export async function readiness(scheduler?: SchedulerStatus): Promise<ReadyItem[]> {
  await loadPlatformEnv();
  const [pix, ai, sched, demo] = await Promise.all([
    getPlatformSettings(),
    getAIProvider().catch(() => null),
    scheduler ?? schedulerStatus(),
    prisma.organization.findFirst({ where: { slug: "demonstracao" }, select: { id: true } }),
  ]);
  const site = appUrl();
  const mailOn = (platformEnv("MAIL_MODE") ?? "simulation") === "smtp" && !!platformEnv("SMTP_HOST") && !!platformEnv("MAIL_FROM");
  const secrets = serverSecrets();
  const items: ReadyItem[] = [
    { id: "site", title: "Endereço do site", ok: isHttps(site), level: "obrigatorio", detail: isHttps(site) ? site : "Os e-mails levam links para o Jett: salve o endereço com https://.", tab: "geral" },
    { id: "segredos", title: "Segredos do servidor", ok: secrets.ok, level: "obrigatorio", detail: secrets.detail, tab: "geral" },
    { id: "ia", title: "IA do atendimento", ok: ai?.mode === "provider", level: "obrigatorio", detail: ai?.mode === "provider" ? "Ligada para todas as lojas." : "Sem a chave, as lojas recebem respostas prontas do sistema.", tab: "ia" },
    { id: "email", title: "Envio de e-mail", ok: mailOn, level: "obrigatorio", detail: mailOn ? `Enviando por ${platformEnv("SMTP_HOST")}.` : "Em simulação: confirmações, convites, cobranças e campanhas não saem.", tab: "email" },
    { id: "pix", title: "Pix para receber as mensalidades", ok: billingMode() !== "manual" || !!pix.pixKey, level: "obrigatorio", detail: pix.pixKey ? `Chave ${pix.pixKey}.` : "Sem chave Pix, as lojas não sabem como pagar.", tab: "cobranca" },
    { id: "agendador", title: "Agendador das automações (a cada 10 min)", ok: sched.on && (sched.runs[0]?.ok ?? true), level: "recomendado", detail: sched.on ? (sched.runs[0] ? `Última rodada: ${sched.runs[0].ok ? "certa" : sched.runs[0].message}.` : "Ligado, esperando a primeira rodada.") : "Desligado: lembretes de carrinho, Pix e parcelas saem só uma vez por dia.", tab: "agendador" },
  ];
  for (const [id, app] of Object.entries(STORE_APPS) as [StoreAppId, (typeof STORE_APPS)[StoreAppId]][]) {
    const required = app.fields.filter((f) => f !== "NUVEMSHOP_CHAT_SCRIPT_ID" && f !== "TRAY_WEBHOOK_TOKEN");
    const ok = required.every((f) => !!platformEnv(f));
    items.push({ id: `loja-${id}`, title: `Lojas ${app.name}`, ok, level: "opcional", detail: ok ? "Aplicativo cadastrado: as lojas conseguem conectar." : `Só para lojas na ${app.name}: cadastre o aplicativo do Jett lá e cole as chaves.`, tab: "lojas" });
  }
  items.push({ id: "loja-outras", title: "Lojas WooCommerce, VTEX e API própria", ok: true, level: "opcional", detail: "Não precisam de cadastro: cada loja cola as próprias chaves.", tab: "lojas" });
  items.push({ id: "demo", title: "Conta de demonstração no site", ok: !!demo, level: "opcional", detail: demo ? "Existe (demo@jett.example)." : "Para mostrar o Jett a interessados: rode npm run demo:account:supabase.", tab: "geral" });
  return items;
}

// ------------------------------------------------------------------ tudo para a tela

export async function platformConfigPage() {
  await loadPlatformEnv();
  const scheduler = await schedulerStatus();
  const view = (n: PlatformEnvName) => platformEnvView(n);
  return {
    readiness: await readiness(scheduler),
    general: { APP_URL: view("APP_URL"), AI_DAILY_LIMIT: view("AI_DAILY_LIMIT"), PLATFORM_ADMIN_EMAILS: view("PLATFORM_ADMIN_EMAILS") },
    mail: { MAIL_MODE: view("MAIL_MODE"), SMTP_HOST: view("SMTP_HOST"), SMTP_PORT: view("SMTP_PORT"), SMTP_SECURE: view("SMTP_SECURE"), SMTP_USER: view("SMTP_USER"), SMTP_PASS: view("SMTP_PASS"), MAIL_FROM: view("MAIL_FROM") },
    storeApps: (Object.keys(STORE_APPS) as StoreAppId[]).map((id) => ({ id, name: STORE_APPS[id].name, where: STORE_APPS[id].where, fields: STORE_APPS[id].fields.map((f) => view(f)), urls: storeAppUrls(id) })),
    scheduler,
    billingMode: billingMode(),
  };
}
export type PlatformConfigData = Awaited<ReturnType<typeof platformConfigPage>>;
export const PLATFORM_ENV_LABELS = Object.fromEntries(Object.entries(PLATFORM_ENV).map(([k, v]) => [k, v.label]));
