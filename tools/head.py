import sys
from PIL import Image
W,H=27,24; CX=13.5
g=[['.']*W for _ in range(H)]
def tri(px,py,a,b,c):
    def s(p,q,r): return (p[0]-r[0])*(q[1]-r[1])-(q[0]-r[0])*(p[1]-r[1])
    p=(px,py); d1=s(p,a,b); d2=s(p,b,c); d3=s(p,c,a)
    return not ((d1<0 or d2<0 or d3<0) and (d1>0 or d2>0 or d3>0))
def ell(px,py,cx,cy,rx,ry): return ((px-cx)/rx)**2+((py-cy)/ry)**2<=1
mir=lambda pts:[(W-x,y) for x,y in pts]
EAR=[(3.2,0.6),(2.2,11.5),(11.8,7.0)]; EARIN=[(4.4,3.6),(4.0,9.6),(9.0,7.6)]
for y in range(H):
    for x in range(W):
        px,py=x+.5,y+.5
        head=ell(px,py,CX,14.7,11.2,8.6) or ell(px,py,CX,17.3,12.4,5.5)
        ear=tri(px,py,*EAR) or tri(px,py,*mir(EAR))
        if head or ear: g[y][x]='f'
        if (tri(px,py,*EARIN) or tri(px,py,*mir(EARIN))): g[y][x]='p'
# shading / highlight
for y in range(H):
    for x in range(W):
        if g[y][x]!='f': continue
        px,py=x+.5,y+.5; chk=(x+y)&1
        nx=(px-CX)/11.5; ny=(py-15)/8.5; v=nx*0.85+ny*0.5
        if v>0.62 or (v>0.5 and chk): g[y][x]='d'
        elif (v<-0.55 and py<14) or (v<-0.45 and py<14 and chk): g[y][x]='h'
# lower face / muzzle
for y in range(H):
    for x in range(W):
        if g[y][x] not in 'fdh': continue
        px,py=x+.5,y+.5
        if ell(px,py,CX,19.6,6.0,3.4) or ell(px,py,11.4,18.4,2.7,1.9) or ell(px,py,15.6,18.4,2.7,1.9):
            g[y][x]='G' if (px>17.6 or (px>16.6 and (x+y)&1) or py>21.6) else 'g'
# forehead M
for x,y in [(11,8),(11,9),(13,7),(13,8),(13,9),(15,8),(15,9),(12,10),(14,10)]:
    if g[y][x] in 'fdh': g[y][x]='s'
# patch region (only some cats use it)
for y in range(H):
    for x in range(W):
        inp=ell(x+.5,y+.5,19.6,8.6,3.6,3.0) or ell(x+.5,y+.5,6.5,17.2,2.0,1.6) or ell(x+.5,y+.5,11.5,7.6,1.4,1.2)
        if g[y][x] in 'fhs' and inp: g[y][x]='c'
        elif g[y][x]=='d' and inp: g[y][x]='C'
# eyes
EL=['.oooo.','oIweIo','oiieio','oiieio','.oooo.']
ER=['.oooo.','oweIIo','oeiiio','oeiiio','.oooo.']
EL=['.oooo.','oIwIeo','oiiieo','oiiieo','.oooo.']
EL=['.oooo.','oIweIo','oiieio','.oiio.','..oo..']
ER=['.oooo.','oIweIo','oiieio','.oiio.','..oo..']
ER=['.oooo.','owIeIo','oiieio','.oiio.','..oo..']
def stamp(pat,x0,y0):
    for j,row in enumerate(pat):
        for i,ch in enumerate(row):
            if ch!='.': g[y0+j][x0+i]=ch
# striscia bianca (blaze) dal muso alla fronte, stretta tra gli occhi: lettera 'b'
for y in range(7,17):
    hw=min(2.0,0.55+(y-7)*0.32) if y<16 else 2.6
    for x in range(W):
        if g[y][x] in 'fdhscC' and abs(x+.5-CX)<=hw: g[y][x]='b'
