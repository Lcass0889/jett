"use client";

/**
 * Página inicial do Jett (site de venda). Primeiro na demonstração (/mockup-publico); a mesma peça serve o site real depois.
 * Vídeos gerados no Higgsfield (MAGI-2) em 30/11/2026: public/home/ceu.mp4 (rastro de avião no céu, fundo da abertura)
 * e public/home/loja.mp4 (dona de loja embalando um pedido). São imagens ilustrativas, não clientes reais.
 * Na mesma data, fotos no Higgsfield (GPT Image 2): vendas, estoque e envios (.jpg); vendas e estoque também animadas
 * no MAGI-2 (vendas.mp4, estoque.mp4, com quadros de reserva em public/home/quadros). Também ilustrativas.
 * Movimento: entrada da abertura uma vez, conversa da IA em ciclo, pulsos no mapa e eventos da loja virtual entrando.
 * Nada aparece ao rolar a página; com "reduzir movimento" ligado tudo fica parado e visível.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import {
  ArrowLeftRight,
  ArrowRight,
  BellRing,
  Bot,
  Boxes,
  CalendarClock,
  ChevronRight,
  Check,
  ClipboardCheck,
  Clock3,
  FileSpreadsheet,
  FlaskConical,
  MessageCircle,
  Percent,
  PlugZap,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Store,
  Target,
  TrendingDown,
  Truck,
  UserPlus,
  UserRound,
  Workflow,
} from "lucide-react";
import { JettMark, JettWordmark } from "@/components/brand/JettLogo";
import { formatBRL } from "@/lib/money";
import { PLAN } from "@/lib/plans";

gsap.registerPlugin(useGSAP, ScrollToPlugin);

/** `demo` e `privacy` só existem na demonstração; sem `demo`, o segundo botão leva ao plano. */
export type HomeLinks = { signup: string; demo?: string; plans: string; login: string; terms: string; privacy?: string };

function SecondAction({ links }: { links: HomeLinks }) {
  return (
    <Link href={links.demo ?? links.plans} className={BTN_SOFT}>
      {links.demo ? "Ver o sistema por dentro" : "Ver o que vem no plano"}
    </Link>
  );
}

const price = formatBRL(PLAN.monthlyCents);
const WRAP = "mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8";

/* Botões: um par só no site inteiro. Sobem 1px no hover e afundam no clique. */
const BTN = "inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-[15px] font-bold transition-[transform,background-color,box-shadow] duration-150 ease-out hover:-translate-y-px active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2";
const BTN_MAIN = `${BTN} bg-[#1b78b5] text-white shadow-[0_6px_18px_-6px_rgba(27,120,181,0.6)] hover:bg-[#2186c7] hover:shadow-[0_10px_24px_-8px_rgba(27,120,181,0.65)] focus-visible:outline-sidebar`;
const BTN_SOFT = `${BTN} border border-line bg-surface text-ink hover:border-[#c9d6e3] hover:bg-white focus-visible:outline-brand`;

export function HomeContent({ links }: { links: HomeLinks }) {
  const root = useRef<HTMLDivElement>(null);
  useSmoothAnchors(root);
  useReveal(root);
  return (
    <div ref={root} className="home min-h-screen bg-canvas text-ink">
      <a href="#conteudo" className="sr-only z-50 rounded-lg bg-sidebar px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-3">
        Pular para o conteúdo
      </a>
      <Header links={links} />
      <main id="conteudo">
        <Hero links={links} />
        <Overview />
        <Modes />
        <InStore />
        <Sales />
        <Stock />
        <Integrations />
        <Agents />
        <Pricing links={links} />
        <Faq />
        <Close links={links} />
      </main>
      <Footer links={links} />
      <style>{HOME_CSS}</style>
    </div>
  );
}

/* ───────────────────────── movimento da página ───────────────────────── */

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Links do menu e da página (#vendas, #estoque…) deslizam até a seção em vez de pular, descontando o cabeçalho fixo.
 * O endereço não muda: na demonstração o # escolhe a tela inicial, e #atendimento lá é outra tela.
 * Rolar com o dedo ou a roda do mouse no meio do caminho interrompe o deslize.
 */
function useSmoothAnchors(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href^='#']");
      const id = a?.getAttribute("href")?.slice(1);
      if (!a || !id) return;
      const target = id === "topo" ? document.body : document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      const header = el.querySelector("header")?.getBoundingClientRect().height ?? 64;
      const y = id === "topo" ? 0 : Math.max(0, target.getBoundingClientRect().top + window.scrollY - header + 1);
      const dist = Math.abs(window.scrollY - y);
      if (reducedMotion()) {
        window.scrollTo(0, y);
      } else {
        gsap.killTweensOf(window);
        gsap.to(window, {
          scrollTo: { y, autoKill: true },
          duration: Math.min(1.4, 0.55 + dist / 4500),
          ease: "power3.inOut",
        });
      }
      // foco vai para a seção (teclado e leitor de tela), sem pular a tela
      if (id !== "topo") {
        if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
      }
    };
    el.addEventListener("click", onClick, true);
    return () => el.removeEventListener("click", onClick, true);
  }, [root]);
}

/**
 * Ao rolar, o conteúdo de cada seção entra subindo de leve, em sequência (título, texto, telas).
 * Só esconde o que ainda está abaixo da tela; sem JavaScript ou com "reduzir movimento" tudo fica visível.
 */
function useReveal(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || reducedMotion() || !("IntersectionObserver" in window) || !Element.prototype.animate) return;
    const items: HTMLElement[] = [];
    const pick = (node: Element) => {
      const h = node as HTMLElement;
      const cls = typeof h.className === "string" ? h.className : "";
      if (getComputedStyle(h).position === "absolute") return;
      // coluna de texto: título, parágrafo e listas entram um de cada vez
      if (h.querySelector(":scope > h2, :scope > h3")) return Array.from(h.children).forEach((c) => items.push(c as HTMLElement));
      // grades de colunas e listas de destaques: cada parte entra separada
      if ((h.tagName === "DIV" && /\bgrid\b/.test(cls) && h.children.length >= 2) || (h.tagName === "UL" && /\bgrid\b/.test(cls) && /\bgap-/.test(cls))) {
        return Array.from(h.children).forEach(pick);
      }
      items.push(h);
    };
    el.querySelectorAll("main > section:not(#topo)").forEach((sec) => {
      const wrap = sec.querySelector(":scope > div[class*='max-w-[1200px]']");
      if (!wrap) return;
      if (/\bgrid\b/.test(wrap.className)) Array.from(wrap.children).forEach(pick);
      else Array.from(wrap.children).forEach(pick);
    });
    const fold = window.innerHeight * 0.92;
    const hidden = items.filter((it) => it.getBoundingClientRect().top > fold);
    hidden.forEach((it) => it.classList.add("home-pre"));
    let queue: HTMLElement[] = [];
    let timer = 0;
    const flush = () => {
      timer = 0;
      queue
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left)
        .forEach((it, i) => {
          it.classList.remove("home-pre");
          const photo = it.classList.contains("relative") && it.querySelector(".home-photo");
          it.animate(
            photo
              ? [{ opacity: 0, transform: "translateY(32px) scale(.97)" }, { opacity: 1, transform: "none" }]
              : [{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }],
            { duration: photo ? 900 : 750, delay: Math.min(i, 6) * 90, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" },
          );
        });
      queue = [];
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          queue.push(e.target as HTMLElement);
        }
        if (queue.length && !timer) timer = window.setTimeout(flush, 30);
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    hidden.forEach((it) => io.observe(it));
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
      hidden.forEach((it) => it.classList.remove("home-pre"));
    };
  }, [root]);
}

/* ───────────────────────── cabeçalho ───────────────────────── */

const NAV: [string, string][] = [
  ["Atendimento", "#atendimento"],
  ["Vendas", "#vendas"],
  ["Estoque", "#estoque"],
  ["Loja virtual", "#integracoes"],
  ["Agentes", "#agentes"],
  ["Preço", "#preco"],
];

/** Seção que está na tela agora (a última cujo topo já passou de 40% da altura da janela). */
function useActiveSection() {
  const [active, setActive] = useState("");
  useEffect(() => {
    const ids = NAV.map(([, h]) => h.slice(1));
    let raf = 0;
    const read = () => {
      raf = 0;
      const line = window.innerHeight * 0.4;
      let cur = "";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) cur = id;
      }
      // abaixo do fim da seção de preço (perguntas, fechamento) nenhum item fica marcado
      const last = document.getElementById(ids[ids.length - 1]);
      if (cur === ids[ids.length - 1] && last && last.getBoundingClientRect().bottom < line) cur = "";
      setActive(cur);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return active;
}

const NAV_INFO: Record<string, { Icon: typeof Boxes; text: string }> = {
  "#atendimento": { Icon: MessageCircle, text: "IA no chat do site, com dados reais" },
  "#vendas": { Icon: ShoppingBag, text: "Pedidos de todos os canais num lugar" },
  "#estoque": { Icon: Boxes, text: "Avisos antes de faltar e empacados" },
  "#integracoes": { Icon: PlugZap, text: "Nuvemshop, Shopify, Tray e outras" },
  "#agentes": { Icon: Workflow, text: "Regras, testes e automações" },
  "#preco": { Icon: Tag, text: `${price} por mês, tudo incluído` },
};

function Header({ links }: { links: HomeLinks }) {
  const active = useActiveSection();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // menu do celular: fecha com Esc, ao tocar fora, ao rolar a página ou se a tela crescer
  useEffect(() => {
    if (!open) return;
    const y0 = window.scrollY;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onScroll = () => Math.abs(window.scrollY - y0) > 24 && setOpen(false);
    const mq = window.matchMedia("(min-width: 768px)");
    const onMq = () => mq.matches && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    mq.addEventListener("change", onMq);
    panel.current?.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      mq.removeEventListener("change", onMq);
    };
  }, [open]);

  return (
    <header className="fixed inset-x-0 top-0 z-40">
      <div className={`relative z-10 border-b transition-[background-color,border-color] duration-200 ${open ? "border-transparent bg-white" : "border-white/50 bg-white/80 backdrop-blur-md"}`}>
        <div className={`${WRAP} flex h-16 items-center justify-between gap-3`}>
          <Link href="#topo" aria-label="Jett, início" className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-brand">
            <JettWordmark className="h-8 w-auto text-[#1b78b5] lg:h-9" />
          </Link>
          <nav aria-label="Seções" className="hidden items-center md:flex lg:gap-0.5">
            {NAV.map(([label, href]) => {
              const on = active === href.slice(1);
              return (
                <a
                  key={href}
                  href={href}
                  aria-current={on ? "true" : undefined}
                  className={`relative rounded-lg px-2 py-2 text-[13px] font-semibold transition-colors duration-200 lg:px-3 lg:text-sm ${on ? "text-[#1b78b5]" : "text-ink-2 hover:text-ink"}`}
                >
                  {label}
                  <span className={`absolute inset-x-2 bottom-0.5 h-0.5 origin-left rounded-full bg-[#1b78b5] transition-transform duration-300 ease-out lg:inset-x-3 ${on ? "scale-x-100" : "scale-x-0"}`} aria-hidden />
                </a>
              );
            })}
          </nav>
          <div className="flex items-center gap-2">
            <Link href={links.login} className="home-link hidden rounded-lg px-3 py-2 text-sm font-semibold text-ink-2 hover:text-ink lg:inline-flex">
              Entrar
            </Link>
            <Link href={links.signup} className={`${BTN_MAIN} h-10 rounded-lg px-4 text-sm max-[359px]:hidden`}>
              Assinar o Jett
            </Link>
            <button
              ref={button}
              type="button"
              aria-label={open ? "Fechar menu" : "Abrir menu"}
              aria-expanded={open}
              aria-controls="home-menu"
              onClick={() => setOpen((o) => !o)}
              className="home-burger grid size-10 place-items-center rounded-lg border border-line bg-white text-ink transition-[transform,background-color] duration-150 active:scale-[0.95] md:hidden"
              data-open={open || undefined}
            >
              <span className="relative block h-3.5 w-[18px]" aria-hidden>
                <i />
                <i />
                <i />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* menu do celular: desce do cabeçalho; os itens entram em sequência */}
      <div className="home-menu-veil md:hidden" data-open={open || undefined} onClick={() => setOpen(false)} aria-hidden />
      <div ref={panel} id="home-menu" className="home-menu md:hidden" data-open={open || undefined} inert={!open}>
        <nav aria-label="Seções" className="mx-auto max-w-[1200px] px-3 pb-4 pt-1 sm:px-5">
          <ul className="grid gap-0.5">
            {NAV.map(([label, href], i) => {
              const on = active === href.slice(1);
              const { Icon, text } = NAV_INFO[href];
              return (
                <li key={href} className="home-menu-item" style={{ ["--i" as string]: i }}>
                  <a
                    href={href}
                    onClick={() => setOpen(false)}
                    aria-current={on ? "true" : undefined}
                    className={`flex items-center gap-3.5 rounded-xl px-3 py-2.5 transition-[background-color,transform] duration-150 active:scale-[0.98] ${on ? "bg-[#1b78b5]/[0.08]" : "active:bg-canvas"}`}
                  >
                    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${on ? "bg-[#1b78b5] text-white" : "bg-brand-50 text-[#1b78b5]"}`} aria-hidden>
                      <Icon className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[15px] font-bold ${on ? "text-[#1b78b5]" : "text-ink"}`}>{label}</span>
                      <span className="block truncate text-[13px] text-ink-3">{text}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
                  </a>
                </li>
              );
            })}
          </ul>
          <div className="home-menu-item mt-2 grid grid-cols-2 gap-2 border-t border-line-2 px-1 pt-3" style={{ ["--i" as string]: NAV.length }}>
            <Link href={links.login} onClick={() => setOpen(false)} className={`${BTN_SOFT} h-11 text-sm`}>
              Entrar
            </Link>
            <Link href={links.signup} onClick={() => setOpen(false)} className={`${BTN_MAIN} h-11 px-3 text-sm`}>
              Assinar o Jett
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}

