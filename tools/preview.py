import sys
from PIL import Image
PALS={
 'pepito':dict(o='#2a2230',f='#7c7e87',d='#62646d',h='#9a9ca4',s='#7c7e87',c='#7c7e87',C='#62646d',g='#f1efec',G='#d6d3d0',p='#e3a2a6',I='#8f8a3a',i='#c7c25e',e='#15121a',w='#ffffff',n='#e48f98',N='#b86270',m='#5a4a50'),
 'rosita':dict(o='#20181a',f='#7a6250',d='#5d4a3c',h='#937a66',s='#3f3028',c='#d08a4a',C='#b3733a',g='#f3efe9',G='#d8d2ca',p='#e3a2a6',I='#7d8a3a',i='#b7c25e',e='#15121a',w='#ffffff',n='#e48f98',N='#b86270',m='#5a4a50'),
 'pannino':dict(o='#4a3020',f='#e3bf98',d='#c9a07a',h='#f0d4b4',s='#d2a57c',c='#e3bf98',C='#c9a07a',g='#f6e6d4',G='#e3cdb4',p='#e8a09a',I='#9c6c26',i='#d29a3e',e='#15121a',w='#ffffff',n='#d98a86',N='#a85e5c',m='#7a5040'),
}
rows=open(sys.argv[1]).read().split('\n')
Z=12; w=max(map(len,rows)); h=len(rows)
out=Image.new('RGB',((w+2)*Z*3,(h+2)*Z),'#bfe0ec')
for k,(name,pal) in enumerate(PALS.items()):
    for y,r in enumerate(rows):
        for x,ch in enumerate(r):
            if ch=='.': continue
            c=pal.get(ch,'#ff00ff')
            for yy in range(Z):
                for xx in range(Z):
                    out.putpixel(((k*(w+2)+x+1)*Z+xx,(y+1)*Z+yy),Image.new('RGB',(1,1),c).getpixel((0,0)))
out.save(sys.argv[2])
