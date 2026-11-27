import type { StoreAdapter, StorePlatform } from "./types";
import { nuvemshopAdapter } from "./adapters/nuvemshop";
import { shopifyAdapter } from "./adapters/shopify";
import { trayAdapter } from "./adapters/tray";
import { lojaIntegradaAdapter } from "./adapters/loja-integrada";
import { woocommerceAdapter } from "./adapters/woocommerce";
import { vtexAdapter } from "./adapters/vtex";
import { apiAdapter } from "./adapters/api";
import { simulationAdapter } from "./adapters/simulacao";

const ADAPTERS: Record<StorePlatform, StoreAdapter> = {
  NUVEMSHOP: nuvemshopAdapter,
  SHOPIFY: shopifyAdapter,
  TRAY: trayAdapter,
  LOJA_INTEGRADA: lojaIntegradaAdapter,
  WOOCOMMERCE: woocommerceAdapter,
  VTEX: vtexAdapter,
  API: apiAdapter,
  SIMULACAO: simulationAdapter,
};

/** Ordem da tela de conexão. */
export const PLATFORM_ORDER: StorePlatform[] = ["NUVEMSHOP", "SHOPIFY", "TRAY", "LOJA_INTEGRADA", "WOOCOMMERCE", "VTEX", "API", "SIMULACAO"];

export const isPlatform = (v: unknown): v is StorePlatform => typeof v === "string" && v in ADAPTERS;

export function adapterFor(p: string): StoreAdapter {
  if (!isPlatform(p)) throw new Error(`Plataforma desconhecida: ${p}`);
  return ADAPTERS[p];
}

/** Rótulo curto de como conecta, para a tela. */
export const AUTH_LABEL: Record<StoreAdapter["auth"], string> = { OAUTH: "Autoriza com um clique", KEY: "Cola uma chave da loja", API: "Pela API do Jett" };
