# uso: python snap.py <out senza estensione> <png> [scala] [x y w h]
import sys, json
from PIL import Image
b = sys.argv[1]; m = json.load(open(b + '.json'))
im = Image.frombytes('RGBA', (m['w'], m['h']), open(b + '.rgba', 'rb').read())
if len(sys.argv) > 7:
    x, y, w, h = map(int, sys.argv[4:8]); im = im.crop((x, y, x + w, y + h))
z = int(sys.argv[3]) if len(sys.argv) > 3 else 3
im.resize((im.width * z, im.height * z), Image.NEAREST).convert('RGB').save(sys.argv[2])
