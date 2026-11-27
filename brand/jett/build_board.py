"""Gera a prancha da marca Jett (marca-jett.svg) a partir dos arquivos do kit."""
import re, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kit'))
inner=lambda s: re.sub(r'(?s).*?<svg[^>]*>(?:<title>.*?</title>)?','',s).replace('</svg>','')
vbox=lambda s: [float(v) for v in re.search(r'viewBox="([^"]+)"',s).group(1).split()]
SKY='#38A8F5'; NAVY='#0E2A47'; DEEP='#0B6BCB'; ICE='#EEF7FF'
def place(f,x,y,w,h,pad=0.08):
    s=open(f).read(); vx,vy,vw,vh=vbox(s); sc=min(w*(1-2*pad)/vw,h*(1-2*pad)/vh)
    ox=x+(w-vw*sc)/2-vx*sc; oy=y+(h-vh*sc)/2-vy*sc
    return f'<g transform="translate({ox:.1f} {oy:.1f}) scale({sc:.4f})">{inner(s)}</g>'
T=lambda x,y,t,s=15,w=600,c='#4b5563': f'<text x="{x}" y="{y}" font-family="Manrope,-apple-system,Helvetica,sans-serif" font-size="{s}" font-weight="{w}" fill="{c}">{t}</text>'
card=lambda x,y,w,h,fill,stroke=None: f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="24" fill="{fill}"'+(f' stroke="{stroke}"' if stroke else '')+'/>'
o=['<rect width="1400" height="1380" fill="#ffffff"/>',T(56,70,'Jett — marca',32,800,NAVY),
   T(56,100,'Símbolo "Rastro": dois J paralelos, o rastro de quem resolve rápido. Logotipo "jett" com os dois t na mesma travessa.',16,500)]
o+= [card(56,130,620,260,'#fff','#e2ebf3'), place('jett-horizontal.svg',56,130,620,260,0.12)]
o+= [card(724,130,620,260,SKY), place('jett-horizontal-branco.svg',724,130,620,260,0.12)]
o+= [card(56,414,620,260,NAVY), place('jett-horizontal-escuro.svg',56,414,620,260,0.12)]
o+= [card(724,414,300,260,ICE), place('jett-empilhado.svg',724,414,300,260,0.1)]
o+= [card(1044,414,300,260,'#f3f4f6'), place('jett-icone-app.svg',1044,404,300,240,0.18), T(1150,652,'Ícone do app',13,700,NAVY)]
o+= [card(56,700,620,120,'#eef1f5'), '<rect x="80" y="726" width="260" height="44" rx="12" fill="#fff"/>', place('jett-icone-app.svg',90,732,32,32,0), T(128,754,'Painel · Jett',15,600,NAVY), T(80,800,'Favicon na aba (versão para tamanho pequeno)',13,600,'#6b7280')]
o.append(card(724,700,620,120,'#fff','#e2ebf3')); x=752
for s in [64,48,32,24,16]:
    o.append(place('jett-icone-app.svg',x,724+(64-s)/2,s,s,0)); x+=s+28
o.append(T(752,808,'64 · 48 · 32 · 24 · 16 px',13,600,'#6b7280'))
o.append(T(56,872,'Cores',18,800,NAVY))
for i,(h,n,u) in enumerate([(SKY,'Azul Jett','símbolo, ícone, destaques'),(DEEP,'Azul forte','botões e links (5,3:1 no branco)'),(NAVY,'Marinho','logotipo, textos, menu escuro'),(ICE,'Gelo','fundos suaves'),('#FFFFFF','Branco','fundo principal')]):
    x=56+i*260; o+= [f'<rect x="{x}" y="890" width="240" height="120" rx="16" fill="{h}" stroke="#e2ebf3"/>',T(x,1036,n,15,800,NAVY),T(x+110,1036,h,13,600),T(x,1056,u,13,500,'#6b7280')]
o.append(T(56,1112,'Uso',18,800,NAVY))
for i,r in enumerate(['Respiro mínimo em volta: a largura de uma linha do J dobrada.','Tamanho mínimo: logo inteiro 120 px; só o símbolo, 24 px (abaixo disso, versão pequena).','No branco: símbolo azul + "jett" marinho. No azul: tudo branco. No marinho: símbolo azul + "jett" branco.','Não usar: degradê, sombra, contorno, outras cores, esticar, girar ou trocar a fonte do "jett".','Texto azul claro em fundo branco não tem contraste: para botões e links use o Azul forte.']):
    o.append(T(56,1144+i*30,'— '+r,15,500))
o+= [T(56,1320,'Construção: traços de 22/256 no símbolo, 28/256 no logotipo; curvas de círculo; versão pequena com traço 30 e vão maior.',13,500,'#6b7280'),
     T(56,1344,'Fonte de apoio para textos: Manrope (licença OFL). O "jett" foi desenhado à mão, não é texto digitado.',13,500,'#6b7280')]
open('../marca-jett.svg','w').write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 1380" width="1400" height="1380">'+''.join(o)+'</svg>')
