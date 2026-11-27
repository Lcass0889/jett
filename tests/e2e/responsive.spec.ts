import { expect, test } from "@playwright/test";

const ROUTES = ["/", "/?tab=relatorios", "/?tab=validacao", "/atendimento", "/vendas", "/vendas/nova", "/crm", "/crm?tab=tarefas", "/inventario", "/inventario?tab=parado", "/inventario?tab=prazos", "/mailx", "/mailx?tab=campanhas", "/assistente", "/configuracoes", "/configuracoes?tab=aprovacoes"];

test("T19 — páginas abrem no celular sem erro nem rolagem horizontal", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/login");
  await page.getByRole("button", { name: /Gustavo Lima/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  for (const r of ROUTES) {
    await page.goto(r);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByText(/Application error|Unhandled Runtime Error/)).toHaveCount(0);
    const canPan = await page.evaluate(() => {
      window.scrollTo(400, window.scrollY);
      const x = window.scrollX;
      window.scrollTo(0, window.scrollY);
      return x;
    });
    expect(canPan, `rolagem horizontal em ${r}`).toBe(0);
  }
  expect(errors).toEqual([]);
});
