import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { previewImport, commitImport } from "@/server/services/importer";
import { makeOrg, product, receive, qtyOf, lotsSum, type OrgFx } from "./helpers";

let fx: OrgFx;

beforeAll(async () => {
  fx = await makeOrg("Importacao");
  const p = await product(fx, "EXISTE-1", { price: 1000 });
  await receive(fx, p.id, 5, 500, 10);
});

describe("Importação CSV", () => {
  it("T26 — duplicatas e campos inválidos: prévia clara, só linhas válidas entram, sem duplicar nem inventar dados", async () => {
    const csv = [
      "sku;nome;categoria;preco;controla_estoque;estoque_minimo",
      "NOVO-1;Produto novo;Teste;19,90;sim;2", // válido
      "NOVO-1;Produto novo repetido;Teste;19,90;sim;2", // duplicado no arquivo
      "EXISTE-1;Já existe;Teste;10,00;sim;0", // já cadastrado: não sobrescreve
      "SEM-NOME;;Teste;abc;sim;-1", // campos inválidos
    ].join("\n");
    const pv = await previewImport(fx.gestor, { kind: "produtos", text: csv, fileName: "produtos.csv" });
    expect(pv.valid).toBe(1);
    expect(pv.invalid).toBe(3);
    expect(pv.rows.filter((r) => r.errors.length).map((r) => r.line).length).toBe(3);
    // nada gravado na prévia
    expect(await prisma.product.count({ where: { organizationId: fx.org.id, sku: "NOVO-1" } })).toBe(0);
    const c1 = await commitImport(fx.gestor, pv.batchId);
    const c2 = await commitImport(fx.gestor, pv.batchId);
    expect(c1.imported).toBe(1);
    expect(c2.already).toBe(true);
    expect(await prisma.product.count({ where: { organizationId: fx.org.id, sku: "NOVO-1" } })).toBe(1);
    expect((await prisma.product.findFirstOrThrow({ where: { organizationId: fx.org.id, sku: "EXISTE-1" } })).name).toBe("EXISTE-1");
  });

  it("saldo legado sem custo/data entra como N/D, sem inventar idade ou custo", async () => {
    const p = await product(fx, "LEGADO-1", { price: 2000 });
    const pv = await previewImport(fx.gestor, { kind: "saldos", text: `sku;deposito;quantidade;custo_unitario;data_recebimento\nLEGADO-1;${fx.wh.name};7;;` });
    expect(pv.valid).toBe(1);
    await commitImport(fx.gestor, pv.batchId);
    const lot = await prisma.inventoryLot.findFirstOrThrow({ where: { productId: p.id } });
    expect(lot.unitCostCents).toBeNull();
    expect(lot.receivedAt).toBeNull();
    expect(await qtyOf(p.id)).toBe(7);
    expect(await lotsSum(p.id)).toBe(7);
  });

  it("operador não importa", async () => {
    await expect(previewImport(fx.oper, { kind: "produtos", text: "sku;nome;preco\nX;Y;1,00" })).rejects.toMatchObject({ status: 403 });
  });
});
