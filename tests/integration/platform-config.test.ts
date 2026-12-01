/**
 * Configuração da plataforma pelo painel /admin: o que antes só dava para pôr nas variáveis da Vercel
 * (e-mail, aplicativos das lojas, endereço do site, limites, agendador) agora fica no painel, cifrado,
 * com a variável da hospedagem como reserva.
 */
import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { clearPlatformEnvCache, loadPlatformEnv, platformEnv, platformEnvView, savePlatformEnv } from "@/server/platform/env";
import { readiness, removeStoreApp, serverSecrets, saveGeneralConfig, saveMailConfig, saveStoreApp, schedulerStatus, turnOnScheduler } from "@/server/platform/admin-config";
import { getMailAdapter, mailMode } from "@/server/mail/adapter";
import { shopifyAdapter } from "@/server/stores/adapters/shopify";
import { cronAuthorized } from "@/server/cron-auth";
import { billingPix, readPixKey, savePlatformSettings } from "@/server/admin/settings";
import { seal, unseal } from "@/server/stores/crypto";
import { sealSecret, unsealSecret } from "@/server/ai/platform-config";

const received: string[] = [];
let server: Server;
const GOOD = { user: "jett@falso.test", pass: "senha-certa-123" };

/** SMTP mínimo que confere o login (AUTH PLAIN) e aceita mensagens. */
function smtp(sock: Socket) {
  let buf = "";
  let data = false;
  let authed = false;
  const say = (l: string) => sock.write(`${l}\r\n`);
  say("220 falso ESMTP");
  sock.on("data", (c) => {
    buf += c.toString();
    for (;;) {
      if (data) {
        const end = buf.indexOf("\r\n.\r\n");
        if (end < 0) return;
        received.push(buf.slice(0, end));
        buf = buf.slice(end + 5);
        data = false;
        say("250 Ok");
        continue;
      }
      const nl = buf.indexOf("\r\n");
      if (nl < 0) return;
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 2);
      const u = line.toUpperCase();
      if (u.startsWith("EHLO") || u.startsWith("HELO")) sock.write("250-falso\r\n250 AUTH PLAIN\r\n");
      else if (u.startsWith("AUTH PLAIN")) {
        const [, user, pass] = Buffer.from(line.split(" ")[2] ?? "", "base64").toString().split("\0");
        authed = user === GOOD.user && pass === GOOD.pass;
        say(authed ? "235 Ok" : "535 5.7.8 Login recusado");
      } else if (u.startsWith("MAIL FROM")) say(authed ? "250 Ok" : "530 Login primeiro");
      else if (u.startsWith("RCPT TO")) say("250 Ok");
      else if (u === "DATA") {
        data = true;
        say("354 Pode mandar");
      } else if (u === "QUIT") {
        say("221 Tchau");
        sock.end();
      } else if (u === "RSET" || u === "NOOP") say("250 Ok");
      else say("502 Não");
    }
  });
}

const clean = async () => {
  await prisma.platformSetting.deleteMany({ where: { OR: [{ key: { startsWith: "env." } }, { key: { in: ["pix.key", "pix.holder", "billing.contact"] } }] } });
  clearPlatformEnvCache();
  await loadPlatformEnv(true);
};

beforeAll(async () => {
  server = createServer(smtp);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  await clean();
});
afterEach(clean);
afterAll(async () => {
  await clean();
  await new Promise((ok) => server.close(ok));
});

const port = () => String((server.address() as AddressInfo).port);

