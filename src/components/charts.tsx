"use client";

import {
  Cell,
  LabelList,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
  ComposedChart,
} from "recharts";
import { cloneElement, useEffect, useLayoutEffect, useRef, useState, type ReactElement } from "react";

/** Mesmo tempo e curva do menu ao abrir/recolher (AppShell: SLIDE_MS / SLIDE_EASE). */
const RESIZE_MS = 200;
const RESIZE_EASE = "cubic-bezier(0.2, 0, 0, 1)";

/**
 * Partes do gráfico que acompanham a mudança de largura. "stretch" estica (barras, linha, grade);
 * "move" só desliza, sem deformar (datas, valores dos eixos, legenda, rótulos).
 * A chave liga a parte antiga à nova: datas que aparecem ou somem conforme a largura são casadas pelo texto.
 */
const PARTS: { sel: string; kind: "stretch" | "move"; key: (el: Element, i: number) => string }[] = [
  { sel: ".recharts-bar-rectangle", kind: "stretch", key: (_, i) => `bar${i}` },
  { sel: ".recharts-line-curve", kind: "stretch", key: (_, i) => `line${i}` },
  { sel: ".recharts-cartesian-grid-horizontal line", kind: "stretch", key: (_, i) => `grid${i}` },
  { sel: ".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-label", kind: "move", key: (el) => `x:${el.textContent}` },
  // os valores dos eixos verticais não mudam com a largura: mesma ordem antes e depois
  { sel: ".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-label", kind: "move", key: (el, i) => `y${i}:${el.textContent}` },
  { sel: ".recharts-label-list .recharts-label", kind: "move", key: (_, i) => `label${i}` },
  { sel: ".recharts-legend-item", kind: "move", key: (_, i) => `legend${i}` },
];
type Snap = Map<string, { x: number; w: number }>;

function snapshot(root: HTMLElement): Snap {
  const left = root.getBoundingClientRect().left;
  const out: Snap = new Map();
  for (const p of PARTS)
    root.querySelectorAll(p.sel).forEach((el, i) => {
      const k = p.key(el, i);
      if (out.has(k)) return;
      const r = el.getBoundingClientRect();
      out.set(k, { x: r.left - left, w: r.width });
    });
  return out;
}

/**
 * Substitui o ResponsiveContainer. Quando a largura muda (abrir/recolher o menu, girar a tela),
 * o gráfico é redesenhado uma vez só, já no tamanho final, e cada parte desliza do lugar antigo
 * para o novo com transform (feito pela placa de vídeo), junto com o deslize da tela.
 * Redesenhar o gráfico a cada quadro custa caro e deixava o movimento engasgado.
 */
