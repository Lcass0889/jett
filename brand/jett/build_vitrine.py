"""Vitrine HTML (método logo-generator) das variantes v4 do Jett — sem dependências externas."""
import re, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
SKY='#38A8F5'; NAVY='#0E2A47'
items=[('15-angulo','Ângulo','geometria pura','J feito só de retas a 90° e 45°. A base vira um "certo" invertido: decidido, rápido, sem curva.'),
('16-rastro-pontos','Rastro de pontos','pontos','Pontos percorrem o desenho do J e crescem até a ponta, como um jato deixando rastro.'),
('17-listras','Listras','linhas','O J aparece por linhas horizontais, que lembram as linhas de um cupom e o movimento.'),
('18-mostruario','Mostruário','pontos + forma','A grade de furos do painel de loja, com o J pendurado como um gancho em destaque.'),
('19-volta','Volta','linhas + forma','A ponta do J vira seta: o cliente que volta, a troca resolvida, o ciclo da venda.'),
('20-conexao','Conexão','rede de nós','Três pontos ligados pelo J: a loja, a equipe e o cliente na mesma linha.'),
('21-salto','Salto','camadas','O J está vazado no círculo e sai por cima dele: a loja indo além do balcão.')]
def svg_inline(f,uid,color):
    s=open(f'v4/{f}.svg').read()
    s=re.sub(r'<title>.*?</title>','',s)
    s=re.sub(r'id="(\w+)"',lambda m:f'id="{m.group(1)}-{uid}"',s)
    s=re.sub(r'url\(#(\w+)\)',lambda m:f'url(#{m.group(1)}-{uid})',s)
    s=s.replace('width="256" height="256" color="#000"',f'width="100%" height="100%" style="color:{color}"')
    return s
cards=[]
for i,(f,n,fam,txt) in enumerate(items):
    sizes=''.join(f'<div class="t" style="width:{s}px;height:{s}px;border-radius:{s*.23:.0f}px;padding:{s*.16:.0f}px">{svg_inline(f,f"{i}s{s}","#fff")}</div>' for s in (48,32,16))
    cards.append(f'''<article class="card">
  <div class="pair"><div class="tile blue">{svg_inline(f,f"{i}a","#fff")}</div><div class="tile white">{svg_inline(f,f"{i}b",SKY)}</div></div>
  <div class="sizes">{sizes}<div class="mono">{svg_inline(f,f"{i}c",NAVY)}</div></div>
  <h2><span>{i+15}</span> {n}</h2><p class="fam">{fam}</p><p>{txt}</p>
</article>''')
html=f'''<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Jett — mais logos</title><style>
:root{{--sky:{SKY};--navy:{NAVY};--line:#dfe9f3}}
*{{box-sizing:border-box;margin:0}}body{{font-family:Manrope,-apple-system,"Helvetica Neue",sans-serif;background:#fff;color:#334155;padding:48px 40px 64px}}
header{{max-width:1180px;margin:0 auto 36px}}h1{{color:var(--navy);font-size:30px;font-weight:800;letter-spacing:-.01em}}header p{{margin-top:8px;font-size:15px;max-width:760px;line-height:1.5}}
main{{max-width:1180px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:40px 32px}}
.pair{{display:flex;gap:14px}}.tile{{flex:none;width:160px;height:160px;border-radius:38px;padding:30px;transition:transform .25s cubic-bezier(.2,0,0,1)}}
.card:hover .tile{{transform:translateY(-3px)}}.blue{{background:var(--sky)}}.white{{background:#fff;border:1px solid var(--line)}}
.sizes{{display:flex;align-items:center;gap:14px;margin:14px 0 18px}}.t{{background:var(--sky);flex:none;overflow:hidden}}.mono{{flex:none;width:44px;height:44px;margin-left:12px}}.t>svg,.tile>svg,.mono>svg{{display:block;width:100%;height:100%}}
h2{{color:var(--navy);font-size:18px;font-weight:800}}h2 span{{color:var(--sky);font-variant-numeric:tabular-nums;margin-right:4px}}
.fam{{font-size:12px;font-weight:700;color:#64748b;margin:4px 0 8px}}.card p:last-child{{font-size:14px;line-height:1.5;max-width:330px}}
</style></head><body>
<header><h1>Jett — mais logos</h1><p>Sete caminhos novos, um de cada família do método logo-generator (geometria, pontos, linhas, combinações e rede). Cada um aparece no ícone azul, no fundo branco, em 48, 32 e 16 px e em uma cor só (marinho).</p></header>
<main>{"".join(cards)}</main></body></html>'''
open('vitrine-v4.html','w').write(html)