import copy
base=g
def finish(g):
    # nose + mouth
    for x,y,ch in [(12,16,'n'),(13,16,'n'),(14,16,'n'),(13,17,'N'),(13,18,'m'),(12,19,'m'),(14,19,'m'),(11,18,'m'),(15,18,'m')]:
        g[y][x]=ch
    # outline
    out=[r[:] for r in g]
    for y in range(H):
        for x in range(W):
            if g[y][x]!='.': continue
            for dx,dy in((1,0),(-1,0),(0,1),(0,-1)):
                X,Y=x+dx,y+dy
                if 0<=X<W and 0<=Y<H and g[Y][X] not in '.':
                    out[y][x]='o'; break
    rows=[''.join(r) for r in out]
    return rows
EC=['......','o....o','.oooo.']
def variant(el,er):
    global g
    g=copy.deepcopy(base); stamp(el,5,11); stamp(er,16,11); return finish(g)
# pupilla larga 2 e centrata: guardano dritti verso chi guarda
EYE=['.oooo.','oweeIo','oieeio','.oiio.','..oo..']
openr=variant(EYE,EYE)
# Rosita: occhio destro (per chi guarda) appena socchiuso, angolo interno della palpebra più basso
EYE_SQUINT=['..ooo.','ooeeIo','oweeio','.oiio.','..oo..']
rosita=variant(EYE,EYE_SQUINT)
# Pannino: palpebre un po' abbassate, riflesso mantenuto
EYE_SLEEPY=['......','.oooo.','oweeIo','.oiio.','..oo..']
pannino=variant(EYE_SLEEPY,EYE_SLEEPY)
# Pepito: sguardo furbetto (angolo interno delle palpebre giù) + sorrisetto storto
EYE_SLY_L=['.ooo..','oweeoo','oieeio','.oiio.','..oo..']
EYE_SLY_R=['..ooo.','ooeewo','oieeio','.oiio.','..oo..']
pepito=variant(EYE_SLY_L,EYE_SLY_R)
def setpx(rows,pts):
    rows=[list(r) for r in rows]
    for x,y,ch in pts: rows[y][x]=ch
    return [''.join(r) for r in rows]
# sorrisetto storto (disattivato): pepito=setpx(pepito,[(11,18,'g'),(11,19,'m'),(16,17,'m')])
# sguardo a sinistra / destra (per seguire la farfalla)
EYE_L=['.oooo.','oeewIo','oeeiio','.oiio.','..oo..']
EYE_R=['.oooo.','owIeeo','oiieeo','.oiio.','..oo..']
SQ_L=['..ooo.','ooIIIo','oeewio','.oiio.','..oo..']
SQ_R=['..ooo.','ooIeeo','owieeo','.oiio.','..oo..']
SL_L=['......','.oooo.','oeewIo','.oiio.','..oo..']
SL_R=['......','.oooo.','owIeeo','.oiio.','..oo..']
looks={'normal_L':variant(EYE_L,EYE_L),'normal_R':variant(EYE_R,EYE_R),
       'rosita_L':variant(EYE_L,SQ_L),'rosita_R':variant(EYE_R,SQ_R),
       'pannino_L':variant(SL_L,SL_L),'pannino_R':variant(SL_R,SL_R)}
g=copy.deepcopy(base)
def stampc(pat,x0,y0):
    for j,row in enumerate(pat):
        for i,ch in enumerate(row):
            if ch!='.': g[y0+j][x0+i]=ch
stampc(EC,5,12); stampc(EC,16,12); closedr=finish(g)
top=0
while all(ch=='.' for ch in openr[top]): top+=1
bot=len(openr)
while all(ch=='.' for ch in openr[bot-1]): bot-=1
openr=openr[top:bot]; closedr=closedr[top:bot]; rosita=rosita[top:bot]; pannino=pannino[top:bot]; pepito=pepito[top:bot]
looks={k:v[top:bot] for k,v in looks.items()}
NL=chr(10)
def arr(name,rows): return '  '+name+': ['+NL+''.join("    '"+r+"',"+NL for r in rows)+'  ],'+NL
open(sys.argv[1],'w').write('const HEADS = {'+NL+arr('normal',openr)+arr('pepito',pepito)+arr('rosita',rosita)+arr('pannino',pannino)+''.join(arr(k,v) for k,v in looks.items())+arr('closed',closedr)+'};'+NL)
for n,r in (('head_pepito',pepito),('head',openr),('head_closed',closedr),('head_rosita',rosita),('head_pannino',pannino)):
    open(n+'.txt','w').write(NL.join(r))
print(len(openr[0]),'x',len(openr))
