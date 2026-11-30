import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { getAIProvider } from "@/server/ai/provider";
import { AI_KEY_SETTING, clearAiKeyCache, deletePanelAiKey, sealSecret, unsealSecret, writePanelAiKey } from "@/server/ai/platform-config";
import { platformServices, removePlatformAiKey, savePlatformAiKey } from "@/server/admin/services";

// chave fictícia no formato da Anthropic (nunca chega a ser usada numa chamada)
const FAKE = "sk-ant-api03-" + "x".repeat(40) + "WXYZ";

afterEach(async () => {
  await deletePanelAiKey();
  clearAiKeyCache();
});

describe("chave da IA no painel /admin", () => {
  it("cifra e abre a chave; texto adulterado não abre", () => {
    const sealed = sealSecret(FAKE);
    expect(sealed).not.toContain(FAKE);
    expect(unsealSecret(sealed)).toBe(FAKE);
    expect(unsealSecret(sealed.slice(0, -4) + "AAAA")).toBeNull();
    expect(unsealSecret("lixo")).toBeNull();
  });

  it("sem chave a IA fica em demonstração; com a chave do painel, liga para todas as lojas", async () => {
    expect((await getAIProvider()).mode).toBe("demo");
    await writePanelAiKey("equipe@jett.test", FAKE, "claude-sonnet-5-5");
    const p = await getAIProvider();
    expect(p.mode).toBe("provider");
    expect(p.name).toBe("anthropic");
  });

  it("guarda só a chave cifrada e a tela recebe apenas o final", async () => {
    await writePanelAiKey("equipe@jett.test", FAKE, "claude-haiku-5-5");
    const row = await prisma.platformSetting.findUnique({ where: { key: AI_KEY_SETTING } });
    expect(row?.value).not.toContain(FAKE);
    const sv = await platformServices();
    expect(JSON.stringify(sv)).not.toContain(FAKE);
    expect(sv.ai).toMatchObject({ live: true, source: "painel", keyHint: "•••• WXYZ", model: "claude-haiku-5-5", savedBy: "equipe@jett.test" });
  });

  it("recusa o que não parece chave da Anthropic e modelo fora da lista, sem salvar nada", async () => {
    await expect(savePlatformAiKey("equipe@jett.test", { apiKey: "minha-chave", model: "claude-haiku-5-5" })).rejects.toThrow(/sk-ant-/);
    await expect(savePlatformAiKey("equipe@jett.test", { apiKey: FAKE, model: "gpt-qualquer" })).rejects.toThrow();
    await expect(savePlatformAiKey("equipe@jett.test", { apiKey: "", model: "claude-haiku-5-5" })).rejects.toThrow(/Cole a chave/);
    expect(await prisma.platformSetting.count({ where: { key: AI_KEY_SETTING } })).toBe(0);
  });

  it("chave que não abre mais (segredo trocado) volta para demonstração e avisa a tela", async () => {
    await prisma.platformSetting.create({ data: { key: AI_KEY_SETTING, value: "v1:AAAA:BBBB:CCCC", updatedBy: "x" } });
    clearAiKeyCache();
    expect((await getAIProvider()).mode).toBe("demo");
    expect((await platformServices()).ai.keyUnreadable).toBe(true);
  });

  it("remover a chave desliga a IA real", async () => {
    await writePanelAiKey("equipe@jett.test", FAKE, "claude-haiku-5-5");
    expect(await removePlatformAiKey()).toMatch(/modo demonstração/);
    expect((await getAIProvider()).mode).toBe("demo");
  });
});
