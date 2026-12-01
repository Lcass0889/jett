"use client";

import Link from "next/link";
import { useNavLinkClick } from "./nav-progress";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  Bot,
  Boxes,
  ChevronDown,
  HeartHandshake,
  LayoutDashboard,
  Mail,
  Menu,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShoppingCart,
  Sparkles,
  MessageSquareText,
  X,
  type LucideIcon,
} from "lucide-react";
import { Badge, cx } from "@/components/ui";
import { JettMark, JettRailLogo, JettWordmark } from "@/components/brand/JettLogo";

/** Marca: o logo Jett da usuária (brand/jett/logo). Branco no menu escuro; marinho em fundo claro (v2). Recolhido: só o J. */
export function Logo({ compact, v2 }: { compact?: boolean; v2?: boolean; name?: string }) {
  const color = v2 ? "text-sidebar" : "text-white";
  return compact ? (
    <JettMark className={cx("w-auto", v2 ? "h-8" : "h-11", color)} />
  ) : (
    <JettWordmark className={cx("w-auto", v2 ? "h-9" : "h-14", color)} />
  );
}

/** Abrir e recolher o menu: mesma duração e curva para a borda do menu e para o deslize da tela. */
const SLIDE_MS = 200;
const SLIDE_EASE = "cubic-bezier(0.2, 0, 0, 1)";

export const NAV = [
  { href: "", label: "Dashboard", icon: LayoutDashboard },
  { href: "/atendimento", label: "Atendimento", icon: MessagesSquare },
  { href: "/vendas", label: "Gestão de vendas", icon: ShoppingCart },
  { href: "/crm", label: "Pós-venda e CRM", icon: HeartHandshake },
  { href: "/inventario", label: "Inventário inteligente", icon: Boxes },
  { href: "/mailx", label: "MailX", icon: Mail },
] as const;

/** Item do menu lateral. `after` (só para extras): href do módulo depois do qual ele aparece. */
export type NavEntry = { href: string; label: string; icon: LucideIcon; after?: string };

export const AUX_NAV = [
  { href: "/assistente", label: "Assistente IA", icon: Bot },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
] as const;

/** Nomes curtos da nova interface (v2). */
const V2_LABEL: Record<string, string> = {
  "": "Painel",
  "/atendimento": "Atendimento",
  "/vendas": "Vendas",
  "/crm": "Clientes",
  "/inventario": "Estoque",
  "/mailx": "E-mail",
  "/assistente": "Assistente",
  "/configuracoes": "Configurações",
};

/** Subitem do menu lateral: abre a aba `?tab=key` do módulo. A aba padrão é a marcada com `isDefault` ou, sem marca, a primeira da lista. */
export type NavSubitem = { key: string; label: string; count?: number; isDefault?: boolean };

const defaultKey = (items: NavSubitem[]) => (items.find((it) => it.isDefault) ?? items[0])?.key;

/** Lista de subitens de um módulo; marca o ativo pela aba da URL. */
function SubnavLinks({ items, href, onModule, v2 }: { items: NavSubitem[]; href: string; onModule: boolean; v2: boolean }) {
  const sp = useSearchParams();
  return <SubnavList items={items} href={href} active={onModule ? (sp.get("tab") ?? defaultKey(items)) : null} v2={v2} />;
}