function SmoothContainer({ children }: { children: ReactElement<{ width?: number; height?: number }> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const current = useRef<{ w: number; h: number } | null>(null);
  const before = useRef<Snap | null>(null);
  const running = useRef<Animation[]>([]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      const old = current.current;
      if (old && old.w === w && old.h === h) return;
      // guarda onde cada parte está agora (inclusive no meio de um deslize) para continuar dali
      const animate = old && old.h === h && w > 0 && !reduce.matches && !document.hidden && typeof el.animate === "function";
      before.current = animate ? snapshot(el) : null;
      running.current.forEach((a) => a.cancel());
      running.current = [];
      current.current = { w, h };
      setSize({ w, h });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      running.current.forEach((a) => a.cancel());
    };
  }, []);

  useLayoutEffect(() => {
    const root = ref.current;
    const old = before.current;
    before.current = null;
    if (!root || !old) return;
    const t0 = performance.now();
    // leva cada parte do lugar antigo (foto tirada antes) para o lugar atual, todas no mesmo relógio
    const play = () => {
      running.current.forEach((a) => a.cancel());
      const elapsed = performance.now() - t0;
      const left = root.getBoundingClientRect().left;
      const opts: KeyframeAnimationOptions = { duration: RESIZE_MS, easing: RESIZE_EASE };
      const anims: Animation[] = [];
      const seen = new Set<string>();
      for (const p of PARTS)
        root.querySelectorAll(p.sel).forEach((node, i) => {
          const el = node as HTMLElement | SVGElement;
          const k = p.key(el, i);
          if (seen.has(k)) return;
          seen.add(k);
          const r = el.getBoundingClientRect();
          const was = old.get(k);
          let a: Animation | null = null;
          if (!was) a = el.animate([{ opacity: 0 }, { opacity: 1 }], opts);
          else {
            const x = r.left - left;
            const dx = p.kind === "stretch" ? was.x - x : was.x + was.w / 2 - (x + r.width / 2);
            const sx = p.kind === "stretch" && r.width > 0 ? was.w / r.width : 1;
            if (Math.abs(dx) < 0.5 && Math.abs(sx - 1) < 0.005) return;
            const frame = { transformBox: el instanceof SVGElement ? "fill-box" : "border-box", transformOrigin: "0 0" };
            a = el.animate([{ ...frame, transform: `translateX(${dx}px) scaleX(${sx})` }, { ...frame, transform: "none" }], opts);
          }
          a.currentTime = elapsed;
          anims.push(a);
        });
      running.current = anims;
    };
    play();
    // o recharts ainda acerta as datas do eixo e a legenda num segundo desenho logo depois: refaz a conta, sem recomeçar
    const mo = new MutationObserver(() => {
      if (performance.now() - t0 < RESIZE_MS) play();
    });
    mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["x", "y", "d", "width", "transform"] });
    const stop = setTimeout(() => mo.disconnect(), RESIZE_MS);
    return () => {
      mo.disconnect();
      clearTimeout(stop);
    };
  }, [size]);

  return (
    <div ref={ref} className="relative h-full w-full overflow-hidden">
      {size && size.w > 0 && size.h > 0 && <div className="absolute left-0 top-0">{cloneElement(children, { width: size.w, height: size.h })}</div>}
    </div>
  );
}

export const CHART_COLORS = {
  brand: "var(--chart-brand, #7047EB)",
  teal: "var(--chart-second, #0E9384)",
  amber: "var(--chart-second, #D97706)",
  muted: "var(--chart-muted, #0E9384)",
  slate: "#64748B",
  red: "#DC2626",
  blue: "#2563EB",
};

/** Caixa de detalhe ao passar o mouse; na nova interface (v2) ganha sombra e cantos do tema. */
const tooltipStyle = {
  borderRadius: 10,
  borderColor: "var(--chart-tooltip-border, #E3E6EF)",
  fontSize: 12,
  boxShadow: "var(--shadow-pop, none)",
};
const barCursor = { fill: "var(--chart-grid, #EEF0F6)", opacity: 0.7 };