describe("Configuração da plataforma no painel", () => {
  it("valor do painel vale antes da variável da hospedagem; senha fica cifrada e a tela só vê o final", async () => {
    process.env.SMTP_HOST = "smtp.da-vercel.example";
    expect(platformEnv("SMTP_HOST")).toBe("smtp.da-vercel.example");
    await savePlatformEnv("equipe@jett.test", { SMTP_HOST: "smtp.do-painel.example", SMTP_PASS: "segredo-muito-grande-1234" });
    expect(platformEnv("SMTP_HOST")).toBe("smtp.do-painel.example");
    const row = await prisma.platformSetting.findUniqueOrThrow({ where: { key: "env.SMTP_PASS" } });
    expect(row.value).not.toContain("segredo");
    const v = platformEnvView("SMTP_PASS");
    expect(v.value).toBeNull();
    expect(v.hint).toBe("•••• 1234");
    expect(JSON.stringify(v)).not.toContain("segredo-muito-grande");
    // em branco num campo secreto: mantém
    await savePlatformEnv("equipe@jett.test", { SMTP_PASS: "" });
    expect(platformEnv("SMTP_PASS")).toBe("segredo-muito-grande-1234");
    // apagar: volta para a hospedagem
    await savePlatformEnv("equipe@jett.test", { SMTP_HOST: null });
    expect(platformEnv("SMTP_HOST")).toBe("smtp.da-vercel.example");
    delete process.env.SMTP_HOST;
  });

  it("e-mail: o painel confere login no servidor antes de salvar; senha errada não salva nada; depois o Jett envia por ele", async () => {
    await saveGeneralConfig("equipe@jett.test", { APP_URL: "https://jett.test", AI_DAILY_LIMIT: "", PLATFORM_ADMIN_EMAILS: "" });
    const base = { MAIL_MODE: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: port(), SMTP_SECURE: "false", SMTP_USER: GOOD.user, MAIL_FROM: "Jett <nao-responda@jett.test>" };
    await expect(saveMailConfig("equipe@jett.test", { ...base, SMTP_PASS: "errada" })).rejects.toThrow(/não aceitou/);
    expect(platformEnv("MAIL_MODE")).toBeUndefined();
    expect(await saveMailConfig("equipe@jett.test", { ...base, SMTP_PASS: GOOD.pass })).toMatch(/conferida e salva/);
    expect(mailMode()).toBe("REAL");
    const r = await getMailAdapter().send({ to: "dona@loja.test", subject: "Teste", body: "Olá" });
    expect(r.state).toBe("ENVIADO");
    expect(received.at(-1)).toContain("Subject: Teste");
    // salvar de novo sem digitar a senha mantém a guardada
    expect(await saveMailConfig("equipe@jett.test", { ...base, SMTP_PASS: "" })).toMatch(/conferida/);
    // voltar para simulação
    await saveMailConfig("equipe@jett.test", { ...base, MAIL_MODE: "simulation", SMTP_PASS: "" });
    expect(mailMode()).toBe("SIMULATION");
    expect((await getMailAdapter().send({ to: "x@y.test", subject: "s", body: "b" })).state).toBe("SIMULADO");
  });

  it("aplicativo da Shopify cadastrado no painel: a plataforma passa a aparecer para as lojas; remover desliga", async () => {
    expect(shopifyAdapter.available().ok).toBe(false);
    await saveStoreApp("equipe@jett.test", "SHOPIFY", { SHOPIFY_API_KEY: "client-id-123", SHOPIFY_API_SECRET: "shpss_segredo_456" });
    expect(shopifyAdapter.available()).toEqual({ ok: true });
    expect(platformEnvView("SHOPIFY_API_SECRET").value).toBeNull();
    await removeStoreApp("equipe@jett.test", "SHOPIFY");
    expect(shopifyAdapter.available().ok).toBe(false);
  });

  it("endereço do site e e-mails de aviso validados", async () => {
    await expect(saveGeneralConfig("x", { APP_URL: "jett.com/abc", AI_DAILY_LIMIT: "", PLATFORM_ADMIN_EMAILS: "" })).rejects.toThrow();
    await expect(saveGeneralConfig("x", { APP_URL: "", AI_DAILY_LIMIT: "mil", PLATFORM_ADMIN_EMAILS: "" })).rejects.toThrow();
    await expect(saveGeneralConfig("x", { APP_URL: "", AI_DAILY_LIMIT: "", PLATFORM_ADMIN_EMAILS: "a@b.com, nao-e-email" })).rejects.toThrow();
    await saveGeneralConfig("x", { APP_URL: "https://jett-lovat.vercel.app/", AI_DAILY_LIMIT: "500", PLATFORM_ADMIN_EMAILS: "Financeiro@Jett.test" });
    expect(platformEnv("APP_URL")).toBe("https://jett-lovat.vercel.app");
    expect(platformEnv("AI_DAILY_LIMIT")).toBe("500");
    expect(platformEnv("PLATFORM_ADMIN_EMAILS")).toBe("financeiro@jett.test");
  });

  it("agendador: senha gerada pelo painel abre as rotas do agendador; sem pg_cron neste banco, o painel explica", async () => {
    const req = (token: string) => new Request("https://jett.test/api/cron/automacoes", { headers: { authorization: `Bearer ${token}` } });
    await savePlatformEnv("x", { CRON_PANEL_SECRET: "senha-do-agendador-gerada-0123456789" });
    expect(await cronAuthorized(req("senha-do-agendador-gerada-0123456789"))).toBe(true);
    expect(await cronAuthorized(req("outra-senha-qualquer-0123456789-xx"))).toBe(false);
    const st = await schedulerStatus();
    if (!st.available) {
      expect(st.reason).toMatch(/agendador|ler/);
      await saveGeneralConfig("x", { APP_URL: "https://jett.test", AI_DAILY_LIMIT: "", PLATFORM_ADMIN_EMAILS: "" });
      await expect(turnOnScheduler("x")).rejects.toThrow();
    }
  });

  it("prontidão mostra o que falta e onde resolver", async () => {
    const items = await readiness();
    const site = items.find((i) => i.id === "site")!;
    expect(site.ok).toBe(false);
    expect(site.tab).toBe("geral");
    await saveGeneralConfig("x", { APP_URL: "https://jett.test", AI_DAILY_LIMIT: "", PLATFORM_ADMIN_EMAILS: "" });
    expect((await readiness()).find((i) => i.id === "site")!.ok).toBe(true);
    expect(items.filter((i) => i.level === "obrigatorio").map((i) => i.id)).toEqual(["site", "segredos", "ia", "email", "pix"]);
  });

  it("chave Pix: aceita a chave ou o código Pix Copia e Cola (tira a chave e o titular); erro em português", async () => {
    const f = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;
    const evp = "123e4567-e89b-12d3-a456-426614174000";
    const code = (acc: string) => f("00", "01") + f("26", acc) + f("52", "0000") + f("53", "986") + f("58", "BR") + f("59", "JETT TECNOLOGIA LTDA") + f("60", "SAO PAULO") + f("62", f("05", "***")) + "6304ABCD";
    const estatico = code(f("00", "br.gov.bcb.pix") + f("01", evp) + f("02", "Mensalidade do Jett"));
    expect(estatico.length).toBeGreaterThan(140);
    expect(readPixKey(estatico)).toEqual({ key: evp, holder: "JETT TECNOLOGIA LTDA" });
    expect(readPixKey(" " + evp + " ")).toEqual({ key: evp });
    // cobrança única (só tem link, sem chave)
    expect(() => readPixKey(code(f("00", "br.gov.bcb.pix") + f("25", "pix.banco.example/qr/v2/abc123")))).toThrow(/cobrança única/);
    expect(() => readPixKey("x".repeat(150))).toThrow(/não parece uma chave Pix/);
    // salvar pelo painel: titular vem do código quando o campo está vazio
    expect(await savePlatformSettings("equipe@jett.test", { pixKey: estatico, pixHolder: "", contact: "" })).toMatch(/tirei a chave/);
    expect(await billingPix()).toMatchObject({ key: evp, holder: "JETT TECNOLOGIA LTDA" });
    // titular digitado vale mais que o do código
    await savePlatformSettings("equipe@jett.test", { pixKey: estatico, pixHolder: "Jett", contact: "" });
    expect((await billingPix())?.holder).toBe("Jett");
    await expect(savePlatformSettings("x", { pixKey: evp, pixHolder: "n".repeat(130), contact: "" })).rejects.toThrow(/titular/);
  });

  it("segredos do servidor: STORE_CREDENTIALS_KEY é opcional e pôr ela depois não tranca nada já salvo", () => {
    const saved = { s: process.env.SESSION_SECRET, k: process.env.STORE_CREDENTIALS_KEY, p: process.env.PLATFORM_SECRET_KEY };
    try {
      process.env.SESSION_SECRET = "s".repeat(40);
      delete process.env.STORE_CREDENTIALS_KEY;
      delete process.env.PLATFORM_SECRET_KEY;
      expect(serverSecrets()).toMatchObject({ ok: true });
      expect(serverSecrets().detail).toMatch(/opcional/);
      const loja = seal("token-da-loja");
      const painel = sealSecret("senha-do-smtp");
      // a pessoa acrescenta a chave na Vercel e publica de novo
      process.env.STORE_CREDENTIALS_KEY = "k".repeat(48);
      expect(serverSecrets()).toMatchObject({ ok: true });
      expect(unseal(loja)).toBe("token-da-loja");
      expect(unsealSecret(painel)).toBe("senha-do-smtp");
      // o que for salvo agora usa a chave nova e também abre
      expect(unseal(seal("novo"))).toBe("novo");
      expect(unsealSecret(sealSecret("nova"))).toBe("nova");
      // chave curta: o painel explica e lembra do Redeploy
      process.env.STORE_CREDENTIALS_KEY = "curta";
      expect(serverSecrets().ok).toBe(false);
      expect(serverSecrets().detail).toMatch(/5 caracteres.*Redeploy/);
      process.env.STORE_CREDENTIALS_KEY = "";
      process.env.SESSION_SECRET = "";
      expect(serverSecrets().detail).toMatch(/Falta SESSION_SECRET.*Redeploy/);
    } finally {
      for (const [n, v] of [["SESSION_SECRET", saved.s], ["STORE_CREDENTIALS_KEY", saved.k], ["PLATFORM_SECRET_KEY", saved.p]] as const) {
        if (v === undefined) delete process.env[n];
        else process.env[n] = v;
      }
    }
  });
});