function SubnavList({ items, href, active, v2 }: { items: NavSubitem[]; href: string; active: string | null; v2: boolean }) {
  const navClick = useNavLinkClick();
  const def = defaultKey(items);
  return (
    <ul className={cx("space-y-0.5 border-l py-1 pl-3", v2 ? "ml-[21px] border-line" : "ml-[24px] border-white/10")}>
      {items.map((it, i) => {
        const on = active === it.key;
        return (
          <li key={it.key} className="subnav-item" style={{ "--i": i } as React.CSSProperties}>
            <Link
              href={it.key === def ? href : `${href}?tab=${it.key}`}
              onClick={navClick(it.key === def ? href : `${href}?tab=${it.key}`)}
              aria-current={on ? "page" : undefined}
              className={cx(
                "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors duration-150",
                v2
                  ? on
                    ? "bg-surface font-semibold text-ink"
                    : "text-ink-2 hover:bg-sidebar-2 hover:text-ink"
                  : on
                    ? "bg-white/[0.07] font-semibold text-white"
                    : "text-sidebar-text hover:bg-white/[0.04] hover:text-white",
              )}
            >
              <span className="truncate">{it.label}</span>
              {!!it.count && (
                <span className={cx("ml-auto text-[11px] tabular", v2 ? "text-ink-3" : "text-white/50")}>
                  {it.count}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export type ShellNotification = {
  id: string;
  title: string;
  body?: string;
  href?: string;
  at: string;
  read: boolean;
};
export type SearchResult = {
  group: string;
  label: string;
  sub?: string;
  href: string;
};

export function AppShell({
  basePath,
  orgName,
  userName,
  roleLabel,
  modeBadge,
  notifications,
  onReadNotifications,
  onSearch,
  profileMenu,
  assistant,
  banner,
  ui,
  primaryAction,
  navBadges,
  sidebarFooter,
  shortLabels,
  brandName = "Jett",
  navSubitems,
  logo,
  extraNav,
  autoCollapse,
  children,
}: {
  basePath: string;
  orgName: string;
  userName: string;
  roleLabel: string;
  modeBadge?: ReactNode;
  notifications: ShellNotification[];
  onReadNotifications: () => void;
  onSearch: (q: string) => SearchResult[] | Promise<SearchResult[]>;
  profileMenu?: ReactNode;
  assistant?: (open: boolean, close: () => void) => ReactNode;
  banner?: ReactNode;
  /** "v2" liga a nova interface (estrutura e nomes); os estilos vêm de [data-ui="v2"]. */
  ui?: "v2";
  /** Ação principal na barra superior (v2), ex.: "Nova venda". */
  primaryAction?: ReactNode;
  /** Contadores ao lado dos itens do menu (v2), por href: ex.: { "/atendimento": 2 }. */
  navBadges?: Record<string, number>;
  /** Conteúdo fixo no rodapé do menu lateral (v2), ex.: aviso de demonstração. */
  sidebarFooter?: ReactNode;
  /** Nomes curtos no menu (Painel, Vendas, Clientes, Estoque, E-mail) sem mudar o restante do visual. */
  shortLabels?: boolean;
  /** Nome do produto no menu, títulos e rótulos (padrão: Jett). */
  brandName?: string;
  /** Subitens por módulo (href): o item vira um botão que abre e fecha a lista. */
  navSubitems?: Record<string, NavSubitem[]>;
  /** Logo próprio no topo do menu escuro (recebe se o menu está recolhido); padrão: quadrado com a inicial e o nome. */
  logo?: (compact: boolean) => ReactNode;
  /** Módulos extras no menu (ex.: só na demonstração), inseridos depois do módulo `after` (href). */
  extraNav?: NavEntry[];
  /** Menu recolhe sozinho (só ícones): abre ao passar o mouse ou com o teclado, empurrando a tela (não fica por cima), e só fecha quando o mouse (ou o foco) sai dele; trocar de tela com o mouse no menu não fecha. */
  autoCollapse?: boolean;
  children: ReactNode;
}) {
  // módulos do menu: os fixos + os extras (cada um logo depois do módulo indicado)
  const mainNav = useMemo<NavEntry[]>(() => {
    const list: NavEntry[] = [...NAV];
    for (const x of extraNav ?? []) {
      const i = list.findIndex((n) => n.href === x.after);
      list.splice(i >= 0 ? i + 1 : list.length, 0, x);
    }
    return list;
  }, [extraNav]);
  const v2 = ui === "v2";
  const label = (n: { href: string; label: string }) =>
    v2 || shortLabels ? (V2_LABEL[n.href] ?? n.label) : n.label;
  const pathname = usePathname();
  const [storedCollapsed, setCollapsed] = useState(false);
  const [peek, setPeek] = useState(false);
  // arrumação interna do menu (textos, logo): abre junto com a largura, mas só recolhe
  // depois que a largura terminou de fechar — assim os textos são cobertos pela borda, sem pular
  const [layoutOpen, setLayoutOpen] = useState(false);
  // recolher automático: aberto só enquanto o mouse ou o foco estiverem no menu
  const rail = autoCollapse ? !peek : storedCollapsed; // largura do menu e espaço da tela
  const collapsed = autoCollapse ? !layoutOpen : storedCollapsed; // arrumação interna
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const layoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // o mouse está sobre o menu? (perder o foco com o mouse em cima não fecha: ex.: a lista que tinha o foco foi fechada)
  const pointerIn = useRef(false);
  const setPeekSoon = (v: boolean, ms: number) => {
    if (peekTimer.current) clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => {
      setPeek(v);
      if (layoutTimer.current) clearTimeout(layoutTimer.current);
      if (v) setLayoutOpen(true);
      else {
        // recolheu: fecha as outras listas, mas a da área em que a pessoa está continua aberta
        setOpenGroup(currentGroup.current);
        layoutTimer.current = setTimeout(() => setLayoutOpen(false), SLIDE_MS);
      }
    }, ms);
  };
  useEffect(
    () => () => {
      if (peekTimer.current) clearTimeout(peekTimer.current);
      if (layoutTimer.current) clearTimeout(layoutTimer.current);
    },
    [],
  );
  // A tela acompanha o menu sem recalcular a página a cada quadro: o espaço muda de uma vez
  // e o conteúdo desliza até o lugar com transform (feito pela placa de vídeo). Interromper no meio continua de onde está.
  const contentRef = useRef<HTMLDivElement>(null);
  const prevRail = useRef(rail);
  const slide = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    if (prevRail.current === rail) return;
    prevRail.current = rail;
    const el = contentRef.current;
    if (!autoCollapse || !el || !el.animate) return;
    if (!window.matchMedia("(min-width: 1024px)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const now = getComputedStyle(el).transform;
    const t = now && now !== "none" ? new DOMMatrixReadOnly(now).m41 : 0;
    const delta = (v2 ? 232 - 64 : 256 - 72) * (rail ? 1 : -1);
    slide.current?.cancel();
    slide.current = el.animate([{ transform: `translateX(${t + delta}px)` }, { transform: "translateX(0)" }], { duration: SLIDE_MS, easing: SLIDE_EASE });
  }, [rail, autoCollapse, v2]);
  const [mobileOpen, setMobileOpen] = useState(false);
  // fechando: o menu do celular continua montado até terminar de sair (sai pelo mesmo caminho por onde entrou)
  const [mobileClosing, setMobileClosing] = useState(false);
  const closeMobile = useCallback(() => {
    setMobileOpen((o) => {
      if (o) setMobileClosing(true);
      return false;
    });
  }, []);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeMobile();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, closeMobile]);
  const [assistantOpen, setAssistantOpen] = useState(false);
  // ao trocar de tela pelo menu do celular, ele sai deslizando
  useEffect(() => {
    closeMobile();
  }, [pathname, closeMobile]);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("xiters-sidebar") === "1");
    } catch {}
  }, []);
  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("xiters-sidebar", c ? "0" : "1");
      } catch {}
      return !c;
    });
  };
  const isActive = (href: string) => {
    const full = `${basePath}${href}`;
    if (href === "")
      return pathname === basePath || pathname === `${basePath}/`;
    return pathname === full || pathname.startsWith(full + "/");
  };
  const current = [...mainNav, ...AUX_NAV].find((n) => isActive(n.href));
  // grupo aberto no menu: começa no módulo atual e acompanha a navegação
  const currentHref = current && navSubitems?.[current.href] ? current.href : null;
  const [openGroup, setOpenGroup] = useState<string | null>(currentHref);
  const currentGroup = useRef<string | null>(currentHref);
  useEffect(() => {
    currentGroup.current = currentHref;
  }, [currentHref]);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    // a lista da área atual fica aberta (também com o menu recolhido sozinho)
    if (currentHref) setOpenGroup(currentHref);
  }

  const navLink = (n: NavEntry) => {
    const active = isActive(n.href);
    const Icon = n.icon;
    return (
      <Link
        key={n.href}
        href={`${basePath}${n.href}` || "/"}
        aria-current={active ? "page" : undefined}
        title={collapsed ? label(n) : undefined}
        className={cx(
          v2
            ? cx(
                "group relative flex items-center gap-2.5 rounded-[7px] border px-2.5 py-[6px] text-[13.5px] transition-colors duration-150",
                active
                  ? "border-line bg-surface font-semibold text-ink shadow-[var(--shadow-raised)]"
                  : "border-transparent font-medium text-ink-2 hover:bg-sidebar-2 hover:text-ink",
              )
            : cx(
                // altura fixa e ícone no mesmo lugar aberto ou recolhido: nada pula quando o menu troca de arrumação
                "group relative flex h-[41px] items-center gap-3 rounded-lg pl-[15px] pr-3 text-[14px] font-medium transition-colors un:h-auto un:gap-2.5 un:py-2",
                active
                  ? "bg-white/[0.08] text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-brand un:bg-white/[0.07] un:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] un:before:hidden"
                  : "text-sidebar-text hover:bg-white/[0.04] hover:text-white",
              ),
          collapsed && (v2 ? "lg:justify-center lg:px-0" : "lg:pr-0"),
        )}
      >
        <Icon
          className={cx(
            "shrink-0",
            v2
              ? cx(
                  "size-[17px]",
                  active ? "text-brand" : "text-ink-3 group-hover:text-ink-2",
                )
              : cx("size-[18px]", active ? "text-[var(--jett-sky)] un:text-white" : ""),
          )}
          aria-hidden
        />
        <span className={cx("truncate", collapsed && "lg:sr-only")}>
          {label(n)}
        </span>
        {!!navBadges?.[n.href] && (
          <span
            className={cx(
              "ml-auto rounded-[5px] px-1.5 text-[11px] font-semibold leading-[18px] tabular",
              v2 ? "bg-line text-ink-2" : "bg-white/10 text-white/80 un:bg-transparent un:px-0 un:font-mono un:text-xs un:font-normal un:text-white/50",
              collapsed &&
                "lg:absolute lg:right-1 lg:top-0.5 lg:ml-0 lg:bg-brand lg:px-1 lg:text-[10px] lg:leading-4 lg:text-white menu-badge-rail",
            )}
          >
            {navBadges[n.href]}
            <span className="sr-only"> pendentes</span>
          </span>
        )}
      </Link>
    );
  };

  const navItem = (n: NavEntry) => {
    const subs = navSubitems?.[n.href];
    if (!subs?.length) return navLink(n);
    const open = openGroup === n.href;
    const active = isActive(n.href);
    const full = `${basePath}${n.href}`;
    const onModule = pathname === full;
    const Icon = n.icon;
    const listId = `subnav${n.href.replace(/\//g, "-")}`;
    return (
      <div key={n.href}>
        <div className="relative">
          {/* nome: vai para a área; seta: abre e fecha a lista */}
          <Link
            href={full}
            aria-current={onModule ? "page" : undefined}
            title={collapsed ? label(n) : undefined}
            className={cx(
              v2
                ? cx(
                    "group relative flex items-center gap-2.5 rounded-[7px] border border-transparent py-[6px] pl-2.5 pr-10 text-[13.5px] transition-colors duration-150",
                    active ? "font-semibold text-ink" : "font-medium text-ink-2 hover:bg-sidebar-2 hover:text-ink",
                  )
                : cx(
                    "group relative flex h-[41px] items-center gap-3 rounded-lg pl-[15px] pr-11 text-[14px] font-medium transition-colors un:h-auto un:gap-2.5 un:py-2",
                    active ? "text-white" : "text-sidebar-text hover:bg-white/[0.04] hover:text-white",
                  ),
              collapsed && (v2 ? "lg:justify-center lg:px-0" : "lg:pr-0"),
            )}
          >
            <Icon
              className={cx(
                "shrink-0",
                v2
                  ? cx("size-[17px]", active ? "text-brand" : "text-ink-3 group-hover:text-ink-2")
                  : cx("size-[18px]", active ? "text-[var(--jett-sky)] un:text-white" : ""),
              )}
              aria-hidden
            />
            <span className={cx("truncate", collapsed && "lg:sr-only")}>{label(n)}</span>
            {!!navBadges?.[n.href] && !(open && !collapsed) && (
              <span
                className={cx(
                  "ml-auto rounded-[5px] px-1.5 text-[11px] font-semibold leading-[18px] tabular",
                  v2 ? "bg-line text-ink-2" : "bg-white/10 text-white/80",
                  collapsed &&
                    "lg:absolute lg:right-1 lg:top-0.5 lg:ml-0 lg:bg-brand lg:px-1 lg:text-[10px] lg:leading-4 lg:text-white menu-badge-rail",
                )}
              >
                {navBadges[n.href]}
                <span className="sr-only"> pendentes</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={`${open ? "Fechar" : "Abrir"} lista de ${label(n)}`}
            onClick={() => setOpenGroup(open ? null : n.href)}
            className={cx(
              "absolute inset-y-0 right-1 my-auto grid size-8 place-items-center rounded-md transition-colors",
              v2 ? "text-ink-3 hover:bg-line hover:text-ink" : "text-white/60 hover:bg-white/10 hover:text-white",
              collapsed && "lg:hidden",
            )}
          >
            <ChevronDown
              aria-hidden
              className={cx(
                "size-4 transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </button>
        </div>
        <div
          id={listId}
          inert={!open}
          data-open={open}
          onTransitionEnd={(e) => {
            // abriu e a lista passou da borda de baixo (ex.: Configurações em telas mais baixas): rola o menu até ela
            if (!open || e.target !== e.currentTarget || e.propertyName !== "grid-template-rows") return;
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            e.currentTarget.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
          }}
          className={cx(
            "grid motion-reduce:transition-none",
            // abrir e fechar são o espelho um do outro: a lista muda de altura no lugar (curva de "mudar de forma",
            // ritmo uniforme do começo ao fim), com o texto acompanhando — nenhum dos dois sentidos "pula"
            // ao abrir, cada item entra (esmaece e desce um pouco) logo depois do anterior, acompanhando a lista que cresce
            // — antes o bloco esmaecia inteiro e os itens de baixo, revelados no fim, apareciam de uma vez (regras .subnav-item)
            open
              ? "grid-rows-[1fr] opacity-100 [transition:grid-template-rows_240ms_var(--ease-move)]"
              : "grid-rows-[0fr] opacity-0 [transition:grid-template-rows_240ms_var(--ease-move),opacity_220ms_var(--ease-move)]",
            collapsed && "lg:hidden",
          )}
        >
          <div
            className={cx(
              "min-h-0 overflow-hidden motion-reduce:transition-none",
              // os itens sobem um pouco ao fechar e descem ao abrir: reforça para onde a lista vai
              open ? "translate-y-0" : "-translate-y-1",
              "[transition:translate_240ms_var(--ease-move)]",
            )}
          >
            <Suspense fallback={<SubnavList items={subs} href={full} active={null} v2={v2} />}>
              <SubnavLinks items={subs} href={full} onModule={onModule} v2={v2} />
            </Suspense>
          </div>
        </div>
      </div>
    );
  };

  const sidebar = v2 ? (
    <div className="flex h-full flex-col border-r border-line bg-sidebar">
      {/* logo centralizada no topo (aberto ou recolhido); o "fechar" do celular fica no canto e não a desloca */}
      <div className={cx("relative flex h-14 items-center justify-center px-4", collapsed && "lg:px-0")}>
        <Link href={basePath || "/"} aria-label={`${brandName} — início`}>
          <Logo compact={collapsed} v2 name={brandName} />
        </Link>
        <button
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-ink-3 hover:bg-line-2 lg:hidden"
          onClick={closeMobile}
          aria-label="Fechar menu"
        >
          <X className="size-5" />
        </button>
      </div>
      <div
        className={cx(
          "mx-3 mb-4 flex items-center gap-2.5 rounded-lg px-1.5 py-1",
          collapsed && "lg:hidden",
        )}
      >
        <span
          className="grid size-8 shrink-0 place-items-center rounded-[7px] bg-ink text-[13px] font-semibold text-white"
          aria-hidden
        >
          {orgName.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold leading-tight text-ink">
            {orgName}
          </span>
          <span className="block truncate text-[11.5px] leading-tight text-ink-3">
            {roleLabel}
          </span>
        </span>
      </div>
      <nav
        className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-2 scroll-thin"
        aria-label="Módulos"
      >
        {mainNav.map(navItem)}
        <div className="!my-3 border-t border-line-2" />
        {AUX_NAV.map(navItem)}
      </nav>
      <div className="space-y-2 border-t border-line p-3">
        {sidebarFooter && (
          <div className={cx(collapsed && "lg:hidden")}>{sidebarFooter}</div>
        )}
        <button
          onClick={toggleCollapsed}
          className={cx(
            "hidden w-full items-center gap-2.5 rounded-md px-2.5 py-[6px] text-[13px] text-ink-3 hover:bg-sidebar-2 hover:text-ink lg:flex",
            collapsed && "lg:justify-center lg:px-0",
          )}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-[17px]" />
          ) : (
            <PanelLeftClose className="size-[17px]" />
          )}
          <span className={cx(collapsed && "lg:sr-only")}>Recolher menu</span>
        </button>
      </div>
    </div>
  ) : (
    <div className="flex h-full flex-col bg-sidebar">
      {/* logo centralizada no topo (aberto ou recolhido); o "fechar" do celular fica no canto e não a desloca */}
      <div className={cx("relative flex h-16 items-center justify-center px-4 jt:h-20", collapsed && "lg:px-0")}>
        {logo ? (
          <Link href={basePath || "/"} aria-label={`${brandName} — início`}>
            {collapsed ? (
              <>
                {/* recolhido vale só no computador; no celular o menu abre inteiro */}
                <span className="lg:hidden">{logo(false)}</span>
                <span className="hidden lg:inline">{logo(true)}</span>
              </>
            ) : (
              logo(false)
            )}
          </Link>
        ) : (
          // logo Jett: no computador, o J desliza até a faixa recolhida e o "ett" some, junto com a borda do menu
          // (segue `rail`, que muda no início do movimento); no celular fica centralizado e inteiro
          <Link href={basePath || "/"} aria-label={`${brandName} — início`} className="rail-logo block" data-rail={rail}>
            <JettRailLogo className="h-14 w-auto text-white" />
          </Link>
        )}
        <button
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-sidebar-text hover:bg-white/10 lg:hidden"
          onClick={closeMobile}
          aria-label="Fechar menu"
        >
          <X className="size-5" />
        </button>
      </div>
      <nav
        className="flex-1 space-y-1 overflow-y-auto px-3 py-2 scroll-thin"
        aria-label="Módulos"
      >
        <p
          className={cx(
            "px-3 pb-1.5 text-xs font-medium text-white/40",
            (collapsed || shortLabels) && "lg:sr-only",
            shortLabels && "sr-only",
          )}
        >
          Operação
        </p>
        {mainNav.map(navItem)}
        <div className="my-3 border-t border-white/10" />
        <p
          className={cx(
            "px-3 pb-1.5 text-xs font-medium text-white/40",
            (collapsed || shortLabels) && "lg:sr-only",
            shortLabels && "sr-only",
          )}
        >
          Apoio
        </p>
        {AUX_NAV.map(navItem)}
      </nav>
      <div className={cx("border-t border-white/10 p-3", autoCollapse && "lg:hidden")}>
        <button
          onClick={toggleCollapsed}
          className={cx(
            "hidden w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-text hover:bg-white/5 hover:text-white lg:flex",
            collapsed && "lg:justify-center lg:px-0",
          )}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-[18px]" />
          ) : (
            <PanelLeftClose className="size-[18px]" />
          )}
          <span className={cx(collapsed && "lg:sr-only")}>Recolher menu</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-clip">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-[var(--shadow-pop)]"
      >
        Pular para o conteúdo
      </a>
      {/* sidebar desktop */}
      <aside
        onMouseEnter={
          autoCollapse
            ? () => {
                pointerIn.current = true;
                setPeekSoon(true, 120);
              }
            : undefined
        }
        onMouseLeave={
          autoCollapse
            ? () => {
                pointerIn.current = false;
                setPeekSoon(false, 200);
              }
            : undefined
        }
        onFocus={autoCollapse ? () => setPeekSoon(true, 0) : undefined}
        onBlur={
          autoCollapse
            ? (e) => {
                if (pointerIn.current) return;
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPeekSoon(false, 0);
              }
            : undefined
        }
        className={cx(
          "fixed inset-y-0 left-0 z-30 hidden lg:block",
          autoCollapse && !v2
            ? // largura fixa; a borda se move recortando a vista (feito pela placa de vídeo, sem recalcular o menu a cada quadro).
              // O recorte também vale para o mouse: com o menu recolhido, a parte escondida não abre o menu.
              "w-64 overflow-hidden [transition:clip-path_200ms_var(--ease-out)] motion-reduce:transition-none"
            : cx(
                !v2 && "transition-[width] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none",
                rail ? (v2 ? "w-16" : "w-[72px]") : v2 ? "w-[232px]" : "w-64",
                autoCollapse && "overflow-hidden",
              ),
        )}
        style={autoCollapse && !v2 ? { clipPath: rail ? "inset(0 184px 0 0)" : "inset(0 0 0 0)" } : undefined}
      >
        {autoCollapse ? (
          // largura interna fixa: durante a animação só a borda do menu se move, nada dentro dele é rearrumado
          <div className={cx("h-full", collapsed ? (v2 ? "w-16" : "w-[72px]") : v2 ? "w-[232px]" : "w-64")}>{sidebar}</div>
        ) : (
          sidebar
        )}
      </aside>
      {/* sidebar mobile */}
      {(mobileOpen || mobileClosing) && (
        <div className={cx("fixed inset-0 z-40 lg:hidden", mobileClosing && "pointer-events-none")}>
          <div className={cx("absolute inset-0 bg-ink/50", mobileClosing ? "menu-scrim-out" : "menu-scrim-in")} aria-hidden onClick={closeMobile} />
          <aside
            className={cx("absolute inset-y-0 left-0 w-72 max-w-[85vw]", mobileClosing ? "menu-drawer-out" : "menu-drawer-in")}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget && mobileClosing) setMobileClosing(false);
            }}
          >
            {sidebar}
          </aside>
        </div>
      )}
      <div
        ref={contentRef}
        className={cx(
          "flex min-h-screen flex-col",
          // no recolher automático o deslize é feito por animação (ver contentRef); no botão manual, transição simples
          !v2 && !autoCollapse && "transition-[padding]",
          rail
            ? v2
              ? "lg:pl-16"
              : "lg:pl-[72px]"
            : v2
              ? "lg:pl-[232px]"
              : "lg:pl-64",
        )}
      >
        <header
          className={cx(
            "sticky top-0 z-20 border-b border-line",
            v2
              ? "bg-surface/95 backdrop-blur-md"
              : "bg-surface/90 backdrop-blur-md",
          )}
        >
          <div
            className={cx(
              "flex items-center gap-3 px-4",
              v2 ? "h-14 sm:px-6 lg:px-8" : "h-16 sm:px-6",
            )}
          >
            <button
              className="rounded-md p-2 text-ink-2 hover:bg-line-2 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menu"
            >
              <Menu className="size-5" />
            </button>
            {v2 ? (
              <nav
                aria-label="Você está em"
                className="hidden min-w-0 shrink-0 items-center gap-1.5 text-[13.5px] md:flex md:w-56"
              >
                <span className="truncate text-ink-3">
                  {orgName.replace(/\s*\(.*\)$/, "")}
                </span>
                <span className="text-line" aria-hidden>
                  /
                </span>
                <span className="truncate font-semibold text-ink">
                  {current ? label(current) : brandName}
                </span>
              </nav>
            ) : (
              <div className="hidden min-w-0 max-w-[240px] shrink md:block">
                <p className="truncate text-[15px] font-bold text-ink">
                  {orgName}
                </p>
                <p className="truncate text-xs text-ink-3">
                  {current ? label(current) : brandName}
                </p>
              </div>
            )}
            <GlobalSearch onSearch={onSearch} v2={v2} />
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              {modeBadge}
              {v2 && primaryAction}
              <button
                onClick={() => setAssistantOpen(true)}
                aria-label={`Abrir assistente ${brandName}`}
                className={cx(
                  "items-center gap-2 text-sm font-medium",
                  v2
                    ? "inline-flex size-11 justify-center rounded-md text-ink-2 hover:bg-line-2 hover:text-ink sm:size-auto sm:h-9 sm:border sm:border-line sm:px-3 sm:hover:bg-canvas"
                    : "hidden h-9 rounded-lg bg-brand-50 px-3 text-brand-700 hover:bg-brand-100 sm:inline-flex un:border un:border-line un:bg-surface un:text-ink un:hover:bg-canvas",
                )}
              >
                {!shortLabels && (
                  <Sparkles
                    className={cx(v2 ? "size-5 text-brand sm:size-4" : "size-4")}
                    aria-hidden
                  />
                )}
                <span className={cx(v2 && "max-sm:sr-only")}>Assistente</span>
              </button>
              <NotificationsMenu
                items={notifications}
                onRead={onReadNotifications}
              />
              <ProfileMenu userName={userName} roleLabel={roleLabel}>
                {profileMenu}
              </ProfileMenu>
            </div>
          </div>
          {!v2 && banner}
        </header>
        <main
          id="conteudo"
          tabIndex={-1}
          className={cx(
            "flex-1 px-4 py-6 outline-none sm:px-8",
            v2 ? "sm:py-7 lg:px-10" : "sm:py-8",
          )}
        >
          {children}
        </main>
      </div>
      {/* botão global do assistente (mobile); some onde a tela já tem campo de mensagem */}
      {/* na nova interface o assistente fica na barra superior; o botão flutuante cobria ações das listas */}
      {!v2 && (
        <button
          onClick={() => setAssistantOpen(true)}
          className="fixed bottom-5 right-5 z-30 grid size-12 place-items-center rounded-full bg-brand text-white shadow-lg hover:bg-brand-600 sm:hidden"
          aria-label={`Abrir assistente ${brandName}`}
        >
          <Sparkles className="size-5" />
          <MessageSquareText className="hidden size-5 un:block" aria-hidden />
        </button>
      )}
      {assistant?.(assistantOpen, () => setAssistantOpen(false))}
    </div>
  );
}

