"use client";

/**
 * Página inicial do Jett (site de venda). Primeiro na demonstração (/mockup-publico); a mesma peça serve o site real depois.
 * Vídeos gerados no Higgsfield (MAGI-2) em 30/11/2026: public/home/ceu.mp4 (rastro de avião no céu, fundo da abertura)
 * e public/home/loja.mp4 (dona de loja embalando um pedido). São imagens ilustrativas, não clientes reais.
 * Movimento: entrada da abertura uma vez, conversa da IA em ciclo (com botão de pausa), pulsos no mapa de integrações.
 * Nada aparece ao rolar a página; com "reduzir movimento" ligado tudo fica parado e visível.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ArrowRight, Bot, Check, Clock3, Send, ShieldCheck, UserRound } from "lucide-react";
import { JettMark, JettWordmark } from "@/components/brand/JettLogo";
import { formatBRL } from "@/lib/money";
import { PLAN } from "@/lib/plans";

gsap.registerPlugin(useGSAP);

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
const BTN_MAIN = `${BTN} bg-brand text-sidebar shadow-[0_6px_18px_-6px_rgba(46,156,222,0.65)] hover:bg-[#45a9e4] hover:shadow-[0_10px_24px_-8px_rgba(46,156,222,0.7)] focus-visible:outline-sidebar`;
const BTN_SOFT = `${BTN} border border-line bg-surface text-ink hover:border-[#c9d6e3] hover:bg-white focus-visible:outline-brand`;

export function HomeContent({ links }: { links: HomeLinks }) {
  return (
    <div className="home min-h-screen bg-canvas text-ink">
      <a href="#conteudo" className="sr-only z-50 rounded-lg bg-sidebar px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-3">
        Pular para o conteúdo
      </a>
      <Header links={links} />
      <main id="conteudo">
        <Hero links={links} />
        <Modes />
        <InStore />
        <Stock />
        <Integrations />
        <Pricing links={links} />
        <Faq />
        <Close links={links} />
      </main>
      <Footer links={links} />
      <style>{HOME_CSS}</style>
    </div>
  );
}

/* ───────────────────────── cabeçalho ───────────────────────── */

