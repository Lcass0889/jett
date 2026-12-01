/**
 * Teste "virtual" do envio real de e-mail: o Jett manda por SMTP (MAIL_MODE=smtp, o mesmo caminho da Vercel)
 * para um servidor de e-mail falso que fala o protocolo SMTP de verdade, com login. O teste lê o e-mail que
 * chegou (cabeçalhos, assunto com acento, texto, link de descadastro) e segue os links.
 */
import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { resetRateLimits } from "@/server/rate-limit";
import { createEmail, reviewEmail, sendEmail, submitEmail } from "@/server/services/mailx";
import { saveCustomer } from "@/server/services/crm";
import { unsubscribe, unsubscribeInfo } from "@/server/services/unsubscribe";
import { inviteInfo, inviteMember } from "@/server/services/invites";
import { requestPasswordReset } from "@/server/services/password-reset";
import { approveAutomationText, setAutomationMode } from "@/server/automations/core";
import { cartDetected, runOrgAutomations, setAutomationHourForTests } from "@/server/automations/run";
import { makeOrg, type OrgFx } from "./helpers";

type Mail = { from: string; to: string[]; auth: string | null; raw: string };
const inbox: Mail[] = [];
let rejectRcpt: string | null = null;
let server: Server;

/** Servidor SMTP mínimo (RFC 5321): EHLO, AUTH PLAIN/LOGIN, MAIL, RCPT, DATA, QUIT. */
function smtp(sock: Socket) {
  let buf = "";
  let data = false;
  let cur: Mail = { from: "", to: [], auth: null, raw: "" };
  let auth: string | null = null;
  let loginStep = 0;
  let loginUser = "";
  const say = (l: string) => sock.write(`${l}\r\n`);
  say("220 smtp.falso.test ESMTP pronto");
  sock.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    for (;;) {
      if (data) {
        const end = buf.indexOf("\r\n.\r\n");
        if (end < 0) return;
        cur.raw = buf.slice(0, end).replace(/\r\n\.\./g, "\r\n.");
        buf = buf.slice(end + 5);
        data = false;
        inbox.push({ ...cur, auth });
        cur = { from: "", to: [], auth: null, raw: "" };
        say("250 2.0.0 Ok: enfileirado");
        continue;
      }
      const nl = buf.indexOf("\r\n");
      if (nl < 0) return;
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 2);
      const cmd = line.toUpperCase();
      if (loginStep === 1) {
        loginUser = Buffer.from(line, "base64").toString();
        loginStep = 2;
        say("334 UGFzc3dvcmQ6");
      } else if (loginStep === 2) {
        auth = `${loginUser}:${Buffer.from(line, "base64").toString()}`;
        loginStep = 0;
        say("235 2.7.0 Autenticado");
      } else if (cmd.startsWith("EHLO") || cmd.startsWith("HELO")) {
        sock.write("250-smtp.falso.test\r\n250-AUTH PLAIN LOGIN\r\n250-8BITMIME\r\n250 SMTPUTF8\r\n");
      } else if (cmd.startsWith("AUTH PLAIN")) {
        const [, user, pass] = Buffer.from(line.split(" ")[2] ?? "", "base64").toString().split("\0");
        auth = `${user}:${pass}`;
        say("235 2.7.0 Autenticado");
      } else if (cmd.startsWith("AUTH LOGIN")) {
        loginStep = 1;
        say("334 VXNlcm5hbWU6");
      } else if (cmd.startsWith("MAIL FROM:")) {
        if (!auth) say("530 5.7.0 Faça login primeiro");
        else {
          cur.from = line.slice(10).replace(/[<>]/g, "").split(" ")[0];
          say("250 2.1.0 Ok");
        }
      } else if (cmd.startsWith("RCPT TO:")) {
        const to = line.slice(8).replace(/[<>]/g, "").trim();
        if (rejectRcpt && to === rejectRcpt) say("550 5.1.1 Caixa inexistente");
        else {
          cur.to.push(to);
          say("250 2.1.5 Ok");
        }
      } else if (cmd === "DATA") {
        data = true;
        say("354 Termine com <CRLF>.<CRLF>");
      } else if (cmd === "RSET") {
        cur = { from: "", to: [], auth: null, raw: "" };
        say("250 Ok");
      } else if (cmd === "QUIT") {
        say("221 Tchau");
        sock.end();
      } else if (cmd === "NOOP") say("250 Ok");
      else say("502 Comando não suportado");
    }
  });
}