function GlobalSearch({
  onSearch,
  v2,
}: {
  onSearch: (q: string) => SearchResult[] | Promise<SearchResult[]>;
  v2?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!v2) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [v2]);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  // nova interface no celular: lupa de 44px que abre a busca na largura toda da barra
  const [expanded, setExpanded] = useState(false);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      if (q.trim().length < 2) return setResults([]);
      setResults(await onSearch(q.trim()));
    }, 180);
    return () => clearTimeout(t);
  }, [q, onSearch]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) =>
      !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  return (
    <div
      ref={box}
      className={cx(
        "relative min-w-[44px] flex-1 md:min-w-[200px] md:max-w-md",
        !v2 && "md:ml-4",
        v2 && !expanded && "max-md:flex-none",
        v2 &&
          expanded &&
          "max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-50 max-md:flex max-md:h-14 max-md:items-center max-md:gap-2 max-md:border-b max-md:border-line max-md:bg-surface max-md:px-3",
      )}
    >
      {v2 && !expanded && (
        <button
          type="button"
          className="grid size-11 place-items-center rounded-md text-ink-2 hover:bg-line-2 md:hidden"
          aria-label="Buscar cliente, pedido ou produto"
          onClick={() => {
            setExpanded(true);
            setTimeout(() => input.current?.focus(), 0);
          }}
        >
          <Search className="size-5" aria-hidden />
        </button>
      )}
      <div
        className={cx("relative w-full", v2 && !expanded && "max-md:hidden")}
      >
        <label htmlFor="busca-global" className="sr-only">
          Buscar cliente, pedido ou produto
        </label>
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3"
          aria-hidden
        />
        <input
          ref={input}
          id="busca-global"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              setExpanded(false);
            }
            if (e.key === "Enter" && results[0]) {
              router.push(results[0].href);
              setOpen(false);
            }
          }}
          placeholder={v2 ? "Buscar…" : "Buscar clientes, pedidos, SKUs…"}
          autoComplete="off"
          spellCheck={false}
          className={cx(
            "h-9 w-full border border-line bg-canvas pl-9 text-sm placeholder:text-ink-3 focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20",
            v2 ? "rounded-md pr-3 md:pr-12" : "rounded-lg pr-3",
          )}
        />
        {v2 && (
          <kbd
            className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-surface px-1.5 py-px text-[11px] font-medium text-ink-3 md:block"
            aria-hidden
          >
            ⌘&nbsp;K
          </kbd>
        )}
      </div>
      {v2 && expanded && (
        <button
          type="button"
          className="h-11 shrink-0 rounded-md px-2 text-sm font-semibold text-brand md:hidden"
          onClick={() => {
            setExpanded(false);
            setOpen(false);
            setQ("");
          }}
        >
          Fechar
        </button>
      )}
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-11 z-40 max-h-96 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-xl scroll-thin v2-pop origin-top">
          {results.length === 0 ? (
            <p className="px-3 py-3 text-sm text-ink-3">
              Nenhum resultado para “{q}”.
            </p>
          ) : (
            results.map((r, i) => (
              <Link
                key={i}
                href={r.href}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-canvas"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink">
                    {r.label}
                  </span>
                  {r.sub && (
                    <span className="block truncate text-xs text-ink-3">
                      {r.sub}
                    </span>
                  )}
                </span>
                <Badge withIcon={false}>{r.group}</Badge>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function useClickAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) =>
      !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

function NotificationsMenu({
  items,
  onRead,
}: {
  items: ShellNotification[];
  onRead: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const unread = items.filter((n) => !n.read).length;
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-line-2"
        aria-label={`Notificações${unread ? ` (${unread} não lidas)` : ""}`}
        aria-expanded={open}
      >
        <Bell className="size-[18px]" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-bad px-1 text-[10px] font-semibold text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-[min(92vw,360px)] rounded-xl border border-line bg-surface shadow-xl v2-pop origin-top-right">
          <div className="flex items-center justify-between border-b border-line-2 px-4 py-3">
            <p className="text-sm font-semibold">Notificações</p>
            {unread > 0 && (
              <button
                className="text-xs font-medium text-brand hover:underline"
                onClick={onRead}
              >
                Marcar todas como lidas
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto p-1.5 scroll-thin">
            {items.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-ink-3">
                Tudo em dia por aqui.
              </p>
            )}
            {items.slice(0, 20).map((n) => {
              const content = (
                <>
                  <span
                    className={cx(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      n.read ? "bg-line" : "bg-brand",
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-ink">{n.title}</span>
                    {n.body && (
                      <span className="block text-xs text-ink-3">{n.body}</span>
                    )}
                    <span className="block text-[11px] text-ink-3">
                      {new Date(n.at).toLocaleString("pt-BR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  </span>
                </>
              );
              return n.href ? (
                <Link
                  key={n.id}
                  href={n.href}
                  onClick={() => setOpen(false)}
                  className="flex gap-2.5 rounded-lg px-3 py-2 hover:bg-canvas"
                >
                  {content}
                </Link>
              ) : (
                <div key={n.id} className="flex gap-2.5 rounded-lg px-3 py-2">
                  {content}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileMenu({
  userName,
  roleLabel,
  children,
}: {
  userName: string;
  roleLabel: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-line-2"
        aria-expanded={open}
        aria-label="Perfil"
      >
        <span className="grid size-8 place-items-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700 un:text-ink-2">
          {userName
            .split(" ")
            .map((s) => s[0])
            .slice(0, 2)
            .join("")}
        </span>
        <span className="hidden text-left xl:block">
          <span className="block text-[13px] font-medium leading-tight text-ink">
            {userName}
          </span>
          <span className="block text-[11px] leading-tight text-ink-3">
            {roleLabel}
          </span>
        </span>
        <ChevronDown
          className="hidden size-4 text-ink-3 xl:block"
          aria-hidden
        />
      </button>
      {open && (
        <div
          className="absolute right-0 top-11 z-40 w-72 rounded-xl border border-line bg-surface p-2 shadow-xl v2-pop origin-top-right"
          onClick={() => setOpen(false)}
        >
          <div className="border-b border-line-2 px-2 pb-2">
            <p className="text-sm font-medium">{userName}</p>
            <p className="text-xs text-ink-3">{roleLabel}</p>
          </div>
          <div className="pt-1">{children}</div>
        </div>
      )}
    </div>
  );
}
