"""Draw our own Windows application icon at multiple sizes."""
from pathlib import Path
from PIL import Image,ImageDraw

def make():
    im=Image.new('RGBA',(256,256))
    d=ImageDraw.Draw(im)
    d.rounded_rectangle((6,6,250,250),radius=55,fill='#201b3d',outline='#a88afb',width=7)
    d.rounded_rectangle((41,64,215,171),radius=47,fill='#a48aff')
    for x in (60,196):
        d.line((x,110,34 if x==60 else 222,182),fill='#a48aff',width=22)
    d.polygon([(43,94),(24,177),(73,198),(115,151),(149,151),(187,198),(232,177),(213,94)],fill='#a48aff')
    for x in (51,205):
        d.ellipse((x-27,149,x+27,203),fill='#a48aff')
    d.rounded_rectangle((60,109,111,122),radius=5,fill='#211c3c')
    d.rounded_rectangle((79,90,92,141),radius=5,fill='#211c3c')
    d.ellipse((149,114,170,135),fill='#211c3c')
    d.ellipse((174,90,195,111),fill='#fff')
    Path('build').mkdir(exist_ok=True)
    im.save('build/GameExplorer.ico',sizes=[(n,n) for n in (16,24,32,48,64,128,256)])

if __name__=='__main__':
    make()
