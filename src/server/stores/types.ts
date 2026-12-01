/**
 * Contrato comum das integrações com lojas virtuais.
 *
 * Cada plataforma (Nuvemshop, Shopify, Tray, Loja Integrada, WooCommerce, VTEX, API própria, simulação)
 * implementa `StoreAdapter` convertendo os dados dela para o formato normalizado abaixo. O núcleo
 * (`src/server/stores/engine.ts`) nunca conhece detalhes de plataforma: só fala com o adaptador.
 *
 * Regras para quem escreve um adaptador:
 * - Valores em CENTAVOS inteiros (R$ 12,90 → 1290). Use `toCents` de ./http.
 * - Nunca registrar credenciais em log ou em mensagens de erro.
 * - Erros de rede/HTTP: lance `StoreApiError` (./http) com mensagem curta em português para a equipe da loja.
 * - Paginação: devolva `next` (cursor opaco, string) ou null quando acabou. O núcleo chama de novo com o cursor.
 * - Cada variação vendável (tamanho/cor) é UM `ExtProduct` (o Jett trata variação como produto próprio).
 */

export type StorePlatform = "NUVEMSHOP" | "SHOPIFY" | "TRAY" | "LOJA_INTEGRADA" | "WOOCOMMERCE" | "VTEX" | "API" | "SIMULACAO";

/** Credenciais já decifradas. Cada adaptador define as chaves que usa (ex.: { accessToken } ou { consumerKey, consumerSecret }). */
export type StoreCredentials = Record<string, string>;

/** O que o adaptador recebe em cada chamada. */
export type StoreConn = {
  id: string;
  platform: StorePlatform;
  /** Domínio da loja sem protocolo, ex.: "www.sualoja.com.br" ou "sualoja.myshopify.com". */
  storeUrl: string;
  /** Identificador da loja na plataforma (store_id da Nuvemshop, domínio myshopify do Shopify, conta VTEX...). */
  externalStoreId: string | null;
  credentials: StoreCredentials;
  /** Endereço público que recebe os webhooks desta conexão (https://<app>/api/lojas/webhook/<id>). */
  webhookUrl: string;
  /** Segredo aleatório desta conexão (para plataformas em que o Jett escolhe o segredo do webhook, ex.: WooCommerce). */
  webhookSecret: string;
  /** Guarda credenciais renovadas (ex.: refresh token da Tray). Também atualiza `credentials` em memória. */
  persistCredentials(next: StoreCredentials): Promise<void>;
};

export type ExtProduct = {
  externalId: string; // id do produto na plataforma
  externalVariantId: string | null; // id da variação (null quando o produto não tem variações)
  sku: string | null;
  name: string; // nome completo, ex.: "Tênis Run Pro – 42"
  baseName: string | null; // ex.: "Tênis Run Pro" (null sem variações)
  variant: string | null; // ex.: "42" / "Azul / M"
  priceCents: number;
  /** Saldo na loja. null = a loja não controla estoque deste item. */
  stock: number | null;
  active: boolean;
  category: string | null;
  description: string;
  /** Custo unitário guardado na loja. undefined/null = a plataforma não informa (o Jett pede para a equipe preencher). */
  costCents?: number | null;
};

export type ExtCustomer = {
  externalId: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** Aceitou receber novidades/marketing na loja. null = a plataforma não informa. */
  acceptsMarketing: boolean | null;
};

export type ExtLine = {
  externalProductId: string | null;
  externalVariantId: string | null;
  sku: string | null;
  name: string;
  quantity: number;
  unitPriceCents: number; // preço unitário cobrado (antes de descontos do pedido)
};

export type ExtOrderStatus = "PAID" | "PENDING" | "CANCELLED";
export type ExtPayment = "PIX" | "CARTAO_CREDITO" | "CARTAO_DEBITO" | "BOLETO" | "OUTRO";

/** Envio informado pela loja (a loja ou a transportadora marcou). */
export type ExtFulfillment = { status: "ENVIADO" | "ENTREGUE"; trackingCode: string | null; carrier: string | null };

/** Devolução/reembolso feito na loja. Sem linhas = só dinheiro devolvido (nenhuma peça volta). */
export type ExtRefund = {
  externalId: string;
  amountCents: number;
  /** A loja devolveu as peças ao estoque. */
  restock: boolean;
  /** A plataforma não informa se as peças voltaram ao estoque (o Jett não devolve sozinho e pede para conferir). */
  restockUnknown?: boolean;
  lines: { externalProductId: string | null; externalVariantId: string | null; sku: string | null; quantity: number }[];
};

export type ExtOrder = {
  externalId: string;
  /** Número que o cliente vê (ex.: "10231"). */
  number: string;
  status: ExtOrderStatus;
  createdAt: string; // ISO
  customer: ExtCustomer | null;
  lines: ExtLine[];
  discountCents: number; // descontos/cupons do pedido inteiro
  shippingCents: number;
  totalCents: number; // total pago pelo cliente (com frete e descontos)
  payment: ExtPayment | null;
  /** Link do pedido na loja para o cliente pagar o Pix/boleto já gerado (lembrete de pagamento). TODO confirmar com loja real em cada plataforma. */
  paymentUrl?: string | null;
  /** Envio/entrega marcados na loja. undefined = a plataforma não informa neste formato. */
  fulfillment?: ExtFulfillment | null;
  /** Devoluções parciais/reembolsos feitos na loja (só plataformas que informam por item). */
  refunds?: ExtRefund[];
};

