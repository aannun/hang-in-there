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
        if (py > 17.6 and side > 5.6) or py > 19.2 or (py > 17.2 and side < (2.6 if py < 18 else 3.2) and py < 18.6):
            g[y][x] = 'B'
        elif py > 16.6 and side > 6.4 and (x+y) & 1:
            g[y][x] = 'B'
# capelli mossi: calotta bassa, piccole onde sul contorno, attaccatura irregolare
waves = [(5.9,11.4),(21.1,11.4),(6.0,9.4),(5.7,7.2),(7.4,5.0),(10.0,3.9),(13.2,3.5),(16.4,3.8),(19.2,4.8),(21.2,7.0),(21.0,9.4)]
for y in range(H):
    for x in range(W):
        px, py = x+.5, y+.5
        cap = ell(px, py, CX, 8.4, 8.6, 4.8) and py < 10.6
        wav = any(ell(px, py, cx, cy, 1.9, 1.7) for cx, cy in waves)
        if cap or wav:
            g[y][x] = 'H'
# buchi e ciocche sull'attaccatura della fronte
for x, y in [(8,10),(11,10),(12,10),(16,10),(19,10),(12,9)]:
    if g[y][x] == 'H': g[y][x] = 'k'
for x, y in [(9,10),(14,10),(15,10),(18,10)]:
    g[y][x] = 'H'
# variazioni di colore: ciocche ondulate più chiare e più scure
for y in range(H):
    for x in range(W):
        if g[y][x] != 'H' or y >= 10: continue
        if (x + 2 * ((y // 2) % 2) + y) % 5 == 0: g[y][x] = 'j'
        elif (x * 3 + y * 2) % 7 == 0: g[y][x] = 'q'
# sopracciglia, naso dritto, bocca
for x, y in [(8,11),(9,11),(10,11),(16,11),(17,11),(18,11)]: g[y][x] = 'H'
for x, y in [(14,16),(12,17),(14,17)]: g[y][x] = 'K'
for x, y in [(11,19),(12,19),(13,19),(14,19),(15,19)]: g[y][x] = 'm'
for x, y in [(12,20),(13,20),(14,20)]: g[y][x] = 'n'
# barba: un po' di texture
for y in range(H):
    for x in range(W):
        if g[y][x] == 'B' and (x * 5 + y * 3) % 7 == 0: g[y][x] = 'Q'
# niente barba ai lati del labbro inferiore
g[20][11] = 'k'; g[20][15] = 'k'
# occhiali: montatura sottile azzurrina
for x0 in (7, 15):
    for x in range(x0 + 1, x0 + 4):
        g[12][x] = 'G'; g[15][x] = 'G'
    for y in (13, 14):
        g[y][x0] = 'G'; g[y][x0 + 4] = 'G'
for x in (12, 13, 14): g[13][x] = 'G'
g[13][6] = 'G'; g[13][20] = 'G'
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
    pal = dict(o='#1a1210', H='#2b1f1c', j='#4a3630', k='#e8b896', K='#c9926e', r='#e0aa86', B='#8a6650', Q='#735240', q='#1f1614', G='#7fb3d1',
               w='#ffffff', e='#3a2418', m='#5a3028', n='#c47e6c')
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
