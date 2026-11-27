# Jett — guia rápido da marca

## Ideia
**Símbolo "Rastro":** dois J paralelos, como o rastro de quem resolve rápido. A loja anda, o sistema acompanha.
**Logotipo "jett":** letras desenhadas à mão no espírito da Manrope; os dois **t** dividem a mesma travessa.

## Arquivos (`kit/`)
| Arquivo | Quando usar |
|---|---|
| `jett-horizontal.svg` | Padrão em fundo branco ou claro (símbolo azul + "jett" marinho) |
| `jett-horizontal-branco.svg` | Sobre o Azul Jett ou fotos escuras (tudo branco) |
| `jett-horizontal-escuro.svg` | Sobre o marinho / menu escuro (símbolo azul + "jett" branco) |
| `jett-horizontal-preto.svg` | Impressão em uma cor |
| `jett-empilhado.svg` | Espaços quadrados, perfil de rede social |
| `jett-simbolo.svg` / `-preto` | Só o símbolo, a partir de 24 px |
| `jett-simbolo-pequeno.svg` | Abaixo de 24 px (traço mais grosso, vão maior) |
| `jett-icone-app.svg` | Ícone do app: símbolo branco no quadrado Azul Jett |
| `web/` | favicon.ico, favicon.svg, ícones 16–512 px, apple-touch-icon, manifest e `head-snippet.html` |

## Cores
| Nome | HEX | Uso |
|---|---|---|
| Azul Jett | `#38A8F5` | Símbolo, ícone, destaques e áreas de cor |
| Azul forte | `#0B6BCB` | Botões, links e textos em azul (contraste 5,3:1 no branco) |
| Marinho | `#0E2A47` | Logotipo, textos, menu escuro |
| Gelo | `#EEF7FF` | Fundos suaves, cartões em destaque |
| Branco | `#FFFFFF` | Fundo principal |

Azul Jett com texto branco ou texto Azul Jett sobre branco ficam com contraste baixo (2,6:1). Use-o como cor de marca e de área, não para texto pequeno.

## Regras
- **Respiro:** em volta do logo, no mínimo duas larguras de linha do J.
- **Tamanho mínimo:** logo completo, 120 px de largura; só o símbolo, 24 px; abaixo disso, a versão pequena.
- **Não usar:** degradê, sombra, contorno, transparência, outras cores, esticar, girar, separar os dois J, nem digitar "jett" com uma fonte qualquer no lugar do logotipo.
- **Textos de apoio:** Manrope (licença OFL, liberada para uso comercial).

## Construção
Tela de 256 × 256. Símbolo com traço 22 e curvas de círculo (raios 64 e 26, centro comum). Versão pequena com traço 30. Logotipo com traço 28.
Os SVG usam traço (stroke). Para gráfica ou corte em vinil, converta os traços em contorno num editor vetorial (Illustrator, Inkscape, Figma: "Outline stroke").

## Antes de registrar
Faça uma busca de marca no INPI (classe 42, software; e 35, gestão comercial) e uma busca reversa de imagem. Nenhuma das skills garante que o nome ou o desenho estejam livres.

## Como foi feito
Skills usadas: **logo-design** (processo, testes em 16 px, uma cor e invertido, exportação), **logo-generator** (seis famílias de símbolo), **svg-logo-designer** (variações de layout), **brand-identity** e **brand** (paleta, regras de uso, guia).
Explorações em `concepts/` e `v2/`; pranchas `seis-caminhos.png` e `marca-jett.png`.
