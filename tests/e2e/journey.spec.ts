import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, name: RegExp) {
  await page.goto("/login");
  await page.getByRole("button", { name }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function customerId(page: Page, q: string) {
  const res = await page.request.get(`/api/search?q=${encodeURIComponent(q)}`);
  const rows = (await res.json()) as { group: string; href: string }[];
  return rows.find((r) => r.group === "Cliente")!.href.split("/").pop()!;
}

test("jornada principal: atendimento → venda → estoque → pós-venda → MailX → CRM", async ({ page }) => {
  await login(page, /Gustavo Lima/);
  const mariana = await customerId(page, "Mariana");

  // 1–2. Pergunta da cliente: IA consulta o SKU correto sem alterar estoque
  await page.goto("/atendimento?nova=1");
  await page.selectOption("#nc-cli", mariana);
  await page.selectOption("#nc-canal", "WHATSAPP");
  await page.fill("#nc-msg", "Vocês têm o tênis Run Pro no tamanho 42?");
  await page.getByRole("button", { name: "Criar e enviar à IA" }).click();
  await page.waitForURL(/[?&]c=/);
  const reply = page.getByText(/Temos \d+ unidade\(s\) do Tênis Run Pro – 42/).first();
  await expect(reply).toBeVisible();
  const before = Number((await reply.textContent())!.match(/Temos (\d+) unidade/)![1]);
  const conversationUrl = page.url();

  // 3–4. Venda de 2 unidades na loja física: baixa atômica sem IA
  await page.goto(`/vendas/nova?cliente=${mariana}`);
  const opt = await page.locator("#nv-p0 option", { hasText: "RUN-PRO-42" }).first().getAttribute("value");
  await page.selectOption("#nv-p0", opt!);
  await page.fill("#nv-q0", "2");
  await page.getByRole("button", { name: "Confirmar venda" }).click();
  await page.waitForURL(/\/vendas\/(?!nova)[^/?]+$/);
  await expect(page.getByText("Confirmada").first()).toBeVisible();
  const orderUrl = page.url();
  const orderNumber = (await page.getByText(/Pedido #\d+/).first().textContent())!.match(/#(\d+)/)![1];

  // estoque reduzido exatamente em 2 (a IA passa a informar o novo saldo)
  await page.goto(conversationUrl);
  await page.fill("#sim-cliente", "E o Run Pro tamanho 42, ainda tem?");
  await page.keyboard.press("Enter");
  await expect(page.getByText(new RegExp(`Temos ${before - 2} unidade\\(s\\) do Tênis Run Pro – 42`)).first()).toBeVisible();

  // 5. CRM atualizado
  await page.goto(`/crm/clientes/${mariana}`);
  await expect(page.getByText(new RegExp(`#${orderNumber}\\b`)).first()).toBeVisible();

  // 7. Entregue/concluído → tarefa e rascunho de satisfação
  await page.goto(orderUrl);
  await page.getByRole("button", { name: "Atualizar entrega" }).click();
  await page.selectOption("#f-to", "CONCLUIDO");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(/Entregue \/ concluído/).first()).toBeVisible();

  // 6. MailX: rascunho de confirmação → aprovação → envio SIMULADO
  await page.getByRole("link", { name: /Confirmação de compra/ }).first().click();
  await page.getByRole("button", { name: "Solicitar aprovação" }).click();
  await page.getByRole("button", { name: /Aprovar v\d/ }).click();
  await page.getByRole("button", { name: "Enviar agora (simulação)" }).click();
  await expect(page.getByText(/Envio simulado/).first()).toBeVisible();

  // 9. Desconto não permitido: IA não promete e encaminha
  await page.goto(conversationUrl);
  await page.fill("#sim-cliente", "Me dá 30% de desconto?");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Não posso conceder ou prometer descontos/).first()).toBeVisible();
  await expect(page.getByText(/Encaminhado para humano/).first()).toBeVisible();
});