/* ───────────────────────── vídeo de fundo ───────────────────────── */

type Frames = { dir: string; count: number; fps: number };

/**
 * Vídeo decorativo que começa sozinho ao abrir ou recarregar a página, sem som, em loop e sem controles.
 *
 * - O <video> vai pronto no HTML do servidor (o React não grava `muted` no HTML, e sem ele o navegador
 *   não faz o autoplay ao carregar): o vídeo começa assim que a página abre, antes do JavaScript.
 * - O vídeo só aparece quando os quadros estão andando de verdade e some se for pausado; até lá fica a
 *   foto do primeiro quadro. Nunca aparece o vídeo escurecido com o botão de play do navegador.
 * - Quando o navegador bloqueia todo vídeo automático (Safari no Modo de Pouca Energia bloqueia até o
 *   vídeo mudo e o MP4 como imagem), entra a reserva: os quadros do mesmo vídeo em JPEG (public/home/quadros),
 *   desenhados numa <canvas> com transição suave entre um e outro. Isso o navegador não bloqueia.
 *   Os quadros só são baixados nesse caso. O vídeo de verdade assume se for liberado (ex.: depois de um clique).
 */
function AutoVideo({ src, poster, frames, className }: { src: string; poster: string; frames: Frames; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    const v = el?.querySelector("video");
    if (!el || !v) return;
    v.muted = true;
    v.defaultMuted = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let last = -1;
    let stopFlip: (() => void) | null = null;

    const setLive = (on: boolean) => {
      v.classList.toggle("is-playing", on);
      el.classList.toggle("is-live", on);
      if (on && stopFlip) stopFlip(); // o vídeo de verdade assumiu: a reserva sai
    };

    /** Reserva: quadros JPEG numa canvas, a ~30 quadros de tela por segundo, misturando cada quadro com o próximo. */
    const startFlip = () => {
      if (stopFlip || reduce || el.classList.contains("is-live")) return;
      const canvas = document.createElement("canvas");
      canvas.className = "home-video-anim";
      canvas.setAttribute("aria-hidden", "true");
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const imgs: HTMLImageElement[] = [];
      let alive = true;
      let raf = 0;
      let t0 = 0;
      let lastDraw = 0;
      let onScreen = true;
      const draw = (now: number) => {
        raf = 0;
        if (!alive || !onScreen) return;
        raf = requestAnimationFrame(draw);
        if (now - lastDraw < 33) return; // ~30 por segundo basta e poupa bateria
        lastDraw = now;
        if (!t0) t0 = now;
        const n = imgs.length;
        const pos = ((now - t0) / 1000) * frames.fps;
        const i = Math.floor(pos) % n;
        ctx.globalAlpha = 1;
        ctx.drawImage(imgs[i], 0, 0, canvas.width, canvas.height);
        if (n > 1) {
          ctx.globalAlpha = pos - Math.floor(pos);
          ctx.drawImage(imgs[(i + 1) % n], 0, 0, canvas.width, canvas.height);
        }
      };
      const run = () => {
        if (alive && onScreen && !raf && imgs.length) raf = requestAnimationFrame(draw);
      };
      const io = new IntersectionObserver(([e]) => {
        onScreen = e.isIntersecting;
        run();
      });
      io.observe(el);
      // carrega todos (em ordem, 3 por vez) e só então anima, para o loop não pular
      const urls = Array.from({ length: frames.count }, (_, i) => `${frames.dir}/${String(i).padStart(3, "0")}.jpg`);
      const loaded: (HTMLImageElement | null)[] = new Array(urls.length).fill(null);
      let next = 0;
      let done = 0;
      const finish = () => {
        if (!alive) return;
        imgs.push(...loaded.filter((x): x is HTMLImageElement => !!x));
        if (!imgs.length) return;
        canvas.width = imgs[0].naturalWidth;
        canvas.height = imgs[0].naturalHeight;
        ctx.drawImage(imgs[0], 0, 0, canvas.width, canvas.height); // primeiro quadro já na tela
        el.insertBefore(canvas, v);
        window.setTimeout(() => alive && el.classList.add("has-anim"), 30);
        run();
      };
      const loadNext = () => {
        if (!alive || next >= urls.length) return;
        const k = next++;
        const im = new Image();
        im.decoding = "async";
        im.onload = () => {
          loaded[k] = im;
          if (++done === urls.length) finish();
          else loadNext();
        };
        im.onerror = () => {
          if (++done === urls.length) finish();
          else loadNext();
        };
        im.src = urls[k];
      };
      loadNext();
      loadNext();
      loadNext();
      stopFlip = () => {
        alive = false;
        if (raf) cancelAnimationFrame(raf);
        io.disconnect();
        canvas.remove();
        el.classList.remove("has-anim");
        stopFlip = null;
      };
    };

    // só conta como "tocando" quando o tempo do vídeo avança (o Safari pode marcar play e bloquear logo depois)
    const onTime = () => {
      if (!v.paused && v.currentTime !== last && v.currentTime > 0) setLive(true);
      last = v.currentTime;
    };
    // se o vídeo não estiver andando, usa a reserva. Não dá para confiar em `paused` nem em erro: no Modo de
    // Pouca Energia o Safari deixa o vídeo "tocando" sem avançar e sem erro
    let pending = 0;
    const flipSoon = (ms: number) => {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        if (!el.classList.contains("is-live")) startFlip();
      }, ms);
    };
    const onStop = () => {
      setLive(false);
      flipSoon(1500);
    };
    const play = () => {
      if (v.paused) void v.play().catch(startFlip);
    };
    flipSoon(2500);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("pause", onStop);
    v.addEventListener("emptied", onStop);
    v.addEventListener("error", startFlip);
    v.addEventListener("canplay", play);
    play();
    const onVisible = () => document.visibilityState === "visible" && play();
    document.addEventListener("visibilitychange", onVisible);
    const gestures = ["pointerdown", "keydown", "touchend"] as const;
    gestures.forEach((g) => window.addEventListener(g, play, { passive: true }));
    return () => {
      window.clearTimeout(pending);
      stopFlip?.();
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("pause", onStop);
      v.removeEventListener("emptied", onStop);
      v.removeEventListener("error", startFlip);
      v.removeEventListener("canplay", play);
      document.removeEventListener("visibilitychange", onVisible);
      gestures.forEach((g) => window.removeEventListener(g, play));
    };
  }, [frames.count, frames.dir, frames.fps]);
  const attr = (x: string) => x.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const html =
    `<div class="home-video-still" style="background-image:url(&quot;${attr(poster)}&quot;)"></div>` +
    `<video class="home-video" src="${attr(src)}" autoplay muted loop playsinline webkit-playsinline preload="auto" disablepictureinpicture disableremoteplayback tabindex="-1" aria-hidden="true"></video>`;
  return (
    <div
      ref={box}
      aria-hidden
      className={`home-video-box ${className ?? ""}`}
      // o HTML fica igual no servidor e no navegador; o React não mexe no vídeo depois
      dangerouslySetInnerHTML={{ __html: html }}
      suppressHydrationWarning
    />
  );
}

/* ───────────────────────── abertura ───────────────────────── */

