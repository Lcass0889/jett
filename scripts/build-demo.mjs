/**
 * Gera a demonstração publicável (página única, sem servidor) em demo/dist/xiters-demo.html.
 * Reúne as telas de src/app/mockup e src/app/mockup-publico, troca next/link e next/navigation
 * por navegação em memória e embute CSS e JS no próprio HTML.
 *
 * Uso: npm run demo:build
 */
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const out = path.join(root, "demo", "dist");
fs.mkdirSync(out, { recursive: true });

// ---------------------------------------------------------------- rotas
const pages = fs
  .globSync("src/app/{mockup,mockup-publico}/**/page.tsx", { cwd: root })
  .map((f) => f.split(path.sep).join("/"))
  .sort();
const routes = pages.map((f, i) => {
  const pattern = f.replace(/^src\/app/, "").replace(/\/page\.tsx$/, "");
  return { i, f, pattern, layout: pattern.startsWith("/mockup-publico") ? "publico" : "mockup" };
});
// estáticas antes das dinâmicas
routes.sort((a, b) => (a.pattern.includes("[") ? 1 : 0) - (b.pattern.includes("[") ? 1 : 0));
const routesModule =
  routes.map((r) => `import P${r.i} from ${JSON.stringify(path.join(root, r.f))};`).join("\n") +
  `\nexport const routes = [${routes.map((r) => `{ pattern: ${JSON.stringify(r.pattern)}, layout: ${JSON.stringify(r.layout)}, Page: P${r.i} }`).join(",\n")}];\n`;

const virtualRoutes = {
  name: "virtual-routes",
  setup(b) {
    b.onResolve({ filter: /^virtual:routes$/ }, () => ({ path: "routes", namespace: "virtual" }));
    b.onLoad({ filter: /.*/, namespace: "virtual" }, () => ({ contents: routesModule, loader: "tsx", resolveDir: root }));
  },
};

// ---------------------------------------------------------------- JS
const js = await build({
  entryPoints: [path.join(root, "demo", "entry.tsx")],
  bundle: true,
  write: false,
  minify: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  jsx: "automatic",
  legalComments: "none",
  tsconfig: path.join(root, "tsconfig.json"),
  alias: {
    "next/link": path.join(root, "demo", "next-link.tsx"),
    "next/navigation": path.join(root, "demo", "next-navigation.ts"),
  },
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.APP_TIMEZONE": '"America/Sao_Paulo"',
  },
  banner: { js: "var process=globalThis.process||{env:{}};" },
  plugins: [virtualRoutes],
  logLevel: "error",
});
let code = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
// vídeos, pôsteres e ícones da página inicial (public/home) vão como arquivos ao lado da página publicada:
// caminho relativo "home/…" em vez de "/home/…"
code = code.replace(/(["'`(])\/home\//g, "$1home/");
fs.cpSync(path.join(root, "public", "home"), path.join(out, "home"), { recursive: true });

// ---------------------------------------------------------------- CSS (Tailwind v4)
const cssFile = path.join(root, "src", "app", "globals.css");
const srcCss = fs
  .readFileSync(cssFile, "utf8")
  .replace(/^@import\s+["']@fontsource[^"']*["'];?\s*$/gm, ""); // fontes vêm do Google Fonts
const css = (await postcss([tailwind({ base: root, optimize: { minify: true } })]).process(srcCss, { from: cssFile })).css.replace(/Manrope Variable/g, "Manrope").replace(/Atkinson Hyperlegible Next Variable/g, "Atkinson Hyperlegible Next");

// ---------------------------------------------------------------- HTML
const html = `<title>Demonstração Jett</title>
<meta name="description" content="Demonstração interativa do Jett: vendas, atendimento com IA, CRM, estoque e e-mail. Dados fictícios.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@200..800&family=Manrope:wght@400..800&display=swap">
<style>${css}
html,body{background:var(--color-canvas);color:var(--color-ink)}
#xiters-demo{min-height:100vh}
</style>
<div id="xiters-demo" data-skin="jett"><p style="padding:24px;font:14px system-ui;color:#555">Carregando a demonstração…</p></div>
<script>${code}</script>
`;
const file = path.join(out, "xiters-demo.html");
fs.writeFileSync(file, html);
console.log(`Gerado ${path.relative(root, file)} — ${(html.length / 1024 / 1024).toFixed(2)} MB, ${routes.length} telas`);