function Header({ links }: { links: HomeLinks }) {
  const nav = [
    ["Atendimento", "#atendimento"],
    ["Estoque", "#estoque"],
    ["Integrações", "#integracoes"],
    ["Preço", "#preco"],
  ];
  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-white/50 bg-white/75 backdrop-blur-md">
      <div className={`${WRAP} flex h-16 items-center justify-between gap-4`}>
        <Link href="#topo" aria-label="Jett, início" className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-brand">
          <JettWordmark className="h-9 w-auto text-sidebar" />
        </Link>
        <nav aria-label="Seções" className="hidden items-center gap-1 md:flex">
          {nav.map(([label, href]) => (
            <a key={href} href={href} className="home-link rounded-lg px-3 py-2 text-sm font-semibold text-ink-2 hover:text-ink">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href={links.login} className="home-link hidden rounded-lg px-3 py-2 text-sm font-semibold text-ink-2 hover:text-ink sm:inline-flex">
            Entrar
          </Link>
          <Link href={links.signup} className={`${BTN_MAIN} h-10 rounded-lg px-4 text-sm`}>
            Assinar o Jett
          </Link>
        </div>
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
          <p data-enter className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3 py-1 text-[13px] font-semibold text-brand-700 backdrop-blur">
            <span className="size-1.5 rounded-full bg-brand" aria-hidden /> Para lojas online e lojas de rua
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
      <div className="grid min-h-[380px] grid-cols-1 sm:grid-cols-[200px_minmax(0,1fr)]">
        {/* lista de conversas */}
        <ul className="hidden border-r border-line-2 bg-[#fbfcfe] py-2 sm:block" aria-label="Conversas">
          {contacts.map((c) => (
            <li key={c.name} className={`mx-2 flex items-start gap-2.5 rounded-lg px-2.5 py-2.5 ${c.active ? "bg-brand-50" : ""}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${c.active ? "bg-brand text-sidebar" : "bg-line-2 text-ink-2"}`} aria-hidden>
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
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-700">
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

            <div data-step="answer" className="max-w-[88%] self-end rounded-2xl rounded-br-md bg-sidebar px-3.5 py-2.5 text-[13.5px] leading-snug text-white shadow-sm">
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
            <span className="grid size-8 place-items-center rounded-lg bg-brand text-sidebar" aria-hidden>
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
          <h2 id="modos-title" className="home-h2">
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
                    on ? "border-brand bg-white shadow-[0_8px_24px_-14px_rgba(14,42,71,0.35)]" : "border-line bg-white/60 hover:border-[#c9d6e3] hover:bg-white"
                  }`}
                >
                  <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-brand" : "border-line"}`} aria-hidden>
                    <span className={`size-2.5 rounded-full bg-brand transition-transform duration-150 ${on ? "scale-100" : "scale-0"}`} />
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
          <div className="rounded-2xl rounded-br-md bg-sidebar px-4 py-3 text-sm leading-relaxed text-white">
            Consegue sim! O vestido midi tem 2 unidades no M. Enviei o código de troca para o seu e-mail; é só postar em até 7 dias.
            <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-[#9fd4f2]">
              <Check className="size-3.5" aria-hidden /> Enviado pela IA agora
            </p>
          </div>
        )}
        {mode === "rascunho" && (
          <div className="rounded-2xl border border-dashed border-brand bg-brand-50 px-4 py-3 text-sm leading-relaxed text-ink">
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-brand-700">Rascunho da IA</p>
            Consegue sim! O vestido midi tem 2 unidades no M. Vou te mandar o código de troca por e-mail; é só postar em até 7 dias.
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-bold text-sidebar">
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

/* ───────────────────────── na loja (vídeo) ───────────────────────── */

function InStore() {
  const facts = [
    ["Preço, estoque e prazo", "Respostas tiradas do cadastro da loja, nunca de um texto pronto."],
    ["Status do pedido", "O cliente pergunta pelo número e recebe onde o pacote está."],
    ["Uma pessoa quando precisa", "Reclamação, desconto fora da regra ou dúvida nova vão para a equipe."],
  ];
  return (
    <section aria-labelledby="loja-title" className="home-screen bg-white">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16`}>
        <div className="home-photo overflow-hidden rounded-3xl bg-[#e8eef4]">
          {/* Dona de loja embalando um pedido (Higgsfield · MAGI-2). Ilustrativo. */}
          <AutoVideo className="relative aspect-[4/3] h-full w-full" src="/home/loja.mp4" poster="/home/loja.jpg" frames={{ dir: "/home/quadros/loja", count: 48, fps: 6 }} />
        </div>
        <div>
          <h2 id="loja-title" className="home-h2">
            Você embala o pedido. O Jett atende o próximo cliente.
          </h2>
          <p className="home-lead">O chat fica no site da loja e conversa a qualquer hora, inclusive quando a loja está fechada. Quem chega pelo chat vira cliente cadastrado, com o histórico guardado.</p>
          <ul className="mt-8 grid gap-5">
            {facts.map(([t, d]) => (
              <li key={t} className="flex gap-3.5">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700" aria-hidden>
                  <Check className="size-4" />
                </span>
                <span>
                  <span className="block font-bold text-ink">{t}</span>
                  <span className="mt-0.5 block text-[15px] leading-relaxed text-ink-2">{d}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── estoque ───────────────────────── */

function Stock() {
  const rows = [
    { name: "Camisa de linho azul", sku: "CL-AZ", left: 3, days: 4, tone: "late" as const, note: "Acaba em 4 dias", action: "Comprar 18" },
    { name: "Vestido midi floral", sku: "VM-FL", left: 9, days: 11, tone: "soon" as const, note: "Acaba em 11 dias", action: "Comprar 12" },
    { name: "Calça de alfaiataria", sku: "CA-PR", left: 14, days: 30, tone: "ok" as const, note: "Estoque em dia", action: "Nada a fazer" },
    { name: "Jaqueta de couro", sku: "JQ-CR", left: 22, days: 0, tone: "stuck" as const, note: "Parada há 64 dias", action: "Fazer promoção" },
  ];
  const tone = {
    late: "bg-[#fdecec] text-[#b42318]",
    soon: "bg-warn-50 text-warn",
    ok: "bg-[#e8f6ee] text-ok",
    stuck: "bg-canvas text-ink-2",
  };
  const bar = { late: "bg-[#e5484d]", soon: "bg-[#f5a524]", ok: "bg-[#30a46c]", stuck: "bg-[#9aa8b8]" };
  return (
    <section id="estoque" aria-labelledby="estoque-title" className="home-screen scroll-mt-16 bg-canvas">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16`}>
        <div>
          <h2 id="estoque-title" className="home-h2">
            Estoque que avisa antes de faltar.
          </h2>
          <p className="home-lead">O Jett olha o ritmo de venda de cada produto e diz o que vai acabar, quanto comprar e o que está parado ocupando dinheiro. Se a loja virtual vende, o estoque baixa nos dois lugares.</p>
          <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-line pt-6">
            <div>
              <dt className="text-xs font-semibold text-ink-3">Vai faltar</dt>
              <dd className="mt-1 font-figures text-2xl font-bold text-ink">2 produtos</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-3">Parado</dt>
              <dd className="mt-1 font-figures text-2xl font-bold text-ink">1 produto</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-3">Comprar</dt>
              <dd className="mt-1 font-figures text-2xl font-bold text-ink">30 peças</dd>
            </div>
          </dl>
        </div>

        <div className="home-frame overflow-hidden rounded-2xl border border-line bg-white shadow-[0_24px_60px_-30px_rgba(14,42,71,0.35)]">
          <div className="flex items-center justify-between gap-3 border-b border-line-2 px-5 py-4">
            <p className="text-sm font-bold text-ink">Avisos de estoque</p>
            <span className="text-xs font-semibold text-ink-3">Atualizado hoje, 9h</span>
          </div>
          <ul className="divide-y divide-line-2">
            {rows.map((r) => (
              <li key={r.sku} className="home-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{r.name}</p>
                  <p className="text-xs text-ink-3">
                    {r.sku} · {r.left} em estoque
                  </p>
                </div>
                <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                  <span className="block h-1.5 overflow-hidden rounded-full bg-line-2">
                    <span className={`home-bar block h-full rounded-full ${bar[r.tone]}`} style={{ width: `${r.tone === "stuck" ? 100 : Math.min(100, (r.days / 30) * 100)}%` }} />
                  </span>
                  <span className={`mt-1.5 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-bold ${tone[r.tone]}`}>{r.note}</span>
                </div>
                <span className={`row-start-1 justify-self-end rounded-lg border px-3 py-1.5 text-xs font-bold sm:col-start-3 ${r.tone === "ok" ? "border-line-2 text-ink-3" : "border-line text-ink"}`}>{r.action}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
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

function Integrations() {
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
    <section id="integracoes" aria-labelledby="integra-title" className="home-screen scroll-mt-16 bg-white">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16`}>
        <div>
          <h2 id="integra-title" className="home-h2">
            Conecta com a plataforma da sua loja.
          </h2>
          <p className="home-lead">Ligue a loja virtual uma vez e o Jett traz os produtos, as vendas antigas, o custo, o frete e as devoluções. Vendeu no balcão, o estoque da loja virtual baixa também.</p>
          <ul className="mt-8 flex flex-wrap gap-2" aria-label="Plataformas">
            {PLATFORMS.map((p) => (
              <li key={p.name} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm font-bold text-ink">
                {p.icon && <img src={p.icon} alt="" width={p.w} height={p.h} className="h-5 w-auto" />}
                {p.name}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative rounded-3xl border border-line-2 bg-[radial-gradient(circle_at_50%_50%,#eef7fd_0%,#f7fafc_55%,#ffffff_100%)] p-4 sm:p-6">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="O Jett no centro, ligado a Nuvemshop, Shopify, Tray, Loja Integrada, WooCommerce, VTEX e API própria">
            {nodes.map((n, i) => {
              const d = `M${cx},${cy} L${n.x},${n.y}`;
              return (
                <g key={n.name}>
                  <path d={d} stroke="#cfe3f1" strokeWidth="1.5" fill="none" />
                  <circle r="3.5" fill="#2e9cde" className="home-pulse">
                    <animateMotion dur={`${2.6 + (i % 3) * 0.45}s`} repeatCount="indefinite" path={d} begin={`${i * 0.35}s`} />
                  </circle>
                  <circle r="3" fill="#0e2a47" className="home-pulse">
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
              <rect width="76" height="76" rx="20" fill="#0e2a47" />
              <rect width="76" height="76" rx="20" fill="none" stroke="#2e9cde" strokeOpacity="0.35" strokeWidth="6" className="home-ring" />
            </g>
          </svg>
          <JettMark className="pointer-events-none absolute left-1/2 top-1/2 h-[9%] w-auto -translate-x-1/2 -translate-y-1/2 text-brand" />
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── preço ───────────────────────── */

function Pricing({ links }: { links: HomeLinks }) {
  const p = PLAN;
  const included = [
    "Equipe sem limite de pessoas",
    "Vendas, pedidos e orçamentos",
    "Clientes e histórico de compras",
    "Avisos de estoque e reposição",
    "Chat no site com IA",
    `${p.aiConversations.toLocaleString("pt-BR")} conversas com IA por mês`,
    "Agentes e laboratório de testes",
    `${p.emails.toLocaleString("pt-BR")} e-mails por mês`,
  ];
  return (
    <section id="preco" aria-labelledby="preco-title" className="home-screen scroll-mt-16 bg-sidebar text-white">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16`}>
        <div>
          <h2 id="preco-title" className="text-[34px] font-bold leading-[1.1] tracking-[-0.02em] sm:text-[44px]">
            Um plano, com tudo dentro.
          </h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-white/75">O preço não muda com o número de produtos, clientes ou pessoas na equipe. Sem taxa de adesão e sem fidelidade.</p>
          <p className="mt-8 flex items-center gap-2 text-sm text-white/70">
            <ShieldCheck className="size-4 text-brand" aria-hidden /> Consentimentos e pedidos de exclusão da LGPD registrados no sistema.
          </p>
        </div>

        <div className="home-card rounded-3xl bg-white p-6 text-ink shadow-[0_30px_80px_-30px_rgba(0,0,0,0.5)] sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line-2 pb-6">
            <div>
              <p className="text-sm font-bold text-brand-700">Plano Jett</p>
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
                <Check className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-ink-3">
            Suporte por e-mail e WhatsApp, em até 1 dia útil.{" "}
            <Link href={links.plans} className="home-link font-bold text-brand-700">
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
  ["Preciso ter loja virtual?", "Não. Dá para cadastrar os produtos por planilha e usar o chat no seu site. Se tiver loja virtual, é só conectar."],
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
      <div className={`${WRAP} flex min-h-[70svh] flex-col items-center justify-center py-20 text-center`}>
        <JettMark className="h-12 w-auto text-brand" />
        <h2 id="fim-title" className="mt-6 max-w-3xl text-[38px] font-bold leading-[1.05] tracking-[-0.025em] text-sidebar sm:text-[56px]">
          Sua loja atendendo, vendendo e repondo no mesmo lugar.
        </h2>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2">Crie a conta em poucos minutos, pague por Pix e convide a equipe assim que o acesso for liberado.</p>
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
    <footer className="bg-sidebar text-white/70">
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
      <p className={`${WRAP} border-t border-white/10 py-5 text-xs text-white/45`}>
        Shopify, WooCommerce, VTEX, Nuvemshop, Tray e Loja Integrada são marcas de seus donos. Vídeos ilustrativos gerados com IA no Higgsfield.
      </p>
    </footer>
  );
}

/* ───────────────────────── estilos da página ───────────────────────── */

const HOME_CSS = `
.home { scroll-behavior: smooth; }
.home-screen { display: flex; align-items: center; min-height: 100svh; padding-block: 6rem; }
@media (max-width: 1023px) { .home-screen { min-height: 0; padding-block: 4.5rem; } }
.home-h2 { font-size: clamp(32px, 4vw, 46px); line-height: 1.08; letter-spacing: -0.022em; font-weight: 700; color: var(--color-sidebar); text-wrap: balance; }
.home-lead { margin-top: 1.25rem; max-width: 34rem; font-size: 17px; line-height: 1.65; color: var(--color-ink-2); text-wrap: pretty; }
.home h1 { text-wrap: balance; }

/* links: sublinhado que se desenha */
.home-link { background-image: linear-gradient(currentColor, currentColor); background-size: 0% 1.5px; background-repeat: no-repeat; background-position: 0 calc(100% - 4px); transition: background-size .25s ease, color .15s ease; }
.home-link:hover { background-size: 100% 1.5px; }

/* cartões e quadros sobem 2px; foto/vídeo aproxima de leve dentro da moldura */
.home-frame, .home-card { transition: transform .25s cubic-bezier(.2,.7,.2,1), box-shadow .25s ease; }
.home-frame:hover, .home-card:hover { transform: translateY(-2px); }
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
.home-dots i { width: 5px; height: 5px; border-radius: 9999px; background: var(--jett-sky); animation: home-dot 1s infinite ease-in-out; }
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

@media (prefers-reduced-motion: reduce) {
  .home { scroll-behavior: auto; }
  .home *, .home *::before, .home *::after { animation: none !important; transition: none !important; }
  .home-pulse { display: none; }
  .home video, .home .home-video-anim { display: none; }
  .home-photo { background: url(/home/loja.jpg) center/cover; aspect-ratio: 4/3; }
  #topo { background: url(/home/ceu.jpg) center/cover; }
}
`;