const axis = { fontSize: 11, fill: "var(--chart-axis, #6B7390)" };
const brlShort = (v: number) =>
  Math.abs(v) >= 1000
    ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`
    : `R$ ${v.toLocaleString("pt-BR")}`;
const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function SalesAndSupportChart({
  data,
  highlightLast,
}: {
  data: {
    label: string;
    vendas: number;
    valor: number;
    atendimentos: number;
  }[];
  /** Destaca só as últimas N barras na cor da marca; as anteriores ficam em cinza. */
  highlightLast?: number;
}) {
  const restFrom = highlightLast && data.length > highlightLast ? data.length - highlightLast : 0;
  return (
    <div
      className="h-64 w-full"
      role="img"
      aria-label="Gráfico de vendas (valor) e atendimentos por dia"
    >
      <SmoothContainer>
        <ComposedChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid stroke="var(--chart-grid, #EEF0F6)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={axis}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={18}
          />
          <YAxis
            yAxisId="v"
            tick={axis}
            tickLine={false}
            axisLine={false}
            tickFormatter={brlShort}
            width={70}
          />
          <YAxis
            yAxisId="a"
            orientation="right"
            tick={axis}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={28}
          />
          <Tooltip
            cursor={barCursor}
            formatter={(v, n) =>
              n === "Valor vendido" ? brl(Number(v)) : String(v)
            }
            labelStyle={{ fontWeight: 600 }}
            contentStyle={tooltipStyle}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
          <Bar
            yAxisId="v"
            dataKey="valor"
            name="Valor vendido"
            fill={CHART_COLORS.brand}
            radius={[3, 3, 0, 0]}
            maxBarSize={20}
            isAnimationActive={false}
          >
            {restFrom > 0 &&
              data.map((d, i) => (
                <Cell key={d.label} fill={i < restFrom ? "var(--chart-rest, #d9d9dc)" : CHART_COLORS.brand} />
              ))}
          </Bar>
          <Line
            yAxisId="a"
            dataKey="atendimentos"
            name="Atendimentos"
            stroke={CHART_COLORS.muted}
            strokeWidth={2}
            strokeDasharray="var(--chart-dash, none)"
            dot={false}
            type="monotone"
            isAnimationActive={false}
          />
        </ComposedChart>
      </SmoothContainer>
    </div>
  );
}

export function SimpleBars({
  data,
  dataKey,
  nameKey,
  label,
  money,
  color = CHART_COLORS.brand,
  height = 220,
  horizontal,
}: {
  data: Record<string, unknown>[];
  dataKey: string;
  nameKey: string;
  label: string;
  money?: boolean;
  color?: string;
  height?: number;
  horizontal?: boolean;
}) {
  return (
    <div className="w-full" style={{ height }} role="img" aria-label={label}>
      <SmoothContainer>
        <BarChart
          data={data}
          layout={horizontal ? "vertical" : "horizontal"}
          margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
        >
          <CartesianGrid
            stroke="var(--chart-grid, #EEF0F6)"
            vertical={!!horizontal}
            horizontal={!horizontal}
          />
          {horizontal ? (
            <>
              <XAxis
                type="number"
                tick={axis}
                tickLine={false}
                axisLine={false}
                tickFormatter={money ? brlShort : undefined}
              />
              <YAxis
                type="category"
                dataKey={nameKey}
                tick={axis}
                tickLine={false}
                axisLine={false}
                width={110}
              />
            </>
          ) : (
            <>
              <XAxis
                dataKey={nameKey}
                tick={axis}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={axis}
                tickLine={false}
                axisLine={false}
                tickFormatter={money ? brlShort : undefined}
                width={money ? 70 : 32}
                allowDecimals={false}
              />
            </>
          )}
          <Tooltip
            cursor={barCursor}
            formatter={(v) =>
              money ? brl(Number(v)) : Number(v).toLocaleString("pt-BR")
            }
            contentStyle={tooltipStyle}
          />
          <Bar
            dataKey={dataKey}
            name={label}
            fill={color}
            radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
            maxBarSize={36}
            isAnimationActive={false}
          />
        </BarChart>
      </SmoothContainer>
    </div>
  );
}

export function AgingChart({
  data,
}: {
  data: { label: string; units: number; valueCents: number }[];
}) {
  const rows = data.map((d) => ({
    faixa: d.label,
    valor: d.valueCents / 100,
    unidades: d.units,
  }));
  return (
    <div
      className="h-60 w-full"
      role="img"
      aria-label="Estoque por faixa de idade: valor a custo e unidades"
    >
      <SmoothContainer>
        <ComposedChart
          data={rows}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid stroke="var(--chart-grid, #EEF0F6)" vertical={false} />
          <XAxis
            dataKey="faixa"
            tick={axis}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            yAxisId="v"
            tick={axis}
            tickLine={false}
            axisLine={false}
            tickFormatter={brlShort}
            width={70}
          />
          <YAxis
            yAxisId="u"
            orientation="right"
            tick={axis}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={32}
          />
          <Tooltip
            cursor={barCursor}
            formatter={(v, n) =>
              n === "Valor a custo" ? brl(Number(v)) : `${v} un.`
            }
            contentStyle={tooltipStyle}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
          <Bar
            yAxisId="v"
            dataKey="valor"
            name="Valor a custo"
            fill={CHART_COLORS.brand}
            radius={[4, 4, 0, 0]}
            maxBarSize={40}
            isAnimationActive={false}
          />
          <Line
            yAxisId="u"
            dataKey="unidades"
            name="Unidades"
            stroke={CHART_COLORS.amber}
            strokeWidth={2}
            type="linear"
            isAnimationActive={false}
          />
        </ComposedChart>
      </SmoothContainer>
    </div>
  );
}

export function TrendLine({
  data,
  dataKey,
  label,
  color = CHART_COLORS.brand,
}: {
  data: Record<string, unknown>[];
  dataKey: string;
  label: string;
  color?: string;
}) {
  return (
    <div className="h-52 w-full" role="img" aria-label={label}>
      <SmoothContainer>
        <LineChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid stroke="var(--chart-grid, #EEF0F6)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={axis}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={18}
          />
          <YAxis
            tick={axis}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={28}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Line
            dataKey={dataKey}
            name={label}
            stroke={color}
            strokeWidth={2}
            dot={false}
            type="monotone"
            isAnimationActive={false}
          />
        </LineChart>
      </SmoothContainer>
    </div>
  );
}

/** Métrica do período (barras) contra o mesmo intervalo anterior (linha tracejada). */
export function MetricChart({
  data,
  name,
  money,
  height = 260,
}: {
  data: { label: string; atual: number; anterior: number }[];
  name: string;
  money?: boolean;
  height?: number;
}) {
  const fmt = (v: number) =>
    money ? brl(v) : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return (
    <div
      className="w-full"
      style={{ height }}
      role="img"
      aria-label={`${name}: período atual em barras e período anterior em linha tracejada`}
    >
      <SmoothContainer>
        <ComposedChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid stroke="var(--chart-grid, #EEF0F6)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={axis}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={18}
          />
          <YAxis
            tick={axis}
            tickLine={false}
            axisLine={false}
            tickFormatter={
              money ? brlShort : (v) => Number(v).toLocaleString("pt-BR")
            }
            width={money ? 70 : 36}
            allowDecimals={!money}
          />
          <Tooltip
            cursor={barCursor}
            formatter={(v, n) => [fmt(Number(v)), n]}
            labelStyle={{ fontWeight: 600 }}
            contentStyle={tooltipStyle}
          />
          <Bar
            dataKey="atual"
            name="Período atual"
            fill={CHART_COLORS.brand}
            radius={[3, 3, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
          <Line
            dataKey="anterior"
            name="Período anterior"
            stroke={CHART_COLORS.muted}
            strokeWidth={1.75}
            strokeDasharray="var(--chart-dash, none)"
            dot={false}
            type="monotone"
            isAnimationActive={false}
          />
        </ComposedChart>
      </SmoothContainer>
    </div>
  );
}

/** Idade do estoque em barras de valor; as unidades vão escritas sobre cada barra (faixas não são contínuas). */
export function AgingBars({ data, height = 240 }: { data: { label: string; units: number; valueCents: number }[]; height?: number }) {
  const rows = data.map((d) => ({ faixa: d.label, valor: d.valueCents / 100, rotulo: d.units ? `${d.units.toLocaleString("pt-BR")} un.` : "" }));
  return (
    <div className="w-full" style={{ height }} role="img" aria-label={`Valor a custo por idade do lote: ${rows.map((r) => `${r.faixa} ${brl(r.valor)}${r.rotulo ? ` (${r.rotulo})` : ""}`).join("; ")}`}>
      <SmoothContainer>
        <BarChart data={rows} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--chart-grid, #EEF0F6)" vertical={false} />
          <XAxis dataKey="faixa" tick={axis} tickLine={false} axisLine={false} />
          <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={brlShort} width={70} />
          <Tooltip cursor={barCursor} formatter={(v) => brl(Number(v))} contentStyle={tooltipStyle} />
          <Bar dataKey="valor" name="Valor a custo" fill={CHART_COLORS.brand} radius={[3, 3, 0, 0]} maxBarSize={56} isAnimationActive={false}>
            <LabelList dataKey="rotulo" position="top" style={{ fontSize: 11, fill: "var(--chart-axis, #6B7390)" }} />
          </Bar>
        </BarChart>
      </SmoothContainer>
    </div>
  );
}