// ---- leitura do e-mail recebido (cabeçalhos MIME, quoted-printable e base64)
// palavras codificadas seguidas (RFC 2047): o espaço entre elas não faz parte do texto
const decodeWord = (s: string) =>
  s.replace(/(=\?utf-8\?[bq]\?[^?]*\?=)\s+(?==\?utf-8\?)/gi, "$1").replace(/=\?utf-8\?([bq])\?([^?]*)\?=/gi, (_, enc: string, txt: string) =>
    enc.toLowerCase() === "b" ? Buffer.from(txt, "base64").toString("utf8") : Buffer.from(txt.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8"),
  );
function header(raw: string, name: string) {
  const head = raw.split(/\r\n\r\n/)[0].replace(/\r\n[ \t]+/g, " ");
  const m = head.match(new RegExp(`^${name}:\\s*(.*)$`, "im"));
  return m ? decodeWord(m[1]) : null;
}
function part(raw: string, type: "text/plain" | "text/html") {
  const i = raw.toLowerCase().indexOf(`content-type: ${type}`);
  if (i < 0) return "";
  const rest = raw.slice(i);
  const [ph, ...bodyParts] = rest.split(/\r\n\r\n/);
  let body = bodyParts.join("\r\n\r\n").split(/\r\n--/)[0];
  if (/quoted-printable/i.test(ph)) body = Buffer.from(body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8");
  else if (/base64/i.test(ph)) body = Buffer.from(body.replace(/\s/g, ""), "base64").toString("utf8");
  return body;
}
const last = () => inbox[inbox.length - 1];

let fx: OrgFx;
beforeAll(async () => {
  server = createServer(smtp);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  Object.assign(process.env, {
    MAIL_MODE: "smtp",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String((server.address() as AddressInfo).port),
    SMTP_SECURE: "false",
    SMTP_USER: "jett@falso.test",
    SMTP_PASS: "senha-de-teste-smtp",
    MAIL_FROM: "Jett <nao-responda@jett.test>",
    APP_URL: "https://jett.test",
  });
  fx = await makeOrg("EmailVirtual");
  // conta real (não é demonstração): os e-mails saem pelo SMTP
  const s = JSON.parse(fx.org.settings);
  await prisma.organization.update({ where: { id: fx.org.id }, data: { settings: JSON.stringify({ ...s, dataMode: "REAL", company: { ...(s.company ?? {}), displayName: "Loja Ação & Cia", email: "contato@loja.test" } }) } });
});
afterAll(async () => {
  for (const k of ["MAIL_MODE", "SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASS", "MAIL_FROM", "APP_URL"]) delete process.env[k];
  setAutomationHourForTests(null);
  await new Promise((ok) => server.close(ok));
});

describe("E-mail real por SMTP (servidor falso)", () => {
  it("e-mail de marketing aprovado chega com login, remetente da loja, acentos, versão HTML e descadastro de um clique", async () => {
    const c = await saveCustomer(fx.admin, null, { name: "Joana Ação", email: "joana.smtp@example.com", marketingAllowed: true });
    const e = await createEmail(fx.oper, { customerId: c.id, type: "OFERTA_PERSONALIZADA", subject: "Promoção de inverno, Joana: até sábado", body: "Olá, Joana!\nChegou coleção nova — confira." });
    await submitEmail(fx.oper, e.id);
    await reviewEmail(fx.gestor, e.id, true);
    const r = await sendEmail(fx.oper, e.id);
    expect(r.dispatch?.mode).toBe("REAL");
    expect(r.dispatch?.state).toBe("ENVIADO");
    const m = last();
    expect(m.auth).toBe("jett@falso.test:senha-de-teste-smtp");
    expect(m.to).toEqual(["joana.smtp@example.com"]);
    expect(m.from).toBe("nao-responda@jett.test");
    expect(header(m.raw, "From")).toContain("Loja Ação & Cia");
    expect(header(m.raw, "Reply-To")).toContain("contato@loja.test");
    expect(header(m.raw, "Subject")).toBe("Promoção de inverno, Joana: até sábado");
    expect(part(m.raw, "text/plain")).toContain("Chegou coleção nova — confira.");
    expect(part(m.raw, "text/html")).toContain("Chegou coleção nova");
    const lu = header(m.raw, "List-Unsubscribe")!;
    expect(header(m.raw, "List-Unsubscribe-Post")).toBe("List-Unsubscribe=One-Click");
    const link = lu.replace(/[<>]/g, "");
    expect(link).toMatch(/^https:\/\/jett\.test\/descadastro\//);
    expect(part(m.raw, "text/plain")).toContain(link);
    // seguir o link do e-mail: a pessoa sai da lista de marketing
    const token = link.split("/").pop()!;
    expect((await unsubscribeInfo(token))?.subscribed).toBe(true);
    await unsubscribe(token);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: c.id } })).marketingAllowed).toBe(false);
  });

  it("e-mail de pedido (não marketing) não leva descadastro", async () => {
    const c = await saveCustomer(fx.admin, null, { name: "Rui Pedido", email: "rui.smtp@example.com", marketingAllowed: false });
    const e = await createEmail(fx.oper, { customerId: c.id, type: "ACOMPANHAMENTO" });
    await submitEmail(fx.oper, e.id);
    await reviewEmail(fx.gestor, e.id, true);
    await sendEmail(fx.oper, e.id);
    expect(header(last().raw, "List-Unsubscribe")).toBeNull();
  });

  it("servidor recusa o destinatário: o Jett avisa, não marca como enviado e deixa tentar de novo", async () => {
    const c = await saveCustomer(fx.admin, null, { name: "Caixa Cheia", email: "nao.existe@example.com", marketingAllowed: false });
    const e = await createEmail(fx.oper, { customerId: c.id, type: "ACOMPANHAMENTO" });
    await submitEmail(fx.oper, e.id);
    await reviewEmail(fx.gestor, e.id, true);
    rejectRcpt = "nao.existe@example.com";
    await expect(sendEmail(fx.oper, e.id)).rejects.toThrow(/Não foi possível enviar/);
    expect((await prisma.emailDraft.findUniqueOrThrow({ where: { id: e.id } })).state).toBe("APROVADO");
    expect(await prisma.emailDispatch.count({ where: { emailDraftId: e.id } })).toBe(0);
    rejectRcpt = null;
    expect((await sendEmail(fx.oper, e.id)).dispatch?.state).toBe("ENVIADO");
  });

  it("convite da equipe e senha esquecida: o link do e-mail abre a página certa", async () => {
    resetRateLimits();
    await inviteMember(fx.admin, { name: "Nova Pessoa", email: "nova.smtp@example.com", role: "OPERADOR" });
    const body = part(last().raw, "text/plain");
    const link = body.match(/https:\/\/jett\.test\/convite\/([A-Za-z0-9_-]+)/)!;
    expect(link).toBeTruthy();
    expect(await inviteInfo(link[1])).toMatchObject({ email: "nova.smtp@example.com" });

    const oper = await prisma.user.findUniqueOrThrow({ where: { id: fx.oper.userId! } });
    await requestPasswordReset(oper.email, "10.0.0.1");
    expect(last().to).toEqual([oper.email]);
    expect(part(last().raw, "text/plain")).toMatch(/https:\/\/jett\.test\/redefinir-senha\?token=[A-Za-z0-9_-]{20,}/);
  });

  it("automação no modo automático manda o lembrete de carrinho pelo SMTP, com o link do carrinho", async () => {
    setAutomationHourForTests(10);
    await approveAutomationText(fx.gestor, "CARRINHO");
    await setAutomationMode(fx.gestor, "CARRINHO", "REGRA");
    const c = await saveCustomer(fx.admin, null, { name: "Bia Carrinho", email: "bia.smtp@example.com", marketingAllowed: true });
    await cartDetected(fx.org.id, { connectionId: "c1", cartId: "k9", customerId: c.id, customerName: "Bia Carrinho", productName: "Tênis Run Pro", totalCents: 29990, recoveryUrl: "https://loja.test/carrinho/k9", at: new Date(Date.now() - 4 * 3_600_000) });
    await runOrgAutomations(fx.org.id, "America/Sao_Paulo");
    const m = inbox.find((x) => x.to.includes("bia.smtp@example.com"))!;
    expect(header(m.raw, "Subject")).toBe("Bia, o Tênis Run Pro ainda está no seu carrinho");
    expect(part(m.raw, "text/plain")).toContain("https://loja.test/carrinho/k9");
    expect(header(m.raw, "List-Unsubscribe")).not.toBeNull(); // lembrete de carrinho é marketing
  });
});
