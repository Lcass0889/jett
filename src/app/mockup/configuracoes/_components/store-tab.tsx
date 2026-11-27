"use client";

import { useState } from "react";
import Link from "next/link";
import { Ban, Copy, PackagePlus, Pause, Play, RefreshCw, ShoppingBag, ShoppingCart, Store, Unplug } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Notice, Table, Td, Th, Tr, useToast } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/base";
import { can } from "@/mockup/logic";
import { StoreConnectFlow, SyncOptions } from "@/mockup/StoreConnect";
import {
  STORE_LOG_LABEL,
  STORE_PLATFORMS,
  disconnectStore,
  productsOnlyInJett,
  publishToStore,
  readStore,
  setStoreOptions,
  setStorePaused,
  simulateAbandonedCart,
  simulateStoreCancel,
  simulateStoreOrder,
  storeStats,
  syncStore,
  type MStoreLink,
} from "@/mockup/extra-loja";

export function StoreStatusPill({ link }: { link: MStoreLink | null }) {
  if (!link) return <Badge tone="warning">Não conectada</Badge>;
  return link.status === "CONECTADA" ? <Badge tone="success">Conectada</Badge> : <Badge tone="warning">Pausada</Badge>;
}

export function StoreCard() {
  const { state } = useMock();
  const link = readStore(state);
  const editable = can(state, "settings:write");
  return (
    <Card>
      <CardHeader
        title="Loja virtual"
        subtitle="Liga o Jett à loja na internet: pedidos, clientes, produtos, estoque, entregas, carrinhos e o chat da IA, tudo no mesmo lugar."
        icon={<Store className="size-4" />}
        actions={<StoreStatusPill link={link} />}
      />
      <CardBody>{link ? <Connected link={link} editable={editable} /> : editable ? <StoreConnectFlow /> : <Notice tone="info" title="Somente administradores e gestores conectam a loja">Peça para quem administra a empresa conectar em Configurações → Integrações.</Notice>}</CardBody>
    </Card>
  );
}

