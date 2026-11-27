/**
 * "Outra plataforma ou site próprio": o Jett não busca nada; o site da loja ENVIA os pedidos para
 * POST /api/lojas/externa/pedidos e CONSULTA estoque/preços em GET /api/lojas/externa/estoque,
 * sempre com "Authorization: Bearer <token da conexão>". Contrato em docs/integracao-loja-api.md.
 */
import type { StoreAdapter } from "../types";

export const apiAdapter: StoreAdapter = {
  platform: "API",
  name: "Outra plataforma ou site próprio",
  auth: "API",
  fields: [{ key: "storeUrl", label: "Endereço da loja", placeholder: "www.sualoja.com.br" }],
  available: () => ({ ok: true }),
  async connectWithKeys(fields) {
    return { credentials: {}, externalStoreId: null, storeUrl: fields.storeUrl, storeName: null };
  },
  // o site consulta o Jett; não há o que buscar nem empurrar
  async listProducts() {
    return { items: [], next: null };
  },
  async getProduct() {
    return [];
  },
  async listOrders() {
    return { items: [], next: null };
  },
  async getOrder() {
    return null;
  },
  async setStock() {},
  verifyWebhook: () => false,
  async parseWebhook() {
    return [];
  },
};
