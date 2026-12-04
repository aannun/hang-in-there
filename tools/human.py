# Genera la testa del personaggio umano (27x24, stesso formato dei gatti).
# uso: python human.py out.js   -> scrive Object.assign(HEADS, {...}) con human, human_L, human_R, human_closed
import sys, copy
W, H, CX = 27, 24, 13.5
def ell(px, py, cx, cy, rx, ry): return ((px-cx)/rx)**2 + ((py-cy)/ry)**2 <= 1
g = [['.']*W for _ in range(H)]
# faccia, orecchie
for y in range(H):
    for x in range(W):
        px, py = x+.5, y+.5
        if ell(px, py, CX, 14.8, 7.9, 8.6): g[y][x] = 'k'
        elif ell(px, py, 5.6, 14.6, 1.6, 2.3) or ell(px, py, 21.4, 14.6, 1.6, 2.3): g[y][x] = 'r'
# ombra della pelle (lato destro e sotto)
for y in range(H):
    for x in range(W):
        if g[y][x] != 'k': continue
        px, py = x+.5, y+.5; nx = (px-CX)/7.9; ny = (py-14.8)/8.6; v = nx*0.85 + ny*0.45
        if v > 0.66: g[y][x] = 'K'
# barba corta piena: guance basse, mento, baffi
for y in range(H):
    for x in range(W):
        if g[y][x] not in 'kK': continue
        px, py = x+.5, y+.5
        side = abs(px-CX)
        if (py > 17.6 and side > 5.6) or py > 19.2 or (py > 17.2 and side < 3.2 and py < 18.6):
            g[y][x] = 'B'
        elif py > 16.6 and side > 6.4 and (x+y) & 1:
            g[y][x] = 'B'
# capelli ricci: calotta + riccioli sul contorno
curls = [(6.2,9.5),(5.4,6.5),(7.5,4.0),(10.5,2.6),(13.5,2.2),(16.5,2.6),(19.5,4.0),(21.6,6.5),(20.8,9.5),
         (9,7.6),(12,8.2),(15,8.2),(18,7.6)]
for y in range(H):
    for x in range(W):
        px, py = x+.5, y+.5
        cap = ell(px, py, CX, 7.2, 8.8, 5.2) and py < 10.2
        cur = any(ell(px, py, cx, cy, 2.4, 2.2) for cx, cy in curls)
        if cap or cur:
            g[y][x] = 'H'
# riccioli: qualche pixel più chiaro per dare texture
for x, y in [(7,4),(8,4),(10,2),(11,2),(13,1),(16,2),(17,2),(19,4),(20,5),(5,6),(21,8),(9,6),(10,6),(13,6),(14,6),(17,6),(18,6),(6,9),(11,8),(15,8)]:
    if g[y][x] == 'H': g[y][x] = 'j'
# sopracciglia, naso, bocca
for x, y in [(8,11),(9,11),(10,11),(16,11),(17,11),(18,11)]: g[y][x] = 'H'
for x, y in [(14,15),(14,16),(13,17)]: g[y][x] = 'K'
for x, y in [(11,19),(12,19),(13,19),(14,19),(15,19)]: g[y][x] = 'm'
base = g
def variant(eyes):
    g = copy.deepcopy(base)
    for x, y, ch in eyes: g[y][x] = ch
    return finish(g)
def finish(g):
    out = [r[:] for r in g]
    for y in range(H):
        for x in range(W):
            if g[y][x] != '.': continue
            for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
                X, Y = x+dx, y+dy
                if 0 <= X < W and 0 <= Y < H and g[Y][X] != '.': out[y][x] = 'o'; break
    return [''.join(r) for r in out]
def eyes(pupil):  # pupil: 0 sinistra, 1 centro, 2 destra
    res = []
    for x0 in (8, 16):
        for i in range(3):
            res.append((x0+i, 13, 'o'))
            res.append((x0+i, 14, 'e' if i == pupil else 'w'))
    return res
heads = {
    'human': variant(eyes(1)), 'human_L': variant(eyes(0)), 'human_R': variant(eyes(2)),
    'human_closed': variant([(x0+i, 14, 'o') for x0 in (8, 16) for i in range(3)]),
}
NL = chr(10)
out = 'Object.assign(HEADS, {' + NL
for k, rows in heads.items():
    out += '  ' + k + ': [' + NL + ''.join("    '" + r + "'," + NL for r in rows) + '  ],' + NL
out += '});' + NL
open(sys.argv[1], 'w', encoding='utf-8').write(out)
if len(sys.argv) > 2:
    from PIL import Image
    pal = dict(o='#1a1210', H='#2b1f1c', j='#4a3630', k='#e8b896', K='#c9926e', r='#e0aa86', B='#7a5646',
               w='#ffffff', e='#3a2418', m='#9a5a4a')
    Z = 12; ks = list(heads)
    im = Image.new('RGB', ((W+2)*Z*len(ks), (H+2)*Z), '#bfe0ec')
    for n, k in enumerate(ks):
        for y, r in enumerate(heads[k]):
            for x, ch in enumerate(r):
                if ch == '.': continue
                c = tuple(int(pal[ch][i:i+2], 16) for i in (1, 3, 5))
                for yy in range(Z):
                    for xx in range(Z): im.putpixel(((n*(W+2)+x+1)*Z+xx, (y+1)*Z+yy), c)
    im.save(sys.argv[2])