function Hero({ links }: { links: HomeLinks }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // entrada única ao carregar
        gsap.from("[data-enter]", { y: 18, opacity: 0, duration: 0.7, ease: "power3.out", stagger: 0.08, delay: 0.1 });
        gsap.from("[data-enter-frame]", { y: 28, opacity: 0, scale: 0.985, duration: 0.9, ease: "power3.out", delay: 0.35 });

        // conversa em ciclo: cliente pergunta, IA digita, responde com os dados da loja
        const q = gsap.utils.selector(root);
        const t = gsap.timeline({ repeat: -1, repeatDelay: 0.4, delay: 1.1 });
        t.set(q("[data-step]"), { opacity: 0, y: 10 })
          .set(q("[data-typing]"), { opacity: 0 })
          .to(q("[data-step='ask']"), { opacity: 1, y: 0, duration: 0.45, ease: "power2.out" })
          .to(q("[data-typing]"), { opacity: 1, duration: 0.25 }, "+=0.5")
          .to(q("[data-typing]"), { opacity: 0, duration: 0.2 }, "+=1.3")
          .to(q("[data-step='answer']"), { opacity: 1, y: 0, duration: 0.5, ease: "power2.out" })
          .to(q("[data-step='source']"), { opacity: 1, y: 0, duration: 0.35, stagger: 0.18, ease: "power2.out" }, "+=0.25")
          .to(q("[data-step='done']"), { opacity: 1, y: 0, duration: 0.35 }, "+=0.3")
          .to(q("[data-step]"), { opacity: 0, duration: 0.4 }, "+=3.4");
        return () => t.kill();
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} id="topo" aria-labelledby="hero-title" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-[linear-gradient(180deg,#9fd3f3_0%,#cfeafa_55%,#f5f8fb_100%)] pt-16">
      {/* Céu com rastro de avião (Higgsfield · MAGI-2). O pôster é o primeiro quadro, para nunca ficar um fundo vazio. */}
      <AutoVideo className="absolute inset-0 -z-20 h-full w-full" src="/home/ceu.mp4" poster="/home/ceu.jpg" frames={{ dir: "/home/quadros/ceu", count: 48, fps: 6 }} />
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(255,255,255,0.88)_0%,rgba(255,255,255,0.6)_38%,rgba(255,255,255,0.08)_70%)] max-lg:bg-[linear-gradient(180deg,rgba(255,255,255,0.85)_0%,rgba(255,255,255,0.55)_55%,rgba(245,248,251,0.95)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-b from-transparent to-canvas" />

      <div className={`${WRAP} grid flex-1 items-center gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-14 lg:py-0`}>
        <div className="max-w-xl">
          <p data-enter className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3 py-1 text-[13px] font-semibold text-[#1b78b5] backdrop-blur">
            <span className="size-1.5 rounded-full bg-[#1b78b5]" aria-hidden /> Para lojas online e lojas de rua
          </p>
          <h1 id="hero-title" data-enter className="mt-5 text-[40px] font-bold leading-[1.05] tracking-[-0.025em] text-sidebar sm:text-[54px] lg:text-[60px]">
            Atendimento com IA, vendas e estoque da sua loja.
          </h1>
          <p data-enter className="mt-5 max-w-lg text-[17px] leading-relaxed text-ink-2">
            O Jett responde seus clientes com o preço, o estoque e o prazo reais, organiza os pedidos e avisa o que vai faltar. Você escolhe o que a IA faz sozinha.
          </p>
          <div data-enter className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href={links.signup} className={BTN_MAIN}>
              Assinar o Jett <ArrowRight className="size-4" aria-hidden />
            </Link>
            <SecondAction links={links} />
          </div>
          <p data-enter className="mt-5 text-sm text-ink-2">
            <strong className="font-bold text-ink">{price} por mês</strong>, tudo incluído e equipe sem limite. Pix, sem multa para cancelar.
          </p>
        </div>

        <div data-enter-frame className="relative">
          <ChatFrame />
        </div>
      </div>

    </section>
  );
}

/** Tela de atendimento do Jett, em HTML: a conversa toca em ciclo na abertura. */
function ChatFrame() {
  const contacts = [
    { name: "Marina Alves", note: "Camisa de linho azul…", time: "agora", active: true },
    { name: "Rafael Costa", note: "Pedido #1048 saiu?", time: "3 min" },
    { name: "Bruna Lima", note: "Troca do tamanho P", time: "12 min" },
    { name: "Diego Ramos", note: "Obrigado!", time: "40 min" },
  ];
  return (
    <div className="home-frame overflow-hidden rounded-2xl border border-white/70 bg-white shadow-[0_30px_80px_-28px_rgba(14,42,71,0.45),0_2px_8px_rgba(14,42,71,0.06)]">
      {/* barra da janela */}
      <div className="flex h-10 items-center gap-3 border-b border-line-2 bg-[#f8fafc] px-4">
        <span className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="text-xs font-semibold text-ink-3">Jett · Atendimento</span>
      </div>
      <div className="grid min-h-[300px] grid-cols-1 sm:min-h-[380px] sm:grid-cols-[200px_minmax(0,1fr)]">
        {/* lista de conversas */}
        <ul className="hidden border-r border-line-2 bg-[#fbfcfe] py-2 sm:block" aria-label="Conversas">
          {contacts.map((c) => (
            <li key={c.name} className={`mx-2 flex items-start gap-2.5 rounded-lg px-2.5 py-2.5 ${c.active ? "bg-brand-50" : ""}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${c.active ? "bg-[#1b78b5] text-white" : "bg-line-2 text-ink-2"}`} aria-hidden>
                {c.name.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13px] font-bold text-ink">{c.name}</span>
                  <span className="shrink-0 text-[11px] text-ink-3">{c.time}</span>
                </span>
                <span className="block truncate text-xs text-ink-3">{c.note}</span>
              </span>
            </li>
          ))}
        </ul>

        {/* conversa */}
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line-2 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink">Marina Alves</p>
              <p className="text-xs text-ink-3">Chat do site · cliente desde março</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-[#1b78b5]">
              <Bot className="size-3.5" aria-hidden /> IA responde sozinha
            </span>
          </div>

          <div className="flex flex-1 flex-col gap-3 bg-[linear-gradient(180deg,#fbfdff,#f5f8fb)] px-4 py-4" aria-live="off">
            <div data-step="ask" className="max-w-[85%] self-start rounded-2xl rounded-bl-md border border-line-2 bg-white px-3.5 py-2.5 text-[13.5px] leading-snug text-ink shadow-sm">
              Oi! A camisa de linho azul tem no tamanho M? Chega em Campinas até sexta?
            </div>

            <div data-typing className="inline-flex items-center gap-1.5 self-end rounded-full bg-white px-3 py-2 text-[11px] font-semibold text-ink-3 shadow-sm">
              <span className="home-dots" aria-hidden>
                <i />
                <i />
                <i />
              </span>
              IA Jett consultando a loja
            </div>

            <div data-step="answer" className="max-w-[88%] self-end rounded-2xl rounded-br-md bg-[#1b78b5] px-3.5 py-2.5 text-[13.5px] leading-snug text-white shadow-sm">
              Tem sim, Marina: 3 unidades no M. Para Campinas o prazo é de 2 dias úteis, então chega na quinta se o pedido sair hoje. Quer o link para finalizar?
            </div>
            <div className="flex flex-wrap justify-end gap-1.5">
              <span data-step="source" className="rounded-md border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink-2">
                Estoque · linho azul M: 3
              </span>
              <span data-step="source" className="rounded-md border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink-2">
                Frete · Campinas: 2 dias úteis
              </span>
            </div>
            <p data-step="done" className="mt-auto inline-flex items-center gap-1.5 self-end text-[11px] font-semibold text-ok">
              <Check className="size-3.5" aria-hidden /> Respondido pela IA com 2 dados da loja
            </p>
          </div>

          <div className="flex items-center gap-2 border-t border-line-2 px-4 py-3">
            <span className="flex-1 truncate rounded-lg border border-line bg-white px-3 py-2 text-xs text-ink-3">Escreva para a cliente ou deixe a IA responder…</span>
            <span className="grid size-8 place-items-center rounded-lg bg-[#1b78b5] text-white" aria-hidden>
              <Send className="size-4" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── modos da IA ───────────────────────── */

const MODES = [
  {
    id: "sozinha",
    label: "Responde sozinha",
    text: "Para perguntas de preço, estoque, prazo e pedido. A resposta sai na hora, sempre com os dados da loja.",
  },
  {
    id: "rascunho",
    label: "Escreve, você aprova",
    text: "A IA deixa a resposta pronta e alguém da equipe confere antes de enviar. Bom para trocas e descontos.",
  },
  {
    id: "pessoa",
    label: "Só a equipe responde",
    text: "A conversa vai direto para uma pessoa, com o histórico do cliente ao lado. A IA só organiza a fila.",
  },
] as const;
type ModeId = (typeof MODES)[number]["id"];

function Modes() {
  const [mode, setMode] = useState<ModeId>("rascunho");
  const current = MODES.find((m) => m.id === mode)!;
  return (
    <section id="atendimento" aria-labelledby="modos-title" className="home-screen scroll-mt-16 bg-canvas">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16`}>
        <div>
          <p className="home-kicker">Atendimento com IA</p>
          <h2 id="modos-title" className="home-h2 mt-3">
            A IA atende do jeito que você deixar.
          </h2>
          <p className="home-lead">Cada assunto tem uma regra. Troca de tamanho pode passar pela equipe, enquanto pergunta de prazo sai na hora. Quando a IA não sabe, ela chama uma pessoa em vez de inventar.</p>

          <div role="radiogroup" aria-label="Como a IA responde" className="mt-8 grid gap-2.5">
            {MODES.map((m) => {
              const on = m.id === mode;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setMode(m.id)}
                  className={`group flex items-start gap-3.5 rounded-xl border px-4 py-3.5 text-left transition-[border-color,background-color,transform,box-shadow] duration-150 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-brand ${
                    on ? "border-[#1b78b5] bg-white shadow-[0_8px_24px_-14px_rgba(14,42,71,0.35)]" : "border-line bg-white/60 hover:border-[#c9d6e3] hover:bg-white"
                  }`}
                >
                  <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-[#1b78b5]" : "border-line"}`} aria-hidden>
                    <span className={`size-2.5 rounded-full bg-[#1b78b5] transition-transform duration-150 ${on ? "scale-100" : "scale-0"}`} />
                  </span>
                  <span>
                    <span className="block text-[15px] font-bold text-ink">{m.label}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-ink-2">{m.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <ModePreview mode={mode} label={current.label} />
      </div>
    </section>
  );
}

function ModePreview({ mode, label }: { mode: ModeId; label: string }) {
  return (
    <div className="home-frame rounded-2xl border border-line bg-white p-5 shadow-[0_24px_60px_-30px_rgba(14,42,71,0.35)] sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-ink">Troca de tamanho · Pedido #1052</p>
        <span className="rounded-full bg-canvas px-2.5 py-1 text-[11px] font-bold text-ink-2">{label}</span>
      </div>
      <div className="mt-4 rounded-2xl rounded-bl-md border border-line-2 bg-canvas px-4 py-3 text-sm leading-relaxed text-ink">
        Comprei o vestido midi no P e ficou apertado. Consigo trocar pelo M?
      </div>

      <div key={mode} className="home-swap mt-4">
        {mode === "sozinha" && (
          <div className="rounded-2xl rounded-br-md bg-[#1b78b5] px-4 py-3 text-sm leading-relaxed text-white">
            Consegue sim! O vestido midi tem 2 unidades no M. Enviei o código de troca para o seu e-mail; é só postar em até 7 dias.
            <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-white/85">
              <Check className="size-3.5" aria-hidden /> Enviado pela IA agora
            </p>
          </div>
        )}
        {mode === "rascunho" && (
          <div className="rounded-2xl border border-dashed border-[#1b78b5] bg-brand-50 px-4 py-3 text-sm leading-relaxed text-ink">
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-[#1b78b5]">Rascunho da IA</p>
            Consegue sim! O vestido midi tem 2 unidades no M. Vou te mandar o código de troca por e-mail; é só postar em até 7 dias.
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1b78b5] px-3 text-xs font-bold text-white">
                <Check className="size-3.5" aria-hidden /> Aprovar e enviar
              </span>
              <span className="inline-flex h-9 items-center rounded-lg border border-line bg-white px-3 text-xs font-bold text-ink">Editar</span>
            </div>
          </div>
        )}
        {mode === "pessoa" && (
          <div className="flex items-start gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-relaxed text-ink-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-canvas text-ink-2" aria-hidden>
              <UserRound className="size-4" />
            </span>
            <span>
              <span className="block font-bold text-ink">Na fila da equipe</span>A cliente já comprou 4 vezes. O histórico e o pedido #1052 estão abertos ao lado para quem for responder.
              <span className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-3">
                <Clock3 className="size-3.5" aria-hidden /> Aguardando há 2 min
              </span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── o que o Jett faz ───────────────────────── */

const PILLARS = [
  { n: "01", title: "Atendimento com IA", text: "Responde o chat do site com preço, estoque e prazo reais. Chama a equipe quando precisa.", href: "#atendimento", Icon: MessageCircle },
  { n: "02", title: "Vendas e pedidos", text: "Balcão, loja virtual, WhatsApp e telefone na mesma lista, do pedido à entrega.", href: "#vendas", Icon: ShoppingBag },
  { n: "03", title: "Estoque inteligente", text: "Avisa o que vai faltar pelo ritmo de venda e mostra o que está empacado.", href: "#estoque", Icon: Boxes },
  { n: "04", title: "Loja virtual conectada", text: "Estoque, pedidos, envios e devoluções em dia com a plataforma, nos dois sentidos.", href: "#integracoes", Icon: PlugZap },
  { n: "05", title: "Agentes e automações", text: "Regras por assunto, teste antes de ligar e avisos que chegam sozinhos.", href: "#agentes", Icon: Workflow },
];

function Overview() {
  return (
    <section aria-labelledby="visao-title" className="bg-white py-16 sm:py-20">
      <div className={WRAP}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="visao-title" className="max-w-xl text-[26px] font-bold leading-tight tracking-[-0.018em] text-sidebar sm:text-[30px]">
            Um sistema só para atender, vender e repor.
          </h2>
          <p className="max-w-sm text-[15px] leading-relaxed text-ink-2">Tudo conversa entre si: a venda baixa o estoque, o estoque abastece a resposta da IA, a conversa vira histórico do cliente.</p>
        </div>
        <ol className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:mt-10 lg:grid-cols-5">
          {PILLARS.map(({ n, title, text, href, Icon }) => (
            <li key={n} className="bg-white last:col-span-2 lg:last:col-span-1">
              <a href={href} className="home-pillar group flex h-full flex-col gap-3 p-4 transition-transform duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand active:scale-[0.98] sm:p-6">
                <span className="flex shrink-0 items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-[#1b78b5] transition-colors duration-200 group-hover:bg-[#1b78b5] group-hover:text-white" aria-hidden>
                    <Icon className="size-5" />
                  </span>
                  <span className="font-figures text-xs font-bold text-ink-3">{n}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1 sm:gap-3">
                  <span className="text-[15px] font-bold leading-snug text-ink sm:mt-2 sm:text-[16px]">{title}</span>
                  <span className="text-sm leading-relaxed text-ink-2 max-sm:hidden">{text}</span>
                  <span className="mt-auto inline-flex items-center gap-1 pt-2 text-[13px] font-bold text-[#1b78b5] max-sm:hidden">
                    Ver como funciona <ArrowRight className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ───────────────────────── na loja (vídeo) ───────────────────────── */

function InStore() {
  const facts = [
    ["Lê a conversa inteira", "A IA entende o que o cliente quer, mesmo escrito do jeito dele, e consulta a loja antes de responder."],
    ["Preço, estoque, prazo e pedido", "Tudo tirado do cadastro da loja. O cliente pergunta pelo número do pedido e recebe onde ele está."],
    ["Uma pessoa quando precisa", "Reclamação, desconto fora da regra ou dúvida que a loja nunca respondeu vão para a equipe, com o histórico junto."],
  ];
  return (
    <section aria-labelledby="loja-title" className="home-screen bg-white">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16`}>
        <div className="relative">
          <div className="home-photo overflow-hidden rounded-3xl bg-[#e8eef4]">
            {/* Dona de loja embalando um pedido (Higgsfield · MAGI-2). Ilustrativo. */}
            <AutoVideo className="relative aspect-[4/3] h-full w-full" src="/home/loja.mp4" poster="/home/loja.jpg" frames={{ dir: "/home/quadros/loja", count: 48, fps: 6 }} />
          </div>
          <Toast className="absolute -bottom-5 left-4 sm:left-6" icon={<Bot className="size-4" aria-hidden />} title="IA Jett respondeu Rafael" text="Pedido #1048 saiu para entrega hoje, 9h40" />
        </div>
        <div>
          <h2 id="loja-title" className="home-h2">
            Você embala o pedido. O Jett atende o próximo cliente.
          </h2>
          <p className="home-lead">O chat fica no site da loja e conversa a qualquer hora, inclusive com a loja fechada. Quem chega pelo chat vira cliente cadastrado, com a conversa guardada na ficha.</p>
          <ul className="mt-8 grid gap-5">
            {facts.map(([t, d]) => (
              <li key={t} className="flex gap-3.5">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 text-[#1b78b5]" aria-hidden>
                  <Check className="size-4" />
                </span>
                <span>
                  <span className="block font-bold text-ink">{t}</span>
                  <span className="mt-0.5 block text-[15px] leading-relaxed text-ink-2">{d}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-8 border-t border-line pt-5 text-sm leading-relaxed text-ink-3">
            A conversa é feita pelo Claude, a IA da Anthropic. Ele só usa os dados da sua loja e não promete nada fora das regras que você definiu.
          </p>
        </div>
      </div>
    </section>
  );
}

/** Aviso flutuante sobre fotos e vídeos, no estilo das notificações do sistema. */
function Toast({ icon, title, text, className, tone = "brand" }: { icon: React.ReactNode; title: string; text: string; className?: string; tone?: "brand" | "ok" | "warn" }) {
  const dot = { brand: "bg-[#1b78b5] text-white", ok: "bg-[#e8f6ee] text-ok", warn: "bg-warn-50 text-warn" }[tone];
  return (
    <div className={`home-toast flex max-w-[calc(100%-2rem)] items-center gap-3 rounded-2xl border border-white/80 bg-white/95 py-3 pl-3 pr-4 shadow-[0_18px_40px_-18px_rgba(14,42,71,0.45)] backdrop-blur ${className ?? ""}`}>
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${dot}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-bold text-ink">{title}</span>
        <span className="block truncate text-xs text-ink-2">{text}</span>
      </span>
    </div>
  );
}

/** Janela do sistema (barra com os três pontos), usada nas telas das seções. */
function Window({ title, children, className, right }: { title: string; children: React.ReactNode; className?: string; right?: React.ReactNode }) {
  return (
    <div className={`home-frame overflow-hidden rounded-2xl border border-line bg-white shadow-[0_30px_70px_-34px_rgba(14,42,71,0.4),0_2px_8px_rgba(14,42,71,0.05)] ${className ?? ""}`}>
      <div className="flex h-10 items-center gap-3 border-b border-line-2 bg-[#f8fafc] px-4">
        <span className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="text-xs font-semibold text-ink-3">{title}</span>
        {right && <span className="ml-auto">{right}</span>}
      </div>
      {children}
    </div>
  );
}

/** Abas dentro das janelas de demonstração. */
function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="home-tabs flex gap-1 overflow-x-auto border-b border-line-2 px-3 sm:px-4">
      {items.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            className={`relative inline-flex h-11 shrink-0 items-center gap-1.5 px-3 text-[13px] font-bold transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${on ? "text-ink" : "text-ink-3 hover:text-ink"}`}
          >
            {t.label}
            {t.count != null && <span className={`rounded-full px-1.5 text-[11px] ${on ? "bg-[#1b78b5] text-white" : "bg-canvas text-ink-2"}`}>{t.count}</span>}
            <span className={`absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[#1b78b5] transition-transform duration-200 ${on ? "scale-x-100" : "scale-x-0"}`} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

/* ───────────────────────── vendas ───────────────────────── */

type OrderStep = { label: string; at?: string };
type Order = { id: string; who: string; channel: string; total: number; status: string; tone: "ok" | "brand" | "warn" | "muted"; items: string; pay: string; steps: OrderStep[]; stock: string };

const ORDERS: Order[] = [
  {
    id: "#1058",
    who: "Marina Alves",
    channel: "Loja virtual · Nuvemshop",
    total: 18990,
    status: "Enviado",
    tone: "brand",
    items: "Camisa de linho azul M",
    pay: "Pix",
    steps: [{ label: "Pedido feito na loja virtual", at: "9h12" }, { label: "Pago por Pix", at: "9h14" }, { label: "Separado e embalado", at: "10h30" }, { label: "Enviado pelos Correios", at: "15h02" }, { label: "Entregue" }],
    stock: "Camisa de linho azul M: 4 → 3, aqui e na Nuvemshop",
  },
  {
    id: "#1057",
    who: "Rafael Costa",
    channel: "Balcão",
    total: 7990,
    status: "Entregue",
    tone: "ok",
    items: "Cinto de couro marrom",
    pay: "Cartão de débito",
    steps: [{ label: "Venda no balcão", at: "11h40" }, { label: "Pago no cartão", at: "11h41" }, { label: "Entregue na hora", at: "11h41" }],
    stock: "Cinto de couro: 15 → 14, e a loja virtual atualizada",
  },
  {
    id: "#1056",
    who: "Bruna Lima",
    channel: "WhatsApp",
    total: 25980,
    status: "Em preparação",
    tone: "warn",
    items: "2× Vestido midi floral P",
    pay: "Pix",
    steps: [{ label: "Pedido registrado pela equipe", at: "13h05" }, { label: "Pago por Pix", at: "13h20" }, { label: "Separando" }, { label: "Enviar" }],
    stock: "Vestido midi floral P: 9 → 7",
  },
  {
    id: "#1055",
    who: "Diego Ramos",
    channel: "Loja virtual · Shopify",
    total: 12990,
    status: "Esperando Pix",
    tone: "muted",
    items: "Calça de alfaiataria 42",
    pay: "Pix (ainda não pago)",
    steps: [{ label: "Pedido feito na loja virtual", at: "16h48" }, { label: "Esperando o pagamento" }],
    stock: "Estoque só baixa quando o pagamento entra",
  },
];

const TONE_CHIP = {
  ok: "bg-[#e8f6ee] text-ok",
  brand: "bg-brand-50 text-[#1b78b5]",
  warn: "bg-warn-50 text-warn",
  muted: "bg-canvas text-ink-2",
};

const CHANNELS_SPLIT = [
  { label: "Loja virtual", pct: 58 },
  { label: "Balcão", pct: 27 },
  { label: "WhatsApp", pct: 11 },
  { label: "Telefone", pct: 4 },
];

type SalesTab = "pedidos" | "orcamentos" | "carrinhos";

function Sales() {
  const facts = [
    { Icon: Percent, t: "Desconto com regra", d: "Acima do limite que você definiu, o pedido espera a aprovação de um gestor." },
    { Icon: RotateCcw, t: "Troca e devolução", d: "A peça volta para o estoque. Se voltou avariada, fica separada e não volta à venda." },
    { Icon: UserRound, t: "Ficha do cliente", d: "Cada compra, conversa e troca fica no histórico, com o quanto ele já gastou." },
    { Icon: Target, t: "Funil de vendas", d: "Orçamentos e oportunidades num quadro, do primeiro contato ao fechado." },
  ];
  return (
    <section id="vendas" aria-labelledby="vendas-title" className="scroll-mt-16 bg-canvas py-16 sm:py-28">
      <div className={WRAP}>
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16">
          <div>
            <p className="home-kicker">Vendas e pedidos</p>
            <h2 id="vendas-title" className="home-h2 mt-3">
              Toda venda no mesmo lugar, do pedido à entrega.
            </h2>
            <p className="home-lead">
              Venda no balcão, na loja virtual, pelo WhatsApp ou por telefone: tudo entra na mesma lista, baixa o estoque uma vez só e vai para o histórico do cliente. Você vê quanto vendeu de verdade, já sem as devoluções.
            </p>
            <ul className="mt-7 grid gap-2.5 text-[15px] text-ink-2">
              {["Pedido da loja virtual chega sozinho, com pagamento e envio", "Venda de balcão registrada em poucos toques", "Orçamento vira pedido com um clique quando o cliente aceita"].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-[#1b78b5]" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative">
            <div className="home-photo overflow-hidden rounded-3xl bg-[#e8eef4]">
              {/* Cliente pagando no balcão (Higgsfield · GPT Image 2 animada no MAGI-2). Ilustrativo. */}
              <AutoVideo className="relative aspect-[4/3] h-full w-full" src="/home/vendas.mp4" poster="/home/vendas.jpg" frames={{ dir: "/home/quadros/vendas", count: 48, fps: 6 }} />
            </div>
            <Toast className="absolute -bottom-5 right-4 sm:right-6" tone="ok" icon={<Check className="size-4" aria-hidden />} title="Venda #1057 confirmada · R$ 79,90" text="Estoque baixou aqui e na loja virtual" />
          </div>
        </div>

        <SalesFrame />

        <ul className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {facts.map(({ Icon, t, d }) => (
            <li key={t} className="flex gap-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-white text-[#1b78b5]" aria-hidden>
                <Icon className="size-4" />
              </span>
              <span>
                <span className="block text-[15px] font-bold text-ink">{t}</span>
                <span className="mt-1 block text-sm leading-relaxed text-ink-2">{d}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function SalesFrame() {
  const [tab, setTab] = useState<SalesTab>("pedidos");
  const [sel, setSel] = useState(ORDERS[0].id);
  const order = ORDERS.find((o) => o.id === sel)!;
  return (
    <Window title="Jett · Vendas" className="mt-16 hover:!translate-y-0" right={<span className="text-[11px] font-semibold text-ink-3">Novembro</span>}>
      {/* números do mês */}
      <div className="grid grid-cols-2 border-b border-line-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.6fr)]">
        {[
          ["Faturamento líquido", "R$ 18.420", "já sem devoluções"],
          ["Vendas confirmadas", "142", "+18 que outubro"],
          ["Ticket médio", "R$ 129,70", "por venda"],
        ].map(([k, v, s], i) => (
          <div key={k} className={`border-line-2 px-4 py-4 sm:px-5 lg:border-r ${i === 0 ? "border-r" : ""} ${i === 2 ? "max-lg:col-span-2 max-lg:border-t" : ""}`}>
            <p className="text-xs font-semibold text-ink-3">{k}</p>
            <p className="mt-1 font-figures text-[22px] font-bold tracking-tight text-ink">{v}</p>
            <p className="text-[11px] text-ink-3">{s}</p>
          </div>
        ))}
        <div className="col-span-2 border-t border-line-2 px-4 py-4 sm:px-5 lg:col-span-1 lg:border-t-0">
          <p className="text-xs font-semibold text-ink-3">Por canal</p>
          <div className="mt-2.5 flex h-2.5 overflow-hidden rounded-full bg-line-2" aria-hidden>
            {CHANNELS_SPLIT.map((c, i) => (
              <span key={c.label} className="h-full" style={{ width: `${c.pct}%`, background: ["#1b78b5", "#5fb3e6", "#a8d6f2", "#d6e4ee"][i] }} />
            ))}
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-ink-2">
            {CHANNELS_SPLIT.map((c, i) => (
              <li key={c.label} className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: ["#1b78b5", "#5fb3e6", "#a8d6f2", "#d6e4ee"][i] }} aria-hidden />
                {c.label} {c.pct}%
              </li>
            ))}
          </ul>
        </div>
      </div>

      <Tabs
        label="Vendas"
        value={tab}
        onChange={setTab}
        items={[
          { id: "pedidos", label: "Pedidos", count: 4 },
          { id: "orcamentos", label: "Orçamentos", count: 3 },
          { id: "carrinhos", label: "Carrinhos abandonados", count: 2 },
        ]}
      />

      <div key={tab} className="home-swap">
        {tab === "pedidos" && (
          <div className="grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <ul className="divide-y divide-line-2 lg:border-r lg:border-line-2" aria-label="Pedidos de hoje">
              {ORDERS.map((o) => {
                const on = o.id === sel;
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => setSel(o.id)}
                      aria-pressed={on}
                      className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:grid-cols-[64px_minmax(0,1fr)_auto_auto] sm:px-5 ${on ? "bg-brand-50/70" : "hover:bg-[#f8fbfd]"}`}
                    >
                      <span className="font-figures text-[13px] font-bold text-ink-2 max-sm:hidden">{o.id}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-ink">
                          <span className="sm:hidden">{o.id} · </span>
                          {o.who}
                        </span>
                        <span className="block truncate text-xs text-ink-3">{o.channel}</span>
                      </span>
                      <span className="font-figures text-sm font-bold text-ink max-sm:row-start-1 max-sm:col-start-2 max-sm:text-right">{formatBRL(o.total)}</span>
                      <span className={`justify-self-end rounded-md px-2 py-0.5 text-[11px] font-bold max-sm:col-start-2 ${TONE_CHIP[o.tone]}`}>{o.status}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div key={order.id} className="home-swap border-t border-line-2 bg-[#fbfcfe] px-4 py-5 sm:px-5 lg:border-t-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">
                    Pedido {order.id} · {order.who}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-ink-3">
                    {order.items} · {order.pay}
                  </p>
                </div>
                <span className="font-figures text-sm font-bold text-ink">{formatBRL(order.total)}</span>
              </div>
              <ol className="mt-4 grid gap-0">
                {order.steps.map((s, i) => {
                  const done = !!s.at;
                  const last = i === order.steps.length - 1;
                  return (
                    <li key={s.label} className="relative flex gap-3 pb-3 last:pb-0">
                      {!last && <span className={`absolute left-[9px] top-5 h-[calc(100%-12px)] w-0.5 ${done && order.steps[i + 1]?.at ? "bg-[#1b78b5]" : "bg-line"}`} aria-hidden />}
                      <span className={`relative mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${done ? "border-[#1b78b5] bg-[#1b78b5] text-white" : "border-line bg-white"}`} aria-hidden>
                        {done && <Check className="size-3" strokeWidth={3} />}
                      </span>
                      <span className="flex flex-1 items-baseline justify-between gap-3 text-[13px]">
                        <span className={done ? "font-semibold text-ink" : "text-ink-3"}>{s.label}</span>
                        {s.at && <span className="font-figures text-[11px] text-ink-3">{s.at}</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-4 flex items-start gap-2 rounded-lg border border-line-2 bg-white px-3 py-2 text-xs leading-snug text-ink-2">
                <Boxes className="mt-px size-3.5 shrink-0 text-[#1b78b5]" aria-hidden />
                {order.stock}
              </p>
            </div>
          </div>
        )}

        {tab === "orcamentos" && (
          <ul className="divide-y divide-line-2" aria-label="Orçamentos">
            {[
              { who: "Escola Sol Nascente", what: "40 camisas polo bordadas", total: 318000, note: "Vence em 5 dias", chip: "Enviado", tone: "brand" as const },
              { who: "Café Aroma", what: "12 aventais de linho", total: 54000, note: "Virou o pedido #1049", chip: "Aceito", tone: "ok" as const },
              { who: "Loja Ponto Fino", what: "30 cintos com 15% de desconto", total: 203150, note: "Desconto acima de 10%: esperando o gestor", chip: "Para aprovar", tone: "warn" as const },
            ].map((q) => (
              <li key={q.who} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-5">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-ink">{q.who}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {q.what} · {q.note}
                  </span>
                </span>
                <span className="font-figures text-sm font-bold text-ink">{formatBRL(q.total)}</span>
                <span className={`justify-self-start rounded-md px-2 py-0.5 text-[11px] font-bold sm:justify-self-end ${TONE_CHIP[q.tone]}`}>{q.chip}</span>
              </li>
            ))}
          </ul>
        )}

        {tab === "carrinhos" && (
          <div className="grid gap-3 p-4 sm:p-5 lg:grid-cols-2">
            <div className="rounded-xl border border-line bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-bold text-ink">Juliana Prado deixou no carrinho</p>
                <span className="shrink-0 text-[11px] text-ink-3">há 2 h</span>
              </div>
              <p className="mt-1 text-xs text-ink-3">Vestido midi floral M · {formatBRL(21990)} · virou oportunidade no funil</p>
              <div className="mt-3 rounded-lg border border-dashed border-[#1b78b5] bg-brand-50 px-3 py-2.5 text-[13px] leading-snug text-ink">
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#1b78b5]">Lembrete escrito pela IA</p>
                Oi, Juliana! O vestido midi floral que você escolheu ainda está separado no M. Se quiser, é só voltar pelo link e finalizar.
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1b78b5] px-3 text-xs font-bold text-white">
                  <Send className="size-3.5" aria-hidden /> Aprovar e enviar
                </span>
                <span className="inline-flex h-8 items-center rounded-lg border border-line px-3 text-xs font-bold text-ink">Editar</span>
              </div>
            </div>
            <div className="rounded-xl border border-line bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-bold text-ink">Carlos Mendes deixou no carrinho</p>
                <span className="shrink-0 text-[11px] text-ink-3">ontem</span>
              </div>
              <p className="mt-1 text-xs text-ink-3">Jaqueta de couro G · {formatBRL(48990)} · virou oportunidade no funil</p>
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-canvas px-3 py-2.5 text-[13px] leading-snug text-ink-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />
                Sem e-mail de lembrete: o cliente não aceitou receber novidades. A equipe vê a oportunidade e decide se liga.
              </p>
            </div>
          </div>
        )}
      </div>
    </Window>
  );
}

/* ───────────────────────── estoque ───────────────────────── */

type StockTab = "faltar" | "empacados" | "conferir";

function Stock() {
  const facts = [
    { Icon: ArrowLeftRight, t: "Balcão e site juntos", d: "Vendeu num lugar, baixa no outro. Corrigiu na loja virtual, o Jett registra o ajuste." },
    { Icon: BellRing, t: "Um aviso, na hora certa", d: "Produto acabando avisa uma vez só. Nada de notificação repetida todo dia." },
    { Icon: CalendarClock, t: "Aprende com a sua loja", d: "Nos primeiros 14 dias ele observa o ritmo de venda antes de dar números firmes." },
    { Icon: FileSpreadsheet, t: "Inventário para o contador", d: "Contagem de fim de ano e planilha com quantidade e custo, prontas para enviar." },
  ];
  return (
    <section id="estoque" aria-labelledby="estoque-title" className="scroll-mt-16 bg-white py-16 sm:py-28">
      <div className={WRAP}>
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16">
          <div className="relative order-last lg:order-first">
            <div className="home-photo overflow-hidden rounded-3xl bg-[#e8eef4]">
              {/* Estoquista conferindo a prateleira (Higgsfield · GPT Image 2 animada no MAGI-2). Ilustrativo. */}
              <AutoVideo className="relative aspect-[4/3] h-full w-full" src="/home/estoque.mp4" poster="/home/estoque.jpg" frames={{ dir: "/home/quadros/estoque", count: 48, fps: 6 }} />
            </div>
            <Toast className="absolute -bottom-5 left-4 sm:left-6" tone="warn" icon={<BellRing className="size-4" aria-hidden />} title="Camisa de linho azul acaba em 4 dias" text="Sugestão: comprar 30 para cobrir 20 dias" />
          </div>
          <div>
            <p className="home-kicker">Estoque inteligente</p>
            <h2 id="estoque-title" className="home-h2 mt-3">
              Avisa antes de faltar e mostra o que está empacado.
            </h2>
            <p className="home-lead">O Jett olha o ritmo de venda de cada produto e o tempo que o fornecedor leva para entregar. Com isso ele diz o que vai acabar, quanto comprar e o que está parado ocupando dinheiro.</p>
            <ReorderMath />
          </div>
        </div>

        <StockFrame />

        <ul className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {facts.map(({ Icon, t, d }) => (
            <li key={t} className="flex gap-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-canvas text-[#1b78b5]" aria-hidden>
                <Icon className="size-4" />
              </span>
              <span>
                <span className="block text-[15px] font-bold text-ink">{t}</span>
                <span className="mt-1 block text-sm leading-relaxed text-ink-2">{d}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** A conta do ponto de compra, com números de um produto de exemplo. */
function ReorderMath() {
  const cell = "rounded-xl bg-white px-3 py-2 shadow-sm";
  const op = "text-lg font-bold text-ink-3";
  return (
    <div className="mt-8 rounded-2xl border border-line bg-canvas p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-ink-3">A conta, com a camisa de linho azul</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-3">
        <span className={cell}>
          <span className="block font-figures text-lg font-bold leading-none text-ink">
            1,5 <span className="text-xs font-semibold text-ink-3">por dia</span>
          </span>
          <span className="mt-1 block text-[11px] text-ink-3">vende em média</span>
        </span>
        <span className={op} aria-hidden>
          ×
        </span>
        <span className={cell}>
          <span className="block font-figures text-lg font-bold leading-none text-ink">
            10 <span className="text-xs font-semibold text-ink-3">dias</span>
          </span>
          <span className="mt-1 block text-[11px] text-ink-3">7 para chegar + 3 de folga</span>
        </span>
        <span className="inline-flex items-center gap-2.5">
          <span className={op} aria-hidden>
            =
          </span>
          <span className="rounded-xl bg-[#1b78b5] px-3 py-2 text-white">
            <span className="block font-figures text-lg font-bold leading-none">15 peças</span>
            <span className="mt-1 block text-[11px] text-white/70">hora de comprar</span>
          </span>
        </span>
      </div>
      <p className="mt-4 text-sm leading-relaxed text-ink-2">Hoje tem 6. O aviso já saiu, com a sugestão de comprar 30 para cobrir os próximos 20 dias. Você pode mudar a sugestão e dizer quando ela errou.</p>
    </div>
  );
}

function StockFrame() {
  const [tab, setTab] = useState<StockTab>("faltar");
  const rows = [
    { name: "Camisa de linho azul", sku: "CL-AZ", left: 6, days: 4, tone: "late" as const, note: "Acaba em 4 dias", action: "Comprar 30" },
    { name: "Vestido midi floral", sku: "VM-FL", left: 7, days: 11, tone: "soon" as const, note: "Acaba em 9 a 12 dias", action: "Comprar 12" },
    { name: "Camiseta básica branca", sku: "CB-BR", left: 18, days: 14, tone: "soon" as const, note: "Acaba em 14 dias", action: "Comprar 24" },
    { name: "Calça de alfaiataria", sku: "CA-PR", left: 14, days: 30, tone: "ok" as const, note: "Estoque em dia", action: "Nada a fazer" },
  ];
  const tone = { late: "bg-[#fdecec] text-[#b42318]", soon: "bg-warn-50 text-warn", ok: "bg-[#e8f6ee] text-ok" };
  const bar = { late: "bg-[#e5484d]", soon: "bg-[#f5a524]", ok: "bg-[#30a46c]" };
  return (
    <Window title="Jett · Estoque" className="mt-16 hover:!translate-y-0" right={<span className="text-[11px] font-semibold text-ink-3">Atualizado hoje, 9h</span>}>
      <Tabs
        label="Avisos de estoque"
        value={tab}
        onChange={setTab}
        items={[
          { id: "faltar", label: "Vai faltar", count: 3 },
          { id: "empacados", label: "Empacados", count: 2 },
          { id: "conferir", label: "Para conferir", count: 1 },
        ]}
      />
      <div key={tab} className="home-swap">
        {tab === "faltar" && (
          <ul className="divide-y divide-line-2">
            {rows.map((r) => (
              <li key={r.sku} className="home-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:px-5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{r.name}</p>
                  <p className="text-xs text-ink-3">
                    {r.sku} · {r.left} em estoque
                  </p>
                </div>
                <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                  <span className="block h-1.5 overflow-hidden rounded-full bg-line-2">
                    <span className={`home-bar block h-full rounded-full ${bar[r.tone]}`} style={{ width: `${Math.min(100, (r.days / 30) * 100)}%` }} />
                  </span>
                  <span className={`mt-1.5 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-bold ${tone[r.tone]}`}>{r.note}</span>
                </div>
                <span className={`col-start-2 row-start-1 justify-self-end rounded-lg border px-3 py-1.5 text-xs font-bold sm:col-start-3 ${r.tone === "ok" ? "border-line-2 text-ink-3" : "border-line text-ink"}`}>{r.action}</span>
              </li>
            ))}
          </ul>
        )}

        {tab === "empacados" && (
          <ul className="grid gap-3 p-4 sm:p-5 lg:grid-cols-2">
            {[
              { name: "Jaqueta de couro", qty: 22, idle: "Parada há 64 dias", money: 418000, note: "Antes vendia 2 por semana." },
              { name: "Cinto de couro trançado", qty: 15, idle: "Parado há 41 dias", money: 67500, note: "O normal dele é vender a cada 6 dias." },
            ].map((p) => (
              <li key={p.name} className="rounded-xl border border-line bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">{p.name}</p>
                    <p className="text-xs text-ink-3">
                      {p.qty} em estoque · {p.note}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-canvas px-1.5 py-0.5 text-[11px] font-bold text-ink-2">{p.idle}</span>
                </div>
                <p className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
                  <TrendingDown className="size-4 text-ink-3" aria-hidden />
                  <span>
                    <strong className="font-figures font-bold text-ink">{formatBRL(p.money)}</strong> parados, pelo custo
                  </span>
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {["Fazer promoção", "Montar kit", "Ver se está à venda no site"].map((a) => (
                    <span key={a} className="inline-flex h-8 items-center rounded-lg border border-line px-2.5 text-xs font-bold text-ink">
                      {a}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}

        {tab === "conferir" && (
          <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="rounded-xl border border-line bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-ink">Mochila de lona verde</p>
                  <p className="text-xs text-ink-3">O sistema diz 4 em estoque</p>
                </div>
                <span className="shrink-0 rounded-md bg-warn-50 px-1.5 py-0.5 text-[11px] font-bold text-warn">Saldo para conferir</span>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-ink-2">Ela vendia 1 a cada 2 dias e não vende há 18. Pode ter acabado sem registro ou estar fora da prateleira. Vale contar antes de comprar mais.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1b78b5] px-3 text-xs font-bold text-white">
                  <ClipboardCheck className="size-3.5" aria-hidden /> Contar agora
                </span>
                <span className="inline-flex h-8 items-center rounded-lg border border-line px-3 text-xs font-bold text-ink">Vendi / saiu do estoque</span>
              </div>
            </div>
            <div className="rounded-xl bg-canvas p-4 text-[13px] leading-relaxed text-ink-2">
              <p className="font-bold text-ink">Por que isso importa</p>
              Estoque errado faz a IA prometer o que não tem e a loja virtual vender o que acabou. O Jett percebe quando o número parece estranho e pede uma contagem rápida, sem mostrar o número esperado para não influenciar.
            </div>
          </div>
        )}
      </div>
    </Window>
  );
}

/* ───────────────────────── integrações ───────────────────────── */

const PLATFORMS: { name: string; icon?: string; w?: number; h?: number }[] = [
  { name: "Nuvemshop" },
  { name: "Shopify", icon: "/home/icons/shopify.svg", w: 21, h: 24 },
  { name: "Tray" },
  { name: "Loja Integrada" },
  { name: "WooCommerce", icon: "/home/icons/woocommerce.svg", w: 30, h: 18 },
  { name: "VTEX", icon: "/home/icons/vtex.svg", w: 24, h: 20 },
  { name: "API própria" },
];

const SYNC_EVENTS: { Icon: typeof Boxes; t: string; d: string }[] = [
  { Icon: ShoppingBag, t: "Pedido #2231 pago na Nuvemshop", d: "Virou venda no Jett e o estoque baixou 1" },
  { Icon: Store, t: "Venda no balcão", d: "Shopify atualizada: Cinto de couro 15 → 14" },
  { Icon: ArrowLeftRight, t: "Estoque corrigido no painel da loja", d: "O Jett registrou como ajuste, sem desfazer" },
  { Icon: Truck, t: "Pedido #2228 enviado pela loja", d: "A venda no Jett ficou como enviada" },
  { Icon: RotateCcw, t: "Devolução de 1 peça na loja", d: "A peça voltou para o estoque" },
  { Icon: Clock3, t: "Pedido #2233 esperando Pix", d: "O estoque só mexe quando o pagamento entrar" },
  { Icon: UserPlus, t: "Cliente nova na loja virtual", d: "Cadastro criado no Jett, com a compra no histórico" },
];

function Integrations() {
  const steps = [
    ["Conecte uma vez", "Entre com a conta da plataforma ou cole a chave da API. Ninguém precisa digitar produto."],
    ["O Jett traz tudo", "Produtos, variações, custo, clientes e as vendas antigas, para o histórico já começar cheio."],
    ["Fica em dia sozinho", "Pedidos, pagamentos, envios, devoluções e estoque vão e voltam entre o Jett e a loja."],
  ];
  return (
    <section id="integracoes" aria-labelledby="integra-title" className="scroll-mt-16 bg-canvas py-16 sm:py-28">
      <div className={`${WRAP} grid grid-cols-[minmax(0,1fr)] items-start gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16`}>
        <div>
          <p className="home-kicker">Loja virtual conectada</p>
          <h2 id="integra-title" className="home-h2 mt-3">
            Conecta com a plataforma da sua loja.
          </h2>
          <p className="home-lead">Vendeu no site, baixa no balcão. Vendeu no balcão, baixa no site. O estoque fica certo nos dois lados, mesmo quando alguém corrige direto no painel da loja virtual.</p>
          <ul className="mt-7 flex flex-wrap gap-2" aria-label="Plataformas">
            {PLATFORMS.map((p) => (
              <li key={p.name} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm font-bold text-ink">
                {p.icon && <img src={p.icon} alt="" width={p.w} height={p.h} className="h-5 w-auto" />}
                {p.name}
              </li>
            ))}
          </ul>
          <ol className="mt-10 grid gap-6">
            {steps.map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[40px_minmax(0,1fr)] gap-4">
                <span className="grid size-10 place-items-center rounded-full border-2 border-[#1b78b5] bg-white font-figures text-sm font-bold text-[#1b78b5]">{i + 1}</span>
                <span className="pt-1.5">
                  <span className="block font-bold text-ink">{t}</span>
                  <span className="mt-1 block text-[15px] leading-relaxed text-ink-2">{d}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
          <SyncMap />
          <SyncFeed />
        </div>
      </div>
    </section>
  );
}

function SyncMap() {
  // mapa: Jett no centro, plataformas em volta; pulsos correm pelas linhas nos dois sentidos (estoque vai e volta)
  const W = 560;
  const H = 360;
  const cx = W / 2;
  const cy = H / 2;
  const nodes = PLATFORMS.map((p, i) => {
    const a = (-90 + (360 / PLATFORMS.length) * i) * (Math.PI / 180);
    return { ...p, x: cx + Math.cos(a) * 205, y: cy + Math.sin(a) * 140 };
  });
  return (
    <div className="relative rounded-3xl border border-line-2 bg-[radial-gradient(circle_at_50%_50%,#eef7fd_0%,#f7fafc_55%,#ffffff_100%)] p-4 sm:p-6">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="O Jett no centro, ligado a Nuvemshop, Shopify, Tray, Loja Integrada, WooCommerce, VTEX e API própria">
        {nodes.map((n, i) => {
          const d = `M${cx},${cy} L${n.x},${n.y}`;
          return (
            <g key={n.name}>
              <path d={d} stroke="#cfe3f1" strokeWidth="1.5" fill="none" />
              <circle r="3.5" fill="#1b78b5" className="home-pulse">
                <animateMotion dur={`${2.6 + (i % 3) * 0.45}s`} repeatCount="indefinite" path={d} begin={`${i * 0.35}s`} />
              </circle>
              <circle r="3" fill="#5fb3e6" className="home-pulse">
                <animateMotion dur={`${3 + (i % 2) * 0.5}s`} repeatCount="indefinite" path={`M${n.x},${n.y} L${cx},${cy}`} begin={`${1.2 + i * 0.3}s`} />
              </circle>
            </g>
          );
        })}
        {nodes.map((n) => {
          const w = Math.max(92, n.name.length * 8.2 + (n.icon ? 34 : 22));
          return (
            <g key={`${n.name}-node`} transform={`translate(${n.x - w / 2},${n.y - 18})`}>
              <rect width={w} height="36" rx="10" fill="#ffffff" stroke="#dde5ee" />
              {n.icon && <image href={n.icon} x="10" y="9" width="18" height="18" />}
              <text x={n.icon ? 34 : w / 2} y="23" textAnchor={n.icon ? "start" : "middle"} fontSize="13" fontWeight="700" fill="#10243a" fontFamily="var(--font-sans)">
                {n.name}
              </text>
            </g>
          );
        })}
        <g transform={`translate(${cx - 38},${cy - 38})`}>
          <rect width="76" height="76" rx="20" fill="#1b78b5" />
          <rect width="76" height="76" rx="20" fill="none" stroke="#1b78b5" strokeOpacity="0.4" strokeWidth="6" className="home-ring" />
        </g>
      </svg>
      <JettMark className="pointer-events-none absolute left-1/2 top-1/2 h-[9%] w-auto -translate-x-1/2 -translate-y-1/2 text-white" />
    </div>
  );
}

/** O que acabou de acontecer entre o Jett e a loja virtual: um evento novo entra no topo a cada poucos segundos. */
function SyncFeed() {
  const [head, setHead] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = false;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    if (box.current) io.observe(box.current);
    const id = window.setInterval(() => visible && document.visibilityState === "visible" && setHead((h) => (h + 1) % SYNC_EVENTS.length), 2800);
    return () => {
      window.clearInterval(id);
      io.disconnect();
    };
  }, []);
  const shown = [0, 1, 2, 3].map((k) => SYNC_EVENTS[(head - k + SYNC_EVENTS.length * 2) % SYNC_EVENTS.length]);
  const ago = ["agora", "1 min", "3 min", "6 min"];
  return (
    <div ref={box}>
      <Window title="Jett · Loja virtual" right={<span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ok"><span className="home-live size-1.5 rounded-full bg-ok" aria-hidden /> Conectada</span>}>
        <ul className="divide-y divide-line-2" aria-label="Últimas sincronizações" aria-live="off">
          {shown.map((e, i) => (
            <li key={`${e.t}-${head}-${i}`} className={`flex items-center gap-3 px-4 py-3 sm:px-5 ${i === 0 ? "home-feed-in" : ""}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${i === 0 ? "bg-[#1b78b5] text-white" : "bg-canvas text-ink-2"}`} aria-hidden>
                <e.Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-ink">{e.t}</span>
                <span className="block truncate text-xs text-ink-3">{e.d}</span>
              </span>
              <span className="shrink-0 text-[11px] text-ink-3">{ago[i]}</span>
            </li>
          ))}
        </ul>
      </Window>
    </div>
  );
}

/* ───────────────────────── agentes e automações ───────────────────────── */

const AGENTS = [
  { id: "atendimento", name: "Atendimento", solved: 82, talks: 214, topics: ["Produto, preço e estoque", "Entrega e frete", "Andamento de pedido", "Formas de pagamento", "Horário"], limit: "Nunca promete prazo fora da tabela de frete." },
  { id: "vendas", name: "Vendas", solved: 64, talks: 97, topics: ["Intenção de compra", "Desconto", "Tamanhos e medidas"], limit: "Desconto até 10% sozinho. Acima disso, pede aprovação." },
  { id: "posvenda", name: "Pós-venda", solved: 41, talks: 58, topics: ["Troca, devolução e reembolso", "Pedido com problema"], limit: "Reembolso sempre passa por uma pessoa da equipe." },
] as const;

const AUTOMATIONS = [
  { Icon: BellRing, t: "Aviso antes do estoque acabar", d: "Avisa uma vez por produto, com a quantidade sugerida.", on: true },
  { Icon: CalendarClock, t: "Resumo de produtos empacados", d: "Toda segunda de manhã, com o dinheiro parado em cada um.", on: true },
  { Icon: ShoppingCart, t: "Carrinho abandonado", d: "Vira oportunidade e a IA escreve o lembrete para você aprovar.", on: true },
  { Icon: UserPlus, t: "Cliente do chat cadastrado", d: "Quem conversa no site vira cliente, com a conversa na ficha.", on: true },
];

function Agents() {
  const [id, setId] = useState<(typeof AGENTS)[number]["id"]>("atendimento");
  const a = AGENTS.find((x) => x.id === id)!;
  return (
    <section id="agentes" aria-labelledby="agentes-title" className="scroll-mt-16 bg-white py-16 sm:py-28">
      <div className={WRAP}>
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
          <div>
            <p className="home-kicker">Agentes e automações</p>
            <h2 id="agentes-title" className="home-h2 mt-3">
              Agentes que seguem as regras da sua loja.
            </h2>
            <p className="home-lead">Cada agente cuida de um tipo de assunto. Você define o jeito de falar, os limites e quando chamar uma pessoa. Antes de ligar, testa as perguntas no laboratório e vê o que a IA responderia.</p>
            <div role="radiogroup" aria-label="Agentes" className="mt-8 grid gap-2.5">
              {AGENTS.map((g) => {
                const on = g.id === id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setId(g.id)}
                    className={`flex items-center gap-4 rounded-xl border px-4 py-3 text-left transition-[border-color,background-color,transform,box-shadow] duration-150 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-brand ${
                      on ? "border-[#1b78b5] bg-white shadow-[0_8px_24px_-14px_rgba(14,42,71,0.35)]" : "border-line bg-canvas/60 hover:border-[#c9d6e3] hover:bg-white"
                    }`}
                  >
                    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${on ? "bg-[#1b78b5] text-white" : "bg-white text-ink-2"}`} aria-hidden>
                      <Bot className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold text-ink">Agente de {g.name.toLowerCase()}</span>
                      <span className="block text-[13px] text-ink-3">
                        {g.talks} conversas no mês · {g.solved}% resolvidas sem pessoa
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <Window title={`Jett · Agente de ${a.name.toLowerCase()}`} right={<span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ok"><span className="home-live size-1.5 rounded-full bg-ok" aria-hidden /> Ligado</span>}>
            <div key={a.id} className="home-swap grid gap-5 p-4 sm:p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-ink-3">Assuntos que ele cuida</p>
                <ul className="mt-2.5 flex flex-wrap gap-1.5">
                  {a.topics.map((t) => (
                    <li key={t} className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-bold text-ink">
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-canvas p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-3">Limite</p>
                  <p className="mt-1.5 text-[13px] leading-snug text-ink">{a.limit}</p>
                </div>
                <div className="rounded-xl bg-canvas p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-3">Resolvidas sem pessoa</p>
                  <p className="mt-1 flex items-baseline gap-2">
                    <span className="font-figures text-2xl font-bold text-ink">{a.solved}%</span>
                    <span className="text-xs text-ink-3">de {a.talks} conversas</span>
                  </p>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white">
                    <span className="home-bar block h-full rounded-full bg-[#1b78b5]" style={{ width: `${a.solved}%` }} />
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-line p-3.5">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink-3">
                  <FlaskConical className="size-3.5" aria-hidden /> Laboratório de testes
                </p>
                <div className="mt-3 grid gap-2 text-[13px]">
                  <p className="max-w-[85%] rounded-2xl rounded-bl-md bg-canvas px-3 py-2 text-ink">{LAB[a.id].q}</p>
                  <p className="max-w-[90%] self-end justify-self-end rounded-2xl rounded-br-md bg-[#1b78b5] px-3 py-2 text-white">{LAB[a.id].r}</p>
                </div>
                <p className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold text-ok">
                  <Check className="size-3.5" aria-hidden /> {LAB[a.id].ok}
                </p>
              </div>
            </div>
          </Window>
        </div>

        <div className="mt-16 border-t border-line pt-10">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <h3 className="text-[22px] font-bold tracking-[-0.015em] text-sidebar">Automações que trabalham por você</h3>
            <p className="text-sm text-ink-3">Liga e desliga quando quiser. Nada sai para o cliente sem a regra que você escolheu.</p>
          </div>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {AUTOMATIONS.map(({ Icon, t, d, on }) => (
              <li key={t} className="home-card relative flex gap-3.5 rounded-2xl border border-line bg-white p-4 sm:flex-col sm:gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-[#1b78b5]" aria-hidden>
                  <Icon className="size-4" />
                </span>
                <span className={`absolute right-4 top-4 h-5 w-9 rounded-full ${on ? "bg-[#1b78b5]" : "bg-line"}`} aria-label={on ? "Ligada" : "Desligada"} role="img">
                  <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm ${on ? "left-[18px]" : "left-0.5"}`} />
                </span>
                <span className="pr-12 sm:pr-0">
                  <span className="block text-[15px] font-bold text-ink">{t}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-2">{d}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

const LAB: Record<(typeof AGENTS)[number]["id"], { q: string; r: string; ok: string }> = {
  atendimento: {
    q: "Vocês entregam em Belo Horizonte? Quanto tempo leva?",
    r: "Entregamos, sim! Para Belo Horizonte o prazo é de 3 a 4 dias úteis depois do pagamento.",
    ok: "Usou a tabela de frete da loja",
  },
  vendas: {
    q: "Se eu levar 3 camisas vocês fazem 20% de desconto?",
    r: "Consigo 10% para 3 camisas. Para mais que isso, vou passar para a equipe ver com você, tudo bem?",
    ok: "Respeitou o limite e chamou uma pessoa",
  },
  posvenda: {
    q: "A calça veio com defeito, quero meu dinheiro de volta.",
    r: "Sinto muito, Diego! Já passei seu pedido #1043 para a equipe, que vai cuidar do reembolso com você hoje.",
    ok: "Passou para a equipe, como manda a regra",
  },
};

/* ───────────────────────── preço ───────────────────────── */

function Pricing({ links }: { links: HomeLinks }) {
  const p = PLAN;
  const included = [
    "Equipe sem limite de pessoas",
    "Vendas, pedidos e orçamentos",
    "Loja virtual conectada",
    "Clientes e histórico de compras",
    "Avisos de estoque e reposição",
    "Chat no site com IA",
    `${p.aiConversations.toLocaleString("pt-BR")} conversas com IA por mês`,
    "Agentes e laboratório de testes",
    `${p.emails.toLocaleString("pt-BR")} e-mails por mês`,
  ];
  return (
    <section id="preco" aria-labelledby="preco-title" className="home-screen scroll-mt-16 bg-[#1b78b5] text-white">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16`}>
        <div>
          <h2 id="preco-title" className="text-[34px] font-bold leading-[1.1] tracking-[-0.02em] sm:text-[44px]">
            Um plano, com tudo dentro.
          </h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-white/90">O preço não muda com o número de produtos, clientes ou pessoas na equipe. Sem taxa de adesão e sem fidelidade.</p>
          <p className="mt-8 flex items-center gap-2 text-sm text-white/90">
            <ShieldCheck className="size-4 text-white" aria-hidden /> Consentimentos e pedidos de exclusão da LGPD registrados no sistema.
          </p>
        </div>

        <div className="home-card rounded-3xl bg-white p-6 text-ink shadow-[0_30px_80px_-30px_rgba(0,0,0,0.5)] sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line-2 pb-6">
            <div>
              <p className="text-sm font-bold text-[#1b78b5]">Plano Jett</p>
              <p className="mt-2 flex items-baseline gap-1.5">
                <span className="font-figures text-5xl font-bold tracking-tight text-sidebar">{price}</span>
                <span className="text-ink-3">/mês</span>
              </p>
              <p className="mt-1 text-sm text-ink-3">Cobrado todo mês, por Pix. Cancele quando quiser.</p>
            </div>
            <Link href={links.signup} className={BTN_MAIN}>
              Assinar o Jett <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <ul className="mt-6 grid gap-x-6 gap-y-3 text-[15px] text-ink-2 sm:grid-cols-2">
            {included.map((t) => (
              <li key={t} className="flex gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-[#1b78b5]" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-ink-3">
            Suporte por e-mail e WhatsApp, em até 1 dia útil.{" "}
            <Link href={links.plans} className="home-link font-bold text-[#1b78b5]">
              Ver detalhes do plano
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── perguntas ───────────────────────── */

const FAQ: [string, string][] = [
  ["Como começo a usar?", "Crie a conta da loja e pague a primeira mensalidade por Pix. Confirmado o pagamento, em até 1 dia útil, o sistema é liberado para você e a equipe."],
  ["A IA responde sozinha para os meus clientes?", "Só se você quiser. Cada assunto pode ser respondido pela IA, virar rascunho para a equipe aprovar ou ir direto para uma pessoa."],
  ["A IA pode inventar preço ou prazo?", "Não. Ela responde com o que está cadastrado na loja: preço, estoque, prazo de entrega e as suas políticas. Quando a informação não existe, a conversa vai para uma pessoa da equipe."],
  ["Vendo no balcão e na loja virtual. O estoque fica certo?", "Fica. Cada venda baixa o estoque uma vez só e o Jett atualiza a loja virtual. Se alguém corrigir o estoque direto no painel da loja, o Jett registra como ajuste em vez de desfazer."],
  ["Quais plataformas de loja virtual funcionam?", "Nuvemshop, Shopify, Tray, Loja Integrada, WooCommerce e VTEX. Outras plataformas conectam pela API própria do Jett."],
  ["Preciso ter loja virtual?", "Não. Dá para cadastrar os produtos por planilha, vender no balcão e usar o chat no seu site. Se tiver loja virtual, é só conectar."],
  ["Posso cancelar quando quiser?", "Sim, pelo próprio sistema e sem multa. O cancelamento vale no fim do mês já pago, e seus dados ficam guardados por 30 dias."],
];

function Faq() {
  return (
    <section aria-labelledby="faq-title" className="home-screen bg-canvas">
      <div className={`${WRAP} grid items-start gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16`}>
        <div>
          <h2 id="faq-title" className="home-h2">
            Perguntas de quem está começando.
          </h2>
          <p className="home-lead">Outra dúvida? A equipe do Jett responde por e-mail e WhatsApp em até 1 dia útil.</p>
        </div>
        <div className="divide-y divide-line-2 rounded-2xl border border-line bg-white">
          {FAQ.map(([q, a], i) => (
            <details key={q} className="group px-5 py-1 sm:px-6" open={i === 0}>
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15px] font-bold text-ink [&::-webkit-details-marker]:hidden">
                {q}
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-canvas text-ink-2 transition-transform duration-200 group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="pb-4 text-[15px] leading-relaxed text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── fechamento e rodapé ───────────────────────── */

function Close({ links }: { links: HomeLinks }) {
  return (
    <section aria-labelledby="fim-title" className="relative isolate overflow-hidden bg-white">
      {/* Pacotes prontos para a coleta (Higgsfield · GPT Image 2). Ilustrativo. */}
      <img src="/home/envios.jpg" alt="" width={1600} height={1194} loading="lazy" decoding="async" className="home-close-photo absolute inset-0 -z-20 h-full w-full object-cover" />
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.94)_0%,rgba(255,255,255,0.86)_45%,rgba(255,255,255,0.55)_100%)]" />
      <div className={`${WRAP} flex min-h-[80svh] flex-col items-center justify-center py-24 text-center`}>
        <JettMark className="h-12 w-auto text-[#1b78b5]" />
        <h2 id="fim-title" className="mt-6 max-w-3xl text-[38px] font-bold leading-[1.05] tracking-[-0.025em] text-sidebar sm:text-[56px]">
          Sua loja atendendo, vendendo e repondo no mesmo lugar.
        </h2>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2">Crie a conta em poucos minutos, pague por Pix e conecte a loja virtual. A equipe entra assim que o acesso for liberado.</p>
        <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
          <Link href={links.signup} className={BTN_MAIN}>
            Assinar o Jett <ArrowRight className="size-4" aria-hidden />
          </Link>
          <SecondAction links={links} />
        </div>
      </div>
    </section>
  );
}

function Footer({ links }: { links: HomeLinks }) {
  return (
    <footer className="bg-[#1b78b5] text-white/90">
      <div className={`${WRAP} flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between`}>
        <div className="flex items-center gap-4">
          <JettWordmark className="h-8 w-auto text-white" />
          <span className="text-sm">Vendas, atendimento com IA e estoque.</span>
        </div>
        <nav aria-label="Rodapé" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link href={links.plans} className="home-link hover:text-white">
            Planos
          </Link>
          <Link href={links.terms} className="home-link hover:text-white">
            Termos de uso
          </Link>
          {links.privacy && (
            <Link href={links.privacy} className="home-link hover:text-white">
              Privacidade
            </Link>
          )}
          <Link href={links.login} className="home-link hover:text-white">
            Entrar
          </Link>
        </nav>
      </div>
      <p className={`${WRAP} border-t border-white/20 py-5 text-xs text-white/80`}>
        Shopify, WooCommerce, VTEX, Nuvemshop, Tray e Loja Integrada são marcas de seus donos. Fotos e vídeos ilustrativos gerados com IA no Higgsfield.
      </p>
    </footer>
  );
}

/* ───────────────────────── estilos da página ───────────────────────── */

const HOME_CSS = `
.home-pre { opacity: 0; }

/* botão do menu: três traços viram um X */
.home-burger i { position: absolute; left: 0; width: 100%; height: 2px; border-radius: 2px; background: currentColor; transition: transform 220ms cubic-bezier(.23,1,.32,1), opacity 150ms ease; }
.home-burger i:nth-child(1) { top: 0; }
.home-burger i:nth-child(2) { top: 6px; }
.home-burger i:nth-child(3) { top: 12px; }
.home-burger[data-open] i:nth-child(1) { transform: translateY(6px) rotate(45deg); }
.home-burger[data-open] i:nth-child(2) { opacity: 0; transform: scaleX(.4); }
.home-burger[data-open] i:nth-child(3) { transform: translateY(-6px) rotate(-45deg); }

/* menu do celular: continua o cabeçalho e se abre de cima para baixo (entra em 320ms, sai mais rápido) */
.home-menu { position: absolute; left: 0; right: 0; top: 100%; background: #fff; border-radius: 0 0 22px 22px;
  box-shadow: 0 28px 48px -24px rgba(14,42,71,.38);
  clip-path: inset(0 -24px 100% -24px); visibility: hidden; pointer-events: none;
  transition: clip-path 200ms cubic-bezier(.23,1,.32,1), visibility 0s linear 200ms; }
.home-menu[data-open] { clip-path: inset(0 -24px -60px -24px); visibility: visible; pointer-events: auto; transition: clip-path 320ms cubic-bezier(.23,1,.32,1), visibility 0s; }
.home-menu-item { opacity: 0; transform: translateY(-6px); transition: opacity 120ms ease, transform 120ms ease; }
.home-menu[data-open] .home-menu-item { opacity: 1; transform: none; transition: opacity 260ms ease, transform 320ms cubic-bezier(.23,1,.32,1); transition-delay: calc(60ms + var(--i) * 35ms); }
.home-menu-veil { position: fixed; inset: 0; top: 0; z-index: -1; background: rgba(14,42,71,.18); opacity: 0; pointer-events: none; transition: opacity 200ms ease; }
.home-menu-veil[data-open] { opacity: 1; pointer-events: auto; }
.home-screen { display: flex; align-items: center; min-height: 100svh; padding-block: 6rem; }
@media (max-width: 1023px) { .home-screen { min-height: 0; padding-block: 4rem; } }
.home-h2 { font-size: clamp(32px, 4vw, 46px); line-height: 1.08; letter-spacing: -0.022em; font-weight: 700; color: var(--color-sidebar); text-wrap: balance; }
.home-lead { margin-top: 1.25rem; max-width: 34rem; font-size: 17px; line-height: 1.65; color: var(--color-ink-2); text-wrap: pretty; }
.home h1 { text-wrap: balance; }
.home-kicker { font-size: 13px; font-weight: 700; letter-spacing: .02em; color: #1b78b5; display: inline-flex; align-items: center; gap: .5rem; }
.home-kicker::before { content: ""; width: 18px; height: 2px; border-radius: 2px; background: #1b78b5; }

/* visão geral: o bloco inteiro clica, fundo clareia */
.home-pillar { transition: background-color .2s ease; }
.home-pillar:hover { background: #f7fbfe; }

/* avisos flutuantes sobre as fotos */
.home-toast { animation: home-float 6s ease-in-out infinite alternate; }
@keyframes home-float { from { transform: translateY(0); } to { transform: translateY(-4px); } }

/* evento novo da loja virtual entrando no topo */
.home-feed-in { animation: home-feed .5s cubic-bezier(.2,.7,.2,1); }
@keyframes home-feed { from { opacity: 0; transform: translateY(-8px); background: #eef7fd; } to { opacity: 1; transform: none; background: transparent; } }
.home-live { animation: home-live 2s ease-in-out infinite; }
@keyframes home-live { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
.home-tabs { scrollbar-width: none; }
.home-tabs::-webkit-scrollbar { display: none; }

/* links: sublinhado que se desenha */
.home-link { background-image: linear-gradient(currentColor, currentColor); background-size: 0% 1.5px; background-repeat: no-repeat; background-position: 0 calc(100% - 4px); transition: background-size .25s ease, color .15s ease; }
.home-link:hover { background-size: 100% 1.5px; }

/* cartões e quadros sobem 2px; foto/vídeo aproxima de leve dentro da moldura */
.home-frame, .home-card { transition: transform .25s cubic-bezier(.2,.7,.2,1), box-shadow .25s ease; }
.home-frame:hover, .home-card:hover { transform: translateY(-2px); }
.home-photo img { transition: transform .6s cubic-bezier(.2,.7,.2,1); }
.home-photo:hover img { transform: scale(1.025); }
.home-photo video { transition: transform .6s cubic-bezier(.2,.7,.2,1), opacity .5s ease; }
.home-photo:hover video { transform: scale(1.025); }
.home-row { transition: background-color .15s ease; }
.home-row:hover { background: #f8fbfd; }
.home-row:hover .home-bar { filter: saturate(1.2); }

/* troca de modo da IA */
.home-swap { animation: home-swap .32s cubic-bezier(.2,.7,.2,1); }
@keyframes home-swap { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

/* digitando */
.home-dots { display: inline-flex; gap: 3px; }
.home-dots i { width: 5px; height: 5px; border-radius: 9999px; background: #1b78b5; animation: home-dot 1s infinite ease-in-out; }
.home-dots i:nth-child(2) { animation-delay: .15s; }
.home-dots i:nth-child(3) { animation-delay: .3s; }
@keyframes home-dot { 0%, 80%, 100% { opacity: .3; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-2px); } }

/* vídeos decorativos: nunca mostrar os controles nativos (ex.: o botão de play do Safari) */
.home-video-box { overflow: hidden; }
.home-video-still { position: absolute; inset: 0; background-size: cover; background-position: center; animation: home-still 24s ease-in-out infinite alternate; will-change: transform; }
.home-video-box.is-live .home-video-still, .home-video-box.has-anim .home-video-still { animation-play-state: paused; }
.home-video-anim { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; opacity: 0; transition: opacity .6s ease; }
.home-video-box.has-anim .home-video-anim { opacity: 1; }
@keyframes home-still { from { transform: scale(1) translate3d(0, 0, 0); } to { transform: scale(1.08) translate3d(-2%, -1%, 0); } }
.home-video { position: absolute; inset: 0; pointer-events: none; display: block; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .6s ease; }
.home-video.is-playing { opacity: 1; }
.home-video::-webkit-media-controls,
.home-video::-webkit-media-controls-panel,
.home-video::-webkit-media-controls-overlay-play-button,
.home-video::-webkit-media-controls-start-playback-button { display: none !important; -webkit-appearance: none; }

/* anel do Jett no mapa */
.home-ring { transform-origin: 38px 38px; animation: home-ring 3s ease-out infinite; }
@keyframes home-ring { 0% { transform: scale(1); stroke-opacity: .45; } 100% { transform: scale(1.35); stroke-opacity: 0; } }

.home-close-photo { animation: home-still 30s ease-in-out infinite alternate; }

@media (prefers-reduced-motion: reduce) {
  .home-pre { opacity: 1; }
  .home *, .home *::before, .home *::after { animation: none !important; transition: none !important; }
  .home-pulse { display: none; }
  .home video, .home .home-video-anim { display: none; }
  .home-photo { background: url(/home/loja.jpg) center/cover; aspect-ratio: 4/3; }
  #topo { background: url(/home/ceu.jpg) center/cover; }
}
`;
