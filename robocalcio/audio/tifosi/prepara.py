# Prepara i suoni dei tifosi dalle registrazioni CC0 di Freesound (vedi FONTI.md)
import subprocess,sys,os,numpy as np,imageio_ffmpeg as f
FF=f.get_ffmpeg_exe(); SR=48000
# uso: python prepara.py <cartella con gli mp3 di Freesound, nome = ID del suono> audio/tifosi   (serve numpy + imageio-ffmpeg)
SRC=sys.argv[1]; OUT=sys.argv[2]; os.makedirs(OUT,exist_ok=True)
cache={}
def load(i):
  if i not in cache:
    b=subprocess.run([FF,'-v','quiet','-i',f'{SRC}/{i}.mp3','-af','highpass=f=45','-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    cache[i]=np.frombuffer(b,np.float32).reshape(-1,2).copy()
  return cache[i]
def rms_db(x,w=int(.4*SR)):
  n=len(x)//w; r=np.sqrt(np.mean(x[:n*w].reshape(n,w,2)**2,(1,2)))+1e-9; return 20*np.log10(r)
def fade(x,fi,fo):
  x=x.copy(); a=int(fi*SR); b=int(fo*SR)
  if a: x[:a]*=np.sin(np.linspace(0,np.pi/2,a))[:,None]**2
  if b: x[-b:]*=np.cos(np.linspace(0,np.pi/2,b))[:,None]**2
  return x
def norm(x,target,stat):
  d=rms_db(x); lvl=np.percentile(d,90) if stat=='p90' else np.median(d)
  g=10**((target-lvl)/20); pk=np.abs(x).max()*g
  if pk>.89:   # picchi isolati (trombe, petardi): limitatore invece di abbassare tutto
    b=subprocess.run([FF,'-v','error','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-af',f'volume={g:.4f},alimiter=limit=0.89:attack=4:release=80:level=false','-f','f32le','-'],
      input=x.astype(np.float32).tobytes(),capture_output=True,check=True).stdout
    y=np.frombuffer(b,np.float32).reshape(-1,2).copy(); return y[:len(x)], 20*np.log10(g)
  return x*g, 20*np.log10(g)
def save(name,x,info):
  p=f'{OUT}/{name}.mp3'
  subprocess.run([FF,'-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','160k',p],input=x.astype(np.float32).tobytes(),check=True)
  print(f'{name:16s} {len(x)/SR:5.1f}s  {os.path.getsize(p)/1024:5.0f} KB  {info}')
def shot(name,i,t0,t1,fi=.04,fo=2.5,target=-14):
  x=load(i); a=int(t0*SR); b=min(len(x),int(t1*SR)); y=fade(x[a:b],fi,fo); y,g=norm(y,target,'p90'); save(name,y,f'{i} {t0:.2f}-{b/SR:.2f}s g{g:+.1f}dB')
def loop(name,i,t0,L,X=4,target=-20):
  x=load(i); a=int(t0*SR); n=int(L*SR); k=int(X*SR); s=x[a:a+n+k].copy()
  t=np.linspace(0,np.pi/2,k)[:,None]; y=s[:n].copy(); y[:k]=s[:k]*np.sin(t)+s[n:n+k]*np.cos(t)   # giunta a potenza costante
  y,g=norm(y,target,'med'); save(name,y,f'{i} loop {t0}-{t0+L}s (+{X}s giunta) g{g:+.1f}dB')

# sottofondi in loop (50 s esatti)
loop('ambiente','829454',290,50)          # Millerntor, ambiente di partita
loop('attesa','829456',180,50,target=-22) # Millerntor, pubblico più calmo (attesa, pausa, finale)
# gol: esplosione dal primo istante
for n,(t0,t1) in enumerate([(0.45,14.15),(15.0,29.5),(37.75,52),(59.3,67.7)],1): shot(f'gol-{n}','829455',t0,t1,fo=3.5)
shot('gol-5','528799',3.7,18,fo=3.5)       # tifosi allo stadio, reazione al gol
shot('gol-6','241630',0.0,14,fi=.12,fo=3.5) # Città del Messico: "goooool"
# eccitazione (palla vicina alla porta)
for n,(t0,t1) in enumerate([(0.35,5.7),(7.15,13.0),(14.9,20.4),(22.1,29.6),(34.2,42.2),(52.7,60.7)],1): shot(f'eccitazione-{n}','829453',t0,t1,fo=1.8)
# occasione mancata ("ooooh")
for n,(t0,t1) in enumerate([(0.4,7.4),(13.9,20.9),(29.3,36.3),(38.95,44.2),(45.65,49.3),(51.7,58.7)],1): shot(f'occasione-{n}','829452',t0,t1,fo=2)
# autogol: buu e fischi
shot('buu-1','480745',0.3,11,fi=.15,fo=2.5)
shot('buu-2','675058',16.8,25.8,fi=.2,fo=2)
shot('buu-3','480690',0.6,13.2,fi=.15,fo=2)
# festa con fischi (strato sopra il gol) e applausi (fine partita)
shot('festa-1','675058',0.8,16.5,fi=.1,fo=3)
shot('applausi-1','675058',25.8,41.5,fi=.2,fo=3)
shot('applausi-2','829456',0.5,22,fi=.3,fo=4)
# cori (scelti misurando canto e ritmo: tonalità ≥ 1 e/o ritmo ≥ 0,3, vedi FONTI.md)
shot('coro-1','500250',4,22,fi=.8,fo=2.5)       # Cile: tifosi con tamburi
shot('coro-2','733614',0.0,17.9,fi=1,fo=2.5)    # Inter
shot('coro-3','99496',156,180,fi=1,fo=3)        # tifosi che cantano in strada
shot('coro-4','500250',32,48,fi=.8,fo=2.5)      # Cile: tamburi, secondo coro
shot('coro-5','99496',38,56,fi=1,fo=2.5)        # tifosi in strada, altro canto
shot('coro-6','778101',0,22,fi=1,fo=3)          # Napoli, festa scudetto 2023