function Connected({ link, editable }: { link: MStoreLink; editable: boolean }) {
  const { state, run } = useMock();
  const toast = useToast();
  const info = STORE_PLATFORMS[link.platform];
  const stats = storeStats(state)!;
  const onlyJett = productsOnlyInJett(state);
  const [pick, setPick] = useState<string[]>([]);
  const [confirmOff, setConfirmOff] = useState(false);
  const live = link.status === "CONECTADA";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span>
          <span className="text-ink-3">Plataforma </span>
          <strong className="text-ink">{info.name}</strong>
        </span>
        <span>
          <span className="text-ink-3">Loja </span>
          <strong className="text-ink">{link.storeUrl}</strong>
        </span>
        {link.credentialHint && (
          <span>
            <span className="text-ink-3">Acesso </span>
            <span className="font-mono text-ink-2">{link.credentialHint}</span>
          </span>
        )}
        <span className="text-ink-3">
          Conectada por {link.connectedBy} em {formatDateTime(link.connectedAt)} · última conferência {formatDateTime(link.lastSyncAt)}
        </span>
      </div>

      {link.api && (
        <div className="space-y-2 rounded-xl border border-line-2 p-4">
          <p className="text-sm font-semibold text-ink">Para quem cuida do site</p>
          <p className="text-[13px] text-ink-2">Envie cada pedido pago para o endereço abaixo, com o token da empresa no cabeçalho. Estoque e preços podem ser consultados pela API do Jett com o mesmo token.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-canvas px-2 py-1 text-xs">{link.api.endpoint}</code>
            <Button size="sm" variant="secondary" icon={<Copy className="size-4" />} onClick={() => navigator.clipboard?.writeText(link.api!.endpoint).then(() => toast("Copiado.", "success"), () => toast("Não foi possível copiar.", "warning"))}>
              Copiar
            </Button>
            <span className="text-xs text-ink-3">Token: {link.api.tokenHint} (mostrado por inteiro só uma vez, na conexão)</span>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Produtos sincronizados", value: String(stats.products), href: `${B}/inventario?tab=produtos` },
          { label: "Só no Jett", value: String(stats.onlyJett) },
          { label: "Pedidos recebidos", value: String(stats.orders), href: `${B}/vendas` },
          { label: "Vendido pela loja", value: formatBRL(stats.revenueCents) },
          { label: "Clientes da loja", value: String(stats.customers), href: `${B}/crm` },
        ].map((x) => (
          <div key={x.label} className="rounded-xl border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-3">{x.label}</p>
            {x.href ? (
              <Link href={x.href} className="tabular text-lg font-semibold text-ink hover:text-brand-700">
                {x.value}
              </Link>
            ) : (
              <p className="tabular text-lg font-semibold text-ink">{x.value}</p>
            )}
          </div>
        ))}
      </div>

      {!live && (
        <Notice tone="warning" title="Sincronização pausada">
          A loja continua vendendo, mas pedidos, estoque e clientes não são trocados até você retomar. Ao retomar, o Jett confere tudo de novo.
        </Notice>
      )}

      {editable && live && (
        <div className="space-y-2 rounded-xl border border-dashed border-amber-300 bg-warn-50/50 p-4">
          <p className="text-sm font-semibold text-ink">Ver acontecendo</p>
          <p className="text-xs text-ink-3">Na demonstração, estes botões fazem o papel da loja: cada um gera o que aconteceria quando um cliente compra, cancela ou abandona o carrinho.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<ShoppingBag className="size-4" />} onClick={() => run((d) => simulateStoreOrder(d), (o) => `Pedido da loja virou a venda #${o.number}.`)}>
              Cliente comprou na loja
            </Button>
            <Button size="sm" variant="secondary" icon={<ShoppingCart className="size-4" />} onClick={() => run((d) => simulateAbandonedCart(d), "Carrinho abandonado virou oportunidade.")}>
              Cliente abandonou o carrinho
            </Button>
            <Button size="sm" variant="secondary" icon={<Ban className="size-4" />} onClick={() => run((d) => simulateStoreCancel(d), (o) => `Venda #${o.number} cancelada; estoque devolvido.`)}>
              Pedido cancelado na loja
            </Button>
            <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" />} onClick={() => run((d) => syncStore(d), "Conferência feita.")}>
              Conferir tudo agora
            </Button>
          </div>
        </div>
      )}

      {onlyJett.length > 0 && link.options.catalog && (
        <div className="space-y-3 rounded-xl border border-line-2 p-4">
          <p className="text-sm font-semibold text-ink">Produtos só no Jett ({onlyJett.length})</p>
          <p className="text-xs text-ink-3">Ainda não estão à venda na loja. Ao publicar, entram na loja como rascunho para você revisar fotos e descrição.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {onlyJett.map((p) => (
              <Checkbox key={p.id} label={`${p.sku} — ${p.name}`} checked={pick.includes(p.id)} onChange={(v) => setPick(v ? [...pick, p.id] : pick.filter((x) => x !== p.id))} />
            ))}
          </div>
          {editable && (
            <Button
              size="sm"
              variant="secondary"
              icon={<PackagePlus className="size-4" />}
              disabled={!pick.length || !live}
              onClick={() => {
                if (run((d) => publishToStore(d, pick), (n) => `${n} produto(s) publicados na loja.`) !== undefined) setPick([]);
              }}
            >
              Publicar na loja
            </Button>
          )}
        </div>
      )}

      <div className="space-y-3">
        <p className="text-sm font-semibold text-ink">O que o Jett troca com a loja</p>
        <SyncOptions options={link.options} disabled={!editable} onChange={(p) => run((d) => setStoreOptions(d, p), "Integração atualizada.")} />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">Histórico da integração</p>
        {link.log.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Quando</Th>
                <Th>Tipo</Th>
                <Th>O que aconteceu</Th>
              </tr>
            </thead>
            <tbody>
              {link.log.slice(0, 25).map((l) => (
                <Tr key={l.id}>
                  <Td className="whitespace-nowrap text-ink-3">{formatDateTime(l.at)}</Td>
                  <Td>
                    <Badge tone={l.ok ? "neutral" : "warning"} withIcon={!l.ok}>
                      {STORE_LOG_LABEL[l.kind]}
                    </Badge>
                  </Td>
                  <Td className="text-[13px] text-ink-2">
                    {l.detail}{" "}
                    {l.href && (
                      <Link href={l.href} className="whitespace-nowrap font-medium text-brand-700 hover:underline">
                        Abrir
                      </Link>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Nada ainda" description="Os pedidos, clientes e ajustes de estoque trocados com a loja aparecem aqui." />
        )}
      </div>

      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-2 pt-4">
          <Button variant="secondary" icon={live ? <Pause className="size-4" /> : <Play className="size-4" />} onClick={() => run((d) => setStorePaused(d, live), live ? "Sincronização pausada." : "Sincronização retomada.")}>
            {live ? "Pausar sincronização" : "Retomar sincronização"}
          </Button>
          {confirmOff ? (
            <>
              <span className="text-xs text-ink-3">Produtos, clientes e vendas já trazidos continuam no Jett.</span>
              <Button variant="ghost" onClick={() => setConfirmOff(false)}>
                Manter
              </Button>
              <Button variant="danger" icon={<Unplug className="size-4" />} onClick={() => run((d) => disconnectStore(d), "Loja desconectada.")}>
                Confirmar desconexão
              </Button>
            </>
          ) : (
            <Button variant="danger" icon={<Unplug className="size-4" />} onClick={() => setConfirmOff(true)}>
              Desconectar
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
