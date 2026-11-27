"""Prancha 'mais logos' (v3) do Jett."""
import re, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'v3'))
inner=lambda s: re.sub(r'(?s).*?<svg[^>]*>(?:<title>.*?</title>)?','',s).replace('</svg>','')
SKY='#38A8F5'; NAVY='#0E2A47'
def col(s,fg,bg): return s.replace('#fff','@@BG@@').replace('#000',fg).replace('@@BG@@',bg)
def tile(x,y,size,body,bg,fg,border=None,scale=0.76):
    sc=size/256; b=f' stroke="{border}" stroke-width="{2/sc}"' if border else ''
    return f'<g transform="translate({x} {y}) scale({sc})"><rect width="256" height="256" rx="58" fill="{bg}"{b}/><g transform="translate(128 128) scale({scale}) translate(-128 -128)">{col(body,fg,bg)}</g></g>'
T=lambda x,y,t,s=15,w=600,c='#4b5563': f'<text x="{x}" y="{y}" font-family="Manrope,-apple-system,Helvetica,sans-serif" font-size="{s}" font-weight="{w}" fill="{c}">{t}</text>'
items=[('01-furo','Furo','J vazado num círculo: forte como ícone de app'),
('02-caixa','Caixa','J vazado num bloco: a caixa da loja, firme'),
('03-pingo-adiante','Pingo adiante','o pingo do j vai na frente: um passo adiante'),
('04-jt','jt','j e t presos pela mesma travessa'),
('05-pecas','Peças','haste e bojo separados, como peças que se encaixam'),
('06-etiqueta-inteira','Etiqueta','J vazado numa etiqueta de preço com furo'),
('07-balao','Balão','J vazado num balão de conversa: o atendimento'),
('08-selo','Selo','"jett" num selo redondo: carimbo, adesivo, perfil')]
o=['<rect width="1240" height="1300" fill="#fff"/>',T(48,62,'Jett — nova rodada de logos',28,800,NAVY),T(48,90,'8 caminhos novos em azul claro e branco, testados em 48, 32 e 16 px e em uma cor (marinho). Numeração continua da rodada anterior.',15,500)]
for i,(f,n,idea) in enumerate(items):
    body=inner(open(f+'.svg').read()); x=48+(i%3)*400; y=124+(i//3)*400
    o+= [tile(x,y,170,body,SKY,'#fff'), tile(x+186,y,170,body,'#fff',SKY,'#d6e6f5')]
    for s,dx in [(48,0),(32,60),(16,104)]: o.append(tile(x+dx,y+186,s,body,SKY,'#fff'))
    o.append(f'<g transform="translate({x+140} {y+186}) scale({48/256})">{col(body,NAVY,"#fff")}</g>')
    o+= [T(x,y+272,f'{i+7} · {n}',18,800,NAVY), T(x,y+296,idea,14,500)]
open('../mais-logos.svg','w').write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1240 1260" width="1240" height="1260">'+''.join(o)+'</svg>')
