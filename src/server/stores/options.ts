import { z } from "zod";

/** O que é trocado com a loja. Tudo ligado por padrão; a equipe desliga o que não quiser. */
export const storeOptionsSchema = z.object({
  catalog: z.boolean().default(true), // produtos e preços
  stock: z.boolean().default(true),
  // quem vale quando os saldos diferem. AMBOS: o que muda no Jett vai para a loja e o ajuste feito na loja vem para o Jett.
  stockSource: z.enum(["AMBOS", "JETT", "LOJA"]).default("AMBOS"),
  orders: z.boolean().default(true),
  history: z.boolean().default(true), // pedidos pagos dos últimos 12 meses entram como histórico (sem mexer no estoque)
  customers: z.boolean().default(true),
  fulfillment: z.boolean().default(true),
  cancellations: z.boolean().default(true),
  carts: z.boolean().default(true),
  chat: z.boolean().default(true),
});
export type StoreOptions = z.infer<typeof storeOptionsSchema>;

export function parseOptions(raw: string | null | undefined): StoreOptions {
  try {
    return storeOptionsSchema.parse(raw ? JSON.parse(raw) : {});
  } catch {
    return storeOptionsSchema.parse({});
  }
}

export const STORE_OPTION_LABEL: Record<Exclude<keyof StoreOptions, "stockSource">, string> = {
  catalog: "Produtos e preços",
  stock: "Estoque",
  orders: "Pedidos",
  history: "Vendas antigas",
  customers: "Clientes",
  fulfillment: "Status de entrega",
  cancellations: "Cancelamentos e devoluções",
  carts: "Carrinhos abandonados",
  chat: "Chat do site na loja",
};