export type ExtCart = {
  externalId: string;
  customer: ExtCustomer | null;
  lines: ExtLine[];
  totalCents: number;
  recoveryUrl: string | null;
  updatedAt: string; // ISO
};

/** Resultado da interpretação de um webhook. O núcleo trata cada item (é idempotente). */
export type StoreEvent =
  | { kind: "ORDER"; order: ExtOrder } // pedido criado/pago/atualizado (o núcleo decide pelo status)
  | { kind: "ORDER_REF"; externalId: string } // só o id: o núcleo chama getOrder()
  | { kind: "PRODUCT"; externalId: string } // produto alterado: o núcleo chama getProduct()
  | { kind: "CUSTOMER"; customer: ExtCustomer }
  | { kind: "CART"; cart: ExtCart }
  | { kind: "UNINSTALLED" } // a loja removeu o app / revogou o acesso
  | { kind: "PING" }; // teste de entrega ou evento ignorado

export type Page<T> = { items: T[]; next: string | null };

export type ConnectResult = {
  credentials: StoreCredentials;
  externalStoreId: string | null;
  storeUrl: string;
  storeName: string | null;
};

export type IncomingRequest = { headers: Headers; rawBody: string; url: string };

/** Campo pedido na tela de conexão (para plataformas por chave). */
export type ConnectField = { key: string; label: string; placeholder: string; secret?: boolean; hint?: string };

export interface StoreAdapter {
  readonly platform: StorePlatform;
  readonly name: string; // nome para a tela ("Nuvemshop")
  readonly auth: "OAUTH" | "KEY" | "API";
  /** Campos da tela de conexão (KEY; em OAUTH, ex.: endereço da loja Shopify). */
  readonly fields: ConnectField[];
  /** Configurado no servidor? (ex.: OAuth exige app registrado na plataforma). Se não, a tela mostra como indisponível. */
  available(): { ok: true } | { ok: false; reason: string };

  // -------- conexão
  /** OAUTH: endereço para onde a pessoa é levada para autorizar. `state` deve voltar intacto no retorno. */
  authorizeUrl?(i: { state: string; redirectUri: string; fields: Record<string, string> }): string;
  /** OAUTH: troca o código do retorno por credenciais. `query` são os parâmetros recebidos no retorno. */
  exchangeCode?(i: { query: URLSearchParams; redirectUri: string }): Promise<ConnectResult>;
  /** KEY: confere as chaves com uma chamada real à loja e devolve as credenciais a guardar. */
  connectWithKeys?(fields: Record<string, string>): Promise<ConnectResult>;
  /** Cadastra na loja os webhooks que o Jett usa (pedidos, cancelamentos, produtos, clientes, desinstalação). Idempotente. */
  registerWebhooks?(c: StoreConn): Promise<void>;
  /** Tira os webhooks/acesso ao desconectar (melhor esforço). */
  disconnect?(c: StoreConn): Promise<void>;

  // -------- leitura
  listProducts(c: StoreConn, cursor: string | null): Promise<Page<ExtProduct>>;
  /** Todas as variações de um produto (usado após webhook de produto). */
  getProduct(c: StoreConn, externalId: string): Promise<ExtProduct[]>;
  listCustomers?(c: StoreConn, cursor: string | null): Promise<Page<ExtCustomer>>;
  /** Pedidos alterados desde `since` (rede de segurança quando um webhook se perde). */
  listOrders(c: StoreConn, since: Date, cursor: string | null): Promise<Page<ExtOrder>>;
  getOrder(c: StoreConn, externalId: string): Promise<ExtOrder | null>;
  listAbandonedCarts?(c: StoreConn, since: Date): Promise<ExtCart[]>;

  // -------- escrita (Jett → loja)
  setStock(c: StoreConn, p: { externalId: string; externalVariantId: string | null; quantity: number }): Promise<void>;
  setPrice?(c: StoreConn, p: { externalId: string; externalVariantId: string | null; priceCents: number }): Promise<void>;
  /** Avisa a loja que o pedido foi enviado/entregue (a loja notifica o cliente). */
  setFulfillment?(c: StoreConn, p: { externalOrderId: string; status: "ENVIADO" | "CONCLUIDO"; note?: string | null }): Promise<void>;
  /** Publica um produto do Jett na loja (como rascunho/oculto quando a plataforma permitir). */
  createProduct?(c: StoreConn, p: { sku: string; name: string; priceCents: number; stock: number | null; description: string }): Promise<{ externalId: string; externalVariantId: string | null }>;
  /** Instala o botão do chat nas páginas da loja (script externo). */
  installChat?(c: StoreConn, scriptUrl: string): Promise<void>;

  // -------- webhooks
  /** Confere a assinatura/autenticidade. Deve usar comparação em tempo constante. */
  verifyWebhook(c: StoreConn, req: IncomingRequest): boolean;
  parseWebhook(c: StoreConn, req: IncomingRequest): Promise<StoreEvent[]>;
}
