"use client";

import { formatBRL } from "@/lib/money";

/**
 * Conectar a loja virtual (demonstração). Usado no cadastro da empresa e em Configurações → Integrações.
 * Passos: escolher a plataforma → informar endereço/chave → autorizar (simulado) → escolher o que sincronizar
 * → importar. Nada sai do navegador.
 */
import { useState } from "react";
import { ArrowLeft, Check, FlaskConical, KeyRound, Lock, PlugZap, ShieldCheck, Store } from "lucide-react";
import { Badge, Button, Checkbox, Field, Input, Notice, Select, cx } from "@/components/ui";
import { useMock } from "./store";
import {
  DEFAULT_STORE_OPTIONS,
  STORE_OPTION_INFO,
  STORE_PLATFORMS,
  STORE_PLATFORM_IDS,
  connectStore,
  validateStoreFields,
  type ConnectSummary,
  type StoreOptionKey,
  type StoreOptions,
  type StorePlatform,
} from "./extra-loja";
import { MockError } from "./logic";

function Sim({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 rounded-lg border border-dashed border-amber-300 bg-warn-50 px-3 py-2 text-xs text-warn">
      <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span>{children}</span>
    </p>
  );
}

export function PlatformGrid({ value, onChange }: { value: StorePlatform | null; onChange: (p: StorePlatform) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Plataforma da loja virtual">
      {STORE_PLATFORM_IDS.map((id) => {
        const p = STORE_PLATFORMS[id];
        const on = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(id)}
            className={cx(
              "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors",
              on ? "border-brand bg-brand-50/60 ring-1 ring-brand" : "border-line bg-surface hover:border-brand/50",
              id === "OUTRA" && "sm:col-span-2",
            )}
          >
            <span className={cx("grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold", on ? "bg-brand text-white" : "bg-canvas text-ink-2")} aria-hidden>
              {id === "OUTRA" ? <PlugZap className="size-4" /> : p.name.slice(0, 1)}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink">{p.name}</span>
              <span className="block text-xs text-ink-3">{p.short}</span>
            </span>
            {on && <Check className="ml-auto size-4 shrink-0 text-brand" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/** As opções agrupadas por assunto, na ordem em que o dono da loja pensa nelas. */
const OPTION_GROUPS: { title: string; keys: StoreOptionKey[] }[] = [
  { title: "Produtos e estoque", keys: ["catalog", "stock"] },
  { title: "Vendas", keys: ["orders", "history", "fulfillment", "cancellations"] },
  { title: "Clientes", keys: ["customers", "carts"] },
  { title: "Atendimento", keys: ["chat"] },
];

export function SyncOptions({ options, onChange, disabled }: { options: StoreOptions; onChange: (patch: Partial<StoreOptions>) => void; disabled?: boolean }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {OPTION_GROUPS.map((g) => {
        const items = g.keys.map((k) => STORE_OPTION_INFO.find((o) => o.key === k)!);
        const on = items.filter((o) => options[o.key]).length;
        return (
          <section key={g.title} className={cx("rounded-xl border border-line-2", disabled && "opacity-70")}>
            <header className="flex items-center justify-between gap-2 border-b border-line-2 px-4 py-2.5">
              <h3 className="text-sm font-semibold text-ink">{g.title}</h3>
              <span className="text-xs text-ink-3">
                {on} de {items.length} {items.length === 1 ? "ligada" : "ligadas"}
              </span>
            </header>
            <div className="divide-y divide-line-2">
              {items.map((o) => (
                <div key={o.key} className="space-y-3 px-4 py-3">
                  <Checkbox
                    label={
                      <span className="font-medium text-ink">
                        {o.label} <span className="font-normal text-ink-3">· aparece em {o.where}</span>
                      </span>
                    }
                    hint={o.desc}
                    checked={!!options[o.key]}
                    onChange={(v) => !disabled && onChange({ [o.key]: v })}
                  />
                  {o.key === "stock" && options.stock && (
                    <div className="pl-6">
                      <Field label="Quem manda no estoque?" htmlFor="st-src" hint="Recomendado: os dois. O que muda no Jett vai para a loja, e quem corrigir o saldo no painel da loja não precisa repetir aqui.">
                        <Select id="st-src" value={options.stockSource} disabled={disabled} onChange={(e) => onChange({ stockSource: e.target.value as StoreOptions["stockSource"] })}>
                          <option value="AMBOS">Os dois (o que mudar em um lado vale no outro)</option>
                          <option value="JETT">Só o Jett (o saldo daqui sempre vai para a loja)</option>
                          <option value="LOJA">Só a loja virtual (o saldo da loja vem para o Jett)</option>
                        </Select>
                      </Field>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

type Phase = "plataforma" | "dados" | "autorizar" | "opcoes" | "pronto";

export function StoreConnectFlow({ onDone, onSkip, skipLabel }: { onDone?: (s: ConnectSummary) => void; onSkip?: () => void; skipLabel?: string }) {
  const { run } = useMock();
  const [phase, setPhase] = useState<Phase>("plataforma");
  const [platform, setPlatform] = useState<StorePlatform | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [options, setOptions] = useState<StoreOptions>(DEFAULT_STORE_OPTIONS);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ConnectSummary | null>(null);
  const info = platform ? STORE_PLATFORMS[platform] : null;

  const toData = () => {
    setError(null);
    if (!platform) return setError("Escolha a plataforma da sua loja.");
    setPhase("dados");
  };
  const toAuthorize = () => {
    setError(null);
    try {
      validateStoreFields(platform!, fields);
    } catch (e) {
      return setError(e instanceof MockError ? e.message : "Confira os dados.");
    }
    setPhase(info!.auth === "OAUTH" ? "autorizar" : "opcoes");
  };
  const connect = () => {
    setError(null);
    const r = run((d) => connectStore(d, { platform: platform!, fields, options }));
    if (r) {
      setSummary(r);
      setPhase("pronto");
      onDone?.(r);
    }
  };

  if (phase === "pronto" && summary && info)
    return (
      <div className="space-y-4">
        <Notice tone="success" title={`Loja conectada: ${info.name}`}>
          A partir de agora o Jett e a loja trabalham juntos. O que foi trazido agora:
        </Notice>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {[
            options.catalog && `${summary.linked + summary.created} produtos sincronizados (${summary.created} novos vindos da loja${summary.costFilled ? ", já com custo" : ""})`,
            options.catalog && summary.onlyJett > 0 && `${summary.onlyJett} produtos só no Jett, prontos para publicar na loja`,
            options.stock && `${summary.stockFixed} diferença(s) de estoque corrigida(s)`,
            options.customers && `${summary.customersNew + summary.customersLinked} clientes (${summary.customersLinked} já existiam e foram juntados)`,
            options.orders && options.history && summary.history > 0 && `${summary.history} vendas dos últimos 12 meses (${formatBRL(summary.historyCents)}) trazidas como histórico`,
            options.orders && "Pedidos novos entram em Vendas sozinhos",
            options.chat && "Chat com a IA na loja",
          ]
            .filter(Boolean)
            .map((t) => (
              <li key={t as string} className="flex items-start gap-2 rounded-lg border border-line-2 px-3 py-2 text-ink-2">
                <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden /> {t}
              </li>
            ))}
        </ul>
      </div>
    );

  return (
    <div className="space-y-4">
      {phase === "plataforma" && (
        <>
          <p className="text-sm text-ink-2">Em qual plataforma está a sua loja virtual? O Jett passa a receber os pedidos, clientes e produtos dela e devolve estoque e status de entrega.</p>
          <PlatformGrid value={platform} onChange={(p) => (setPlatform(p), setFields({}), setError(null))} />
        </>
      )}

      {phase === "dados" && info && (
        <>
          <div className="flex items-center gap-2">
            <Store className="size-4 text-brand" aria-hidden />
            <p className="text-sm font-semibold text-ink">{info.name}</p>
            <Badge withIcon={false}>{info.short}</Badge>
          </div>
          <p className="text-sm text-ink-2">{info.how}</p>
          {info.fields.map((f) => (
            <Field key={f.key} label={f.label} htmlFor={`st-${f.key}`} hint={f.hint}>
              <Input id={`st-${f.key}`} type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false} placeholder={f.placeholder} value={fields[f.key] ?? ""} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />
            </Field>
          ))}
          {info.fields.some((f) => f.secret) && (
            <p className="flex items-start gap-1.5 text-xs text-ink-3">
              <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden /> A chave fica guardada criptografada e ninguém da equipe consegue vê-la depois; aparece só o final dela. Para cortar o acesso, apague a chave no painel da loja ou desconecte aqui.
            </p>
          )}
          {info.auth === "API" && (
            <Notice tone="info" title="Como funciona com outras plataformas">
              Ao conectar, o Jett gera um endereço e um token só da sua empresa. Quem cuida do site configura o envio de pedidos para esse endereço e consulta estoque e preços pela API do Jett.
            </Notice>
          )}
          {info.fields.length === 0 && <p className="text-sm text-ink-3">Não precisa preencher nada: no próximo passo você autoriza na própria {info.name}.</p>}
        </>
      )}

      {phase === "autorizar" && info && (
        <div className="space-y-3 rounded-xl border border-line bg-canvas p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <ShieldCheck className="size-4 text-brand" aria-hidden /> A {info.name} vai pedir sua confirmação
          </p>
          <p className="text-sm text-ink-2">
            Você entra na sua conta da {info.name} (com a sua senha, na página dela) e confirma que o Jett pode ver e atualizar:
          </p>
          <ul className="grid gap-1 text-sm text-ink-2 sm:grid-cols-2">
            {["Produtos e preços", "Estoque", "Pedidos e status de entrega", "Clientes", "Carrinhos abandonados", "Botão do chat nas páginas"].map((x) => (
              <li key={x} className="flex items-center gap-1.5">
                <Check className="size-3.5 text-ok" aria-hidden /> {x}
              </li>
            ))}
          </ul>
          <Sim>Na demonstração a {info.name} não é aberta. Clique em “Já autorizei” para seguir como se tivesse autorizado.</Sim>
        </div>
      )}

      {phase === "opcoes" && info && (
        <>
          <p className="text-sm text-ink-2">
            Tudo vem ligado. Desligue só o que não quiser trocar com a {info.name}; dá para mudar depois em Configurações → Integrações.
          </p>
          <SyncOptions options={options} onChange={(p) => setOptions({ ...options, ...p })} />
          <Sim>Na demonstração a loja tem produtos, clientes e saldos de exemplo. Nada é enviado para fora deste navegador.</Sim>
        </>
      )}

      {error && <Notice tone="danger">{error}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-2 pt-4">
        {phase === "plataforma" ? (
          onSkip ? (
            <Button variant="ghost" onClick={onSkip}>
              {skipLabel ?? "Conectar depois"}
            </Button>
          ) : (
            <span />
          )
        ) : (
          <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => (setError(null), setPhase(phase === "opcoes" ? (info?.auth === "OAUTH" ? "autorizar" : "dados") : phase === "autorizar" ? "dados" : "plataforma"))}>
            Voltar
          </Button>
        )}
        {phase === "plataforma" && <Button onClick={toData}>Continuar</Button>}
        {phase === "dados" && (
          <Button onClick={toAuthorize} icon={info?.auth === "OAUTH" ? <ShieldCheck className="size-4" /> : <KeyRound className="size-4" />}>
            {info?.auth === "OAUTH" ? `Autorizar na ${info.name}` : "Continuar"}
          </Button>
        )}
        {phase === "autorizar" && <Button onClick={() => setPhase("opcoes")}>Já autorizei</Button>}
        {phase === "opcoes" && (
          <Button onClick={connect} icon={<PlugZap className="size-4" />}>
            Conectar e trazer os dados
          </Button>
        )}
      </div>
    </div>
  );
}
