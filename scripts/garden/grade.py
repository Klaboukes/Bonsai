# Brings the pictures of all.mjs to colour and writes them as webp, with the dark shape of every tree: python scripts/garden/grade.py <in-dir> <out-dir> [part of a name]
# Needs numpy and Pillow.
import sys,os,glob,numpy as np
from PIL import Image,ImageFilter
from concurrent.futures import ThreadPoolExecutor
IN,OUT=sys.argv[1:3]; only=sys.argv[3] if len(sys.argv)>3 else ''; os.makedirs(OUT,exist_ok=True)
SAT={'autumn':1.16,'spring':1.2,'summer':1.16,'winter':1.08}; WARM={'autumn':(1.02,1.0,.965),'spring':(1.025,1.0,.975),'summer':(1.02,1.0,.97),'winter':(1.0,1.0,1.005)}
def grade(a,s):
    x=a[...,:3].astype(np.float32)/255; l=(x*[.2126,.7152,.0722]).sum(-1,keepdims=True); x=l+(x-l)*SAT.get(s,1.1); x=np.clip(x*WARM.get(s,(1.01,1,.98)),0,1); k=.38; x=x*(1-k)+k*(x*x*(3-2*x)); x=x**.97
    o=a.copy(); o[...,:3]=np.clip(x*255+.5,0,255); return o
def one(f):
    n=os.path.basename(f)[:-4]; a=np.array(Image.open(f)); s=next((q for q in SAT if q in n),''); sprite=a.shape[0]==a.shape[1]; g=Image.fromarray(grade(a if sprite else a[...,:3],s))
    g.save(f'{OUT}/{n}.webp',quality=82 if sprite else 74,alpha_quality=90,method=5)
    if sprite and 'garden' in n:
        al=a[...,3].astype(np.float32); u=al.shape[1]/760; y=int((665-109)*u); al[y:]=0; X=np.abs(np.arange(al.shape[1])-al.shape[1]/2)>235*u; al[:,X]=0; b=Image.fromarray(al.astype(np.uint8)); ys,xs=np.where(al>40); cx=al.shape[1]//2; w=int(210*u); b=b.crop((cx-w,int((665-590)*u),cx+w,y)); b=b.filter(ImageFilter.GaussianBlur(1.6)); W,H=b.size; b=b.resize((int(180*W/H),180),Image.LANCZOS); m=np.array(b).astype(np.float32); m=np.clip(m*1.35,0,255).astype(np.uint8); z=np.zeros(m.shape+(4,),np.uint8); z[...,3]=m; Image.fromarray(z).save(f'{OUT}/mark-{n.split("-")[0]}-{s}.webp',quality=80,method=5)
with ThreadPoolExecutor(6) as p: list(p.map(one,[f for f in glob.glob(IN+'/*.png') if only in f and not any(q in f for q in ('tool','shade','bare'))]))
for f in glob.glob(IN+'/tool-*.png'):
    if not only or only=='tool': Image.open(f).save(OUT+'/'+os.path.basename(f)[:-4]+'.webp',quality=86,method=5)
if os.path.exists(IN+'/bare.png') and (not only or only=='shade'):
    L=lambda f:np.array(Image.open(f).convert('RGB')).astype(np.float32).mean(-1)
    a=np.clip((1-(L(IN+'/shade.png')/np.maximum(L(IN+'/bare.png'),1))-.012)*1.25,0,.8); h,w=a.shape; e=np.minimum(1,np.minimum(np.arange(w)[None],w-1-np.arange(w)[None])/50)*np.minimum(1,np.minimum(np.arange(h)[:,None],h-1-np.arange(h)[:,None])/30); a*=e
    z=np.zeros((h,w,4),np.uint8); z[...,:3]=(38,42,52); z[...,3]=a*255; Image.fromarray(z).save(OUT+'/shade.webp',quality=70,alpha_quality=85,method=5)
