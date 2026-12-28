/* =====================================================================
   poster.js — portati dal poster animato (index.html del poster, v51), stesse regole e stesse formule:
   · Score  — pannello bianco del risultato (cifre al peso 89 con le linee che toccano l'inchiostro, diagonali verso
              "Player A/B", totale delle partite vinte, gol con il minuto sotto i nomi)
   · Stage  — la banda bianca: parte dal riquadro del risultato e si allarga fino ai margini (0,5 s, cubica senza rimbalzi)
   · Fx     — parole nella banda: 3‑2‑1‑GO!, GOOOOOAL (+ PLAYER X · minuto), EXTRA TIME, VICTORY! → PLAYER X → WINS! → a : b, DRAW!
              (entrata da sinistra con rimbalzo, salti a onda, schiacciamento all'atterraggio, peso che corre, uscita a
              destra; linee grigie sui bordi veri dell'inchiostro; nastro per le parole più larghe della banda)
   · Show   — finale: Ball possession, Hot zones, Run, Ball tracker, Final score (5 s ciascuna), poi i replay dei gol
   Unità: "unità poster" (poster largo 1440) × K. Il disegno è su un canvas sopra la scena; il risultato è un SVG.
   ===================================================================== */
import { G, GD, clamp, lerp, f2, esc, METRICS } from './font.js';
import { Replay } from './replay.js';
import { FIELD } from './stage3d.js';

export const now=()=>performance.now()/1000;
const ORANGE='#F54128', GRID='#C4C4C4';
const F={adv:.64,cap:.7,wmin:50,wmax:140};                         // Autoscape Straight Var
const CH={micro:9.8,label:15,small:13,run:9.6,bar:22,total:25,va:30,valabel:24,timer:38};
const W8={base:114,score:89,timer:100,goalTimes:114,letters:70};
const CFG={stage:{dur:.5,capFrac:.56,scrollV:1600},goalCelebration:5.2,finale:{card:5,pause:.35,trailReplay:3},heatTau:.03};
const fsz=ch=>ch/F.adv, capOf=ch=>fsz(ch)*F.cap;
const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const easeOutBack=t=>{ const c1=1.5,c3=c1+1; return 1+c3*Math.pow(t-1,3)+c1*Math.pow(t-1,2) };
const lerpRect=(a,b,e)=>({x:lerp(a.x,b.x,e),y:lerp(a.y,b.y,e),w:lerp(a.w,b.w,e),h:lerp(a.h,b.h,e)});
export const pad2=n=>String(Math.floor(n)).padStart(2,'0');

/* ---------- contorni del font: Path2D e bordi dell'inchiostro per carattere e peso ---------- */
const PCACHE=new Map(), ECACHE=new Map();
function gpath(ch,w){ w=Math.round(w); const k=ch+'|'+w; let p=PCACHE.get(k); if(p) return p;
  const g=G.get(ch,w)||G.get(' ',w); p={path:g&&!g.empty?new Path2D(G.d(g,0,0,1)):null,adv:g?g.adv:640,g};
  if(PCACHE.size>3000) PCACHE.clear(); PCACHE.set(k,p); return p }
// punti del contorno vero (quadratiche spezzate in 10), in unità del font, y in su
function gpts(ch,w){ w=Math.round(w); const k=ch+'|'+w; let p=ECACHE.get(k); if(p) return p; const g=G.get(ch,w); p=[];
  if(g&&!g.empty) for(const c of g.C){ for(const s of G.segs(c)){ p.push(s.p0.x,s.p0.y); if(s.q) for(let i=1;i<10;i++){ const t=i/10,u=1-t; p.push(u*u*s.p0.x+2*u*t*s.q.x+t*t*s.p1.x,u*u*s.p0.y+2*u*t*s.q.y+t*t*s.p1.y) } } }
  if(ECACHE.size>3000) ECACHE.clear(); ECACHE.set(k,p); return p }
// bordi sinistro/destro rispetto al centro dell'avanzamento, dopo scale(kx,ky) e rotate(a) (= fxEdges del poster)
function fxEdges(ch,ww,fs,kx,ky,a){ const P=gpts(ch,ww), g=G.get(ch,ww), half=(g?g.adv:640)/2, sc=fs/1000, co=Math.cos(a), si=Math.sin(a); let l=Infinity, r=-Infinity;
  for(let i=0;i<P.length;i+=2){ const x=(P[i]-half)*sc, y=-P[i+1]*sc, X=co*kx*x-si*ky*y; if(X<l) l=X; if(X>r) r=X } return {l,r} }
// inchiostro di una stringa: {left,right,top,bottom} (top = sopra la linea di base, positivo)
export function ink(str,w,size){ let x=0,l=1e9,r=-1e9,t=-1e9,b=1e9; const s=size/1000;
  for(const ch of str){ const g=G.get(ch,w); if(!g){ x+=640; continue } if(!g.empty){ l=Math.min(l,x+g.minX); r=Math.max(r,x+g.maxX); t=Math.max(t,g.maxY); b=Math.min(b,g.minY) } x+=g.adv }
  if(l>r){ l=r=0; t=b=0 } return {left:l*s,right:r*s,top:t*s,bottom:b*s,adv:x*s} }
// testo sul canvas con i contorni veri; a = 'L' | 'R' | 'C' allineato sull'inchiostro (come T/tx nel poster)
export function ctext(ctx,str,x,y,size,w=W8.base,a='L',fill='#000'){
  const ik=ink(str,w,size), x0=a==='L'?x-ik.left:a==='R'?x-ik.right:x-(ik.left+ik.right)/2, s=size/1000; let ox=0;
  ctx.save(); ctx.fillStyle=fill; ctx.translate(x0,y); ctx.scale(s,s);
  for(const ch of str){ const p=gpath(ch,w); if(p.path) ctx.fill(p.path); ctx.translate(p.adv,0); ox+=p.adv }
  ctx.restore(); return ik }
// stessa cosa come SVG (per il pannello del risultato)
function stext(str,x,y,size,w=W8.base,a='L',fill='#000'){
  const ik=ink(str,w,size), x0=a==='L'?x-ik.left:a==='R'?x-ik.right:x-(ik.left+ik.right)/2, s=size/1000; let d='', ox=x0;
  for(const ch of str){ const g=G.get(ch,w); if(g&&!g.empty) d+=G.d(g,ox,y,s); ox+=(g?g.adv:640)*s }
  return {svg:`<path d="${d}" fill="${fill}"/>`,ik,x0} }

/* =====================================================================
   Pannello del risultato (SVG) — Score.render del poster, in un riquadro qualsiasi (scala ks = altezza / 376)
   ===================================================================== */
/* il pannello del risultato (banda bianca del poster) in un riquadro Wb × Hb: ks = scala del testo, PL = margine interno.
   Lo usano la banda in alto e la scheda "Final score", che cresce dalla banda fino a coprire la pagina (come nel poster). */
export function scoreMarkup(M,Wb,Hb,ks,PL,hold,noFrame){
  const LW=Math.max(1,1.5*ks);
    const I={x:PL,y:PL,w:Wb-2*PL,h:Hb-2*PL}, ln=(x1,y1,x2,y2)=>`<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke="${GRID}" stroke-width="${f2(LW)}"/>`;
    const capL=capOf(CH.bar)*ks, yb=Math.round(I.y+I.h/2+capL/2), yt=yb-capL, mid=(yt+yb)/2;
    const fsD=Math.min(244/F.cap,196/F.adv)*ks, base=Math.round(I.y+I.h/2+fsD*F.cap/2+(832-(562+166+fsD/ks*F.cap/2))*ks);
    const tipA=I.x+(8*CH.bar+4)*ks, tipB=I.x+I.w-(8*CH.bar+4)*ks, cx=Wb/2, sc=hold||M.score;
    const out=noFrame?[]:[`<rect x="${f2(I.x)}" y="${f2(I.y)}" width="${f2(I.w)}" height="${f2(I.h)}" fill="none" stroke="${GRID}" stroke-width="${f2(LW)}"/>`];
    const place=(val,c)=>{ const str=String(val), size=fsD*(str.length>1?.5:1), t=stext(str,c,base,size,W8.score,'C'); out.push(t.svg); return {l:t.x0+t.ik.left,r:t.x0+t.ik.right,top:base-t.ik.top} };
    const a=place(sc.A,cx-160*ks), b=place(sc.B,cx+160*ks); place(':',cx);
    out.push(stext(`${M.total.A}:${M.total.B}`,cx,(base+I.y+I.h)/2+capOf(CH.total)*ks/2,fsz(CH.total)*ks,W8.base,'C').svg);
    const top=Math.min(a.top,b.top), y0=I.y, y1=I.y+I.h;
    out.push(ln(a.l,y0,a.l,y1),ln(a.r,y0,a.r,y1),ln(b.l,y0,b.l,y1),ln(b.r,y0,b.r,y1),ln(a.l,top,b.r,top),ln(a.l,base,b.r,base),
      ln(I.x,yt,a.l,yt),ln(I.x,yb,a.l,yb),ln(b.r,yt,I.x+I.w,yt),ln(b.r,yb,I.x+I.w,yb),
      ln(a.l,y0,tipA,mid),ln(a.l,y1,tipA,mid),ln(b.r,y0,tipB,mid),ln(b.r,y1,tipB,mid));
    out.push(stext('Player A',I.x,yb,fsz(CH.bar)*ks,W8.base,'L').svg, stext('Player B',I.x+I.w,yb,fsz(CH.bar)*ks,W8.base,'R').svg);
    // gol: cerchio con il numero e il minuto (al massimo 3 per colonna)
    const rowY=[yb+34*ks,yb+75*ks,yb+116*ks], cS=capOf(CH.label)*ks, fl=fsz(CH.label)*ks, r=17*ks;
    for(const t of ['A','B']){ const list=M.goals.filter(g=>g.team===t&&(!hold||g.n<=hold.seq)).slice(-6);
      list.forEach((g,j)=>{ const i=j%3, col=j<3?0:(17+12+ink(`00'00"`,W8.goalTimes,fl).right/ks+22+17)*ks, y=rowY[i], tm=clockAt(g.t,g.d||M.duration);
        if(y+r>I.y+I.h) return;
        const ccx=t==='A'?I.x+r+col:I.x+I.w-r-col;
        out.push(`<circle cx="${f2(ccx)}" cy="${f2(y)}" r="${f2(r)}" fill="#000"/>`, stext(String(g.n),ccx,y+cS/2,fl,W8.base,'C','#fff').svg,
          stext(tm,t==='A'?ccx+29*ks:ccx-29*ks,y+cS/2,fl,W8.goalTimes,t==='A'?'L':'R').svg) }) }
  return out.join('');
}
export const Score={
  el:null, svg:null, box:null, hold:null, dirty:true, sx:0,
  init(host){ this.el=host; host.innerHTML='<svg><g class="mv"></g></svg><svg class="frame" aria-hidden="true"><path fill="none"/></svg>'; this.svg=host.firstChild; this.mv=this.svg.firstChild; this.fr=host.lastChild },
  // cornice grigia unica attorno al risultato E al tempo sotto (stesso margine interno): un solo blocco
  frame(){ const c=document.getElementById('clock'); if(!this.fr||!this.W) return; const s=this.el.getBoundingClientRect(), k=c&&c.offsetParent?c.getBoundingClientRect():null;
    const ks=this.H/376, PL=22*ks, LW=Math.max(1,1.5*ks), x0=PL, y0=PL, x1=this.W-PL, y1=this.H-PL; let d;
    // rettangolo del risultato chiuso (linea in basso continua sotto i numeri) + box del tempo appeso sotto
    // telefono (prompt 27c): un solo contorno, senza il tratto che chiude la bocca del box del tempo (lì i lati del box coincidono con le linee di "0:0")
    if(k&&k.height){ const tl=k.left-s.left+PL, tr=k.right-s.left-PL, tb=k.bottom-s.top-PL;
      d=matchMedia('(max-width:959px)').matches?`M${f2(x0)} ${f2(y0)}H${f2(x1)}V${f2(y1)}H${f2(tr)}V${f2(tb)}H${f2(tl)}V${f2(y1)}H${f2(x0)}Z`
        :`M${f2(x0)} ${f2(y0)}H${f2(x1)}V${f2(y1)}H${f2(x0)}ZM${f2(tl)} ${f2(y1)}V${f2(tb)}H${f2(tr)}V${f2(y1)}`; this.fr.style.height=(k.bottom-s.top)+'px' }
    else { d=`M${f2(x0)} ${f2(y0)}H${f2(x1)}V${f2(y1)}H${f2(x0)}Z`; this.fr.style.height=this.H+'px' }
    this.fr.setAttribute('viewBox',`0 0 ${f2(this.W)} ${f2(parseFloat(this.fr.style.height))}`); const p=this.fr.firstChild; p.setAttribute('d',d); p.setAttribute('stroke',GRID); p.setAttribute('stroke-width',f2(LW)); p.setAttribute('stroke-linejoin','miter') },
  // prompt 25: risultato un po' più grande (--ss) nello spazio liberato dal box del tempo più basso: risultato + tempo alti
  // esattamente come prima (bordo basso del tempo fermo → area del campo invariata); telefono: già a tutta larghezza → 1
  fit(){ const top=this.el.parentNode, c=document.getElementById('clock'); if(!top||!c) return;
    top.style.setProperty('--ss','1'); const H0=this.el.getBoundingClientRect().width*376/1384, fm=parseFloat(getComputedStyle(c).fontSize)||17,
      u=Math.min(innerWidth,1920)/1440, c0=Math.max(26,30*u), cap=METRICS.cap/1000,
      fs=document.documentElement.classList.contains('fs')?(52+8-28)*u:0,   // schermo intero (prompt 25 b): anche lo spazio del menu (--head-h + --LBL − --M)
      s=matchMedia('(max-width:959px)').matches||!H0?1:Math.max(1,(H0+c0+fs)/(H0*(1+44/376)+cap*fm));
    top.style.setProperty('--ss',s.toFixed(4)); top.style.setProperty('--spl',(22*s*H0/376).toFixed(2)+'px') },
  layout(){ if(!this.el) return; this.fit(); const r=this.el.getBoundingClientRect(); this.W=r.width; this.H=r.height; this.svg.setAttribute('viewBox',`0 0 ${f2(this.W)} ${f2(this.H)}`); this.dirty=true },
  rect(){ return this.el.getBoundingClientRect() },
  render(M){
    if(!this.dirty) { this.mv.setAttribute('transform',`translate(${f2(this.sx)} 0)`); return } this.dirty=false;
    if(!this.W) return; this.mv.innerHTML=scoreMarkup(M,this.W,this.H,this.H/376,22*this.H/376,this.hold,true); this.frame(); this.mv.setAttribute('transform',`translate(${f2(this.sx)} 0)`);
  },
};
export const clockAt=(t,dur=90)=>{ const s=Math.ceil(Math.max(0,dur-t)-1e-6); return `${pad2(s/60)}'${pad2(s%60)}"` };
export const clockBar=(t,dur=90)=>{ const s=Math.ceil(Math.max(0,dur-t)-1e-6); return `${pad2(s/60)}:${pad2(s%60)}` };

/* =====================================================================
   Banda bianca + parole + schede: un canvas grande quanto la sezione
   ===================================================================== */
export const Band={
  cv:null, ctx:null, host:null, K:1, M:28, top:0, dpr:1,
  init(host,cv){ this.host=host; this.cv=cv; this.ctx=cv.getContext('2d'); this.layout() },
  layout(){ const r=this.host.getBoundingClientRect(); this.W=r.width; this.H=r.height; this.dpr=Math.min(2,devicePixelRatio||1);
    this.cv.width=Math.round(this.W*this.dpr); this.cv.height=Math.round(this.H*this.dpr); this.cv.style.width=this.W+'px'; this.cv.style.height=this.H+'px';
    this.K=this.W<960?this.W/760:Math.min(this.W,1920)/1440; this.M=this.W<960?14*this.W/390:28*this.K;
    const hd=document.getElementById('head'); this.top=hd&&!hd.offsetHeight?this.M:(hd?hd.offsetHeight:52*this.K)+(this.W<960?6:8)*this.K },   // menu nascosto (schermo intero, prompt 09c): dal margine
  // area piena: dai margini della sezione, sotto il menu
  full(){ const M=this.M; return {x:M,y:this.top,w:this.W-2*M,h:this.H-this.top-M} },
  inner(){ const f=this.full(), PL=22*this.K; return {x:f.x+PL,y:f.y+PL,w:f.w-2*PL,h:f.h-2*PL} },
};
export const Stage={
  on:false, dir:0, t0:0, from:null,
  scoreRect(){ const h=Band.host.getBoundingClientRect(), r=Score.el&&Score.el.offsetParent?Score.rect():null;
    return r&&r.width?{x:r.left-h.left,y:r.top-h.top,w:r.width,h:r.height}:{x:Band.W*.3,y:Band.top,w:Band.W*.4,h:Band.H*.14} },
  open(from){ const p=this.progress(); this.from=from||this.scoreRect(); this.on=true; this.dir=1; this.t0=now()-p*CFG.stage.dur },
  close(){ if(!this.on||this.dir<0) return; const p=this.progress(); this.dir=-1; this.t0=now()-(1-p)*CFG.stage.dur },
  closeAt(tAbs){ if(!this.on||this.dir<0) return; if(this.progress()<1||tAbs<=now()){ this.close(); return } this.dir=-1; this.t0=tAbs },
  hide(){ this.on=false; this.dir=0 },
  progress(){ if(!this.on) return 0; const p=clamp((now()-this.t0)/CFG.stage.dur,0,1); return this.dir>0?p:1-p },
  visE(){ return this.on?ease(this.progress()):0 },
  rect(){ return lerpRect(this.from||this.scoreRect(),Band.full(),this.visE()) },
  update(){ if(this.on&&this.dir<0&&now()-this.t0>=CFG.stage.dur) this.hide() },
};

export const Fx={
  mode:null, t0:0, until:0, items:null, closeAt:Infinity, closed:false, sub:null, slide:null, count:0, M:null,
  geom(word){ const I=Band.inner(), n=[...word].length, fs=I.h*CFG.stage.capFrac/F.cap, cw=fs*F.adv/.97, Wd=n*cw; return {I,n,fs,cw,Wd,scroll:Math.max(0,Wd-I.w)} },
  timing(g,D){ const stIn=.0625, inDur=.42, stOut=.05, outDur=.34, sc=g.scroll>0;
    const nv=Math.min(g.n,Math.ceil(g.I.w/g.cw)+(sc?1:0)), tA=sc?stIn*(Math.min(g.n,Math.ceil(g.I.w/g.cw))-1)+inDur+.1:0;
    const outS=D-outDur-stOut*((sc?nv:g.n)-1), tB=sc?Math.max(tA,outS-.05):0; return {stIn,inDur,stOut,outDur,outS,tA,tB} },
  dur(word,base){ const g=this.geom(word); if(!(g.scroll>0)) return base; const t=this.timing(g,0);
    return Math.max(base,t.tA+.05+(t.outDur+t.stOut*(Math.min(g.n,Math.ceil(g.I.w/g.cw)+1)-1))+g.scroll/(CFG.stage.scrollV*Band.K)) },
  begin(mode,dur){ if(Score.hold){ Score.hold=null; Score.dirty=true } this.mode=mode; this.t0=now(); this.until=this.t0+dur; this.closeAt=Infinity; this.closed=false; this.sub=null },
  stop(){ this.mode=null; this.items=null; this.sub=null; if(Score.hold){ Score.hold=null; Score.dirty=true } Score.sx=0 },
  // prompt 28c: autogol (g.og, lo stesso del replay) → "OWN GOOOOOAL" al posto di "GOOOOOAL" (26/12/2026 come nel poster, prima AUTOGOOOOOAL), stessa animazione; più lunga → il nastro scorre di più nello stesso tempo
  goal(M,team,from){ const C=CFG.goalCelebration; this.begin('goal',C); let own=false;
    if(M){ Score.hold={A:M.score.A-(team==='A'?1:0),B:M.score.B-(team==='B'?1:0),seq:M.seq-1}; Score.dirty=true;
      const g=M.goals[M.goals.length-1]; own=!!(g&&g.og); this.sub=g?`PLAYER ${team} · ${clockAt(g.t,g.d||M.duration)}`:null }
    this.closeAt=C-.55-CFG.stage.dur; this.items=[{w:own?'OWN GOOOOOAL':'GOOOOOAL',s:.3,d:C-.9}]; this.slide={out:.45,inS:this.closeAt}; Stage.open(from) },
  // pareggio a fine tempo: "EXTRA TIME" con la stessa banda e le stesse animazioni di GOOOOOAL (senza riga sotto; il risultato esce e rientra uguale)
  extra(){ const C=CFG.goalCelebration; this.begin('extra',C);
    this.closeAt=C-.55-CFG.stage.dur; this.items=[{w:'EXTRA TIME',s:.3,d:C-.9}]; this.slide={out:.45,inS:this.closeAt}; Stage.open() },
  countdown(n=3){ this.count=n; const dGo=this.dur('GO!',.95); this.begin('count',n+dGo+.45); this.goAt=n+dGo;   // goAt: banda bianca chiusa del tutto (si chiude in CFG.stage.dur da closeAt)
    this.closeAt=n+dGo-CFG.stage.dur; this.items=[...Array.from({length:n},(_,i)=>({w:String(n-i),s:i,d:1})),{w:'GO!',s:n,d:dGo}];
    this.slide={out:.3,inS:this.closeAt}; Stage.open() },
  countDone(){ return this.mode!=='count'||now()-this.t0>=this.goAt },   // fischio, tempo e robot partono solo a banda chiusa (prompt 32)
  victory(M,win){ const w=win?['VICTORY!',`PLAYER ${win}`,'WINS!',`${M.score.A} : ${M.score.B}`]:['DRAW!',`${M.score.A} : ${M.score.B}`,'WELL','PLAYED!'];
    let s=.4; const items=w.map(x=>{ const d=this.dur(x,2.5), it={w:x,s,d}; s+=d; return it });
    this.begin('victory',s); this.items=items; Score.hold=null; Score.dirty=true; this.closeAt=s; this.slide={out:.45,inS:Infinity}; Stage.open() },
  update(){
    if(!this.mode) return; const t=now(), el=t-this.t0;
    if(t>this.until){ this.stop(); Score.dirty=true; return }
    if(!this.closed&&el>=this.closeAt-.3){ this.closed=true; Stage.closeAt(this.t0+this.closeAt) }
    const Wr=(Score.W||600)+40, S2=this.slide; let sx=0;
    if(el<S2.out){ const p=el/S2.out; sx=p*p*p*Wr } else if(el<S2.inS) sx=Wr;
    else { if(Score.hold){ Score.hold=null; Score.dirty=true } const p=clamp((el-S2.inS)/.5,0,1); sx=-Math.pow(1-p,3)*Wr }
    Score.sx=sx;
  },
  // disegno delle parole (formule del worker FxW del poster)
  draw(ctx){
    if(!this.mode||!this.items||!Stage.on) return; const el=now()-this.t0, tot=this.until-this.t0, K=Band.K, LW=Math.max(1,1.5*K);
    this.items.forEach((it,k)=>{ const end=k+1<this.items.length?this.items[k+1].s:tot, lt=el-it.s, L=end-it.s; if(lt<0||lt>L) return;
      const gm=this.geom(it.w), {I,n,fs,cw,Wd}=gm, sc=gm.scroll>0, D=it.d, chars=[...it.w];
      const ox0=sc?I.x:I.x+(I.w-Wd)/2, ox1=sc?I.x+I.w-Wd:ox0, cap=fs*F.cap, base=Math.round(I.y+I.h/2+cap/2);
      const {stIn,inDur,stOut,outDur,outS,tA,tB}=this.timing(gm,D);
      // linee della parola: cornice + Cap height + Baseline
      ctx.fillStyle=GRID; const e2=LW/2;
      ctx.fillRect(I.x-e2,I.y,LW,I.h); ctx.fillRect(I.x+I.w-e2,I.y,LW,I.h);
      for(const y of [I.y,I.y+I.h,base-cap,base]) ctx.fillRect(I.x-e2,y-e2,I.w+LW,LW);
      // riga sotto (gol: chi ha segnato e il minuto) fra la linea di base e il fondo, con le sue due linee
      // (come nel poster: prima TUTTE le linee grigie, poi sopra tutti i testi neri → le linee non passano mai sopra le lettere)
      let subTxt=null;
      if(this.sub&&this.mode==='goal'){ const a=(n-1)*stIn+inDur, b=outS; if(lt>=a&&lt<b){ const ch=CH.bar*2*K, cs=capOf(ch), y=Math.round((base+I.y+I.h)/2+cs/2);
          ctx.fillStyle=GRID; ctx.fillRect(I.x,y-cs-e2,I.w,LW); ctx.fillRect(I.x,y-e2,I.w,LW); subTxt=()=>ctextIn(ctx,this.sub,I.x+I.w/2,y,fsz(ch)) } }
      if(lt>D){ if(subTxt) subTxt(); return }
      const u=clamp((lt-tA)/Math.max(1e-3,tB-tA),0,1), ox=ox0+(ox1-ox0)*(1-Math.cos(Math.PI*u))/2;
      const hopMax=Math.min(34*K*Math.sqrt(I.h/(332*K)),fs*.11), run=I.w+cw*1.3;
      ctx.save(); ctx.beginPath(); ctx.rect(I.x-e2,-1e5,I.w+LW,2e5); ctx.clip(); const glyphs=[];
      chars.forEach((c,i)=>{ if(c===' ') return; const cx=ox+(i+.5)*cw;
        const p=clamp((lt-i*stIn)/inDur,0,1), q=clamp((lt-outS-(n-1-i)*stOut)/outDur,0,1); if(p<=0||q>=1) return;
        if(q>0&&ox1+(i+1)*cw<I.x-cw*.1) return;
        const ein=1-Math.pow(1-p,4), pop=easeOutBack(p), dx=-(1-ein)*cw*.55+q*q*q*run, rot=-14*(1-p)+10*q*q;
        const live=clamp((lt-(i*stIn+inDur))/.25,0,1)*(1-clamp((lt-(outS-.2))/.2,0,1));
        const hop=Math.max(0,Math.sin(lt*7-i*.6)), dy=-hop*hopMax*live;
        const ph=((lt*7-i*.6)%(2*Math.PI)+2*Math.PI)%(2*Math.PI), gr=ph-Math.PI, sq=gr>0&&gr<.45*Math.PI?Math.sin(gr/.45):0;
        const land=p>.7&&p<1?Math.sin((p-.7)/.3*Math.PI)*.14:0, sy=1-sq*.12*live-land;
        const ww=Math.round(lerp(F.wmin,F.wmax,(1+Math.cos(i*.8-lt*5))/2)), kx=(2-sy)*Math.max(.05,pop), ky=sy*Math.max(.05,pop), a=rot*Math.PI/180;
        const gp=gpath(c,ww), s=fs/1000;
        glyphs.push([gp,cx+dx,base+dy,a,kx*s,ky*s]);
        const ed=fxEdges(c,ww,fs,kx,ky,a);
        if(ed.r>ed.l){ ctx.fillStyle=GRID; ctx.fillRect(cx+dx+ed.l-LW,I.y,LW,I.h); ctx.fillRect(cx+dx+ed.r,I.y,LW,I.h) } });
      ctx.restore();
      if(subTxt) subTxt();
      ctx.save(); ctx.beginPath(); ctx.rect(I.x-e2,-1e5,I.w+LW,2e5); ctx.clip(); ctx.fillStyle='#000';
      for(const [gp,x,y,a,sx,sy] of glyphs){ if(!gp.path) continue; ctx.save(); ctx.translate(x,y); ctx.rotate(a); ctx.scale(sx,sy); ctx.translate(-gp.adv/2,0); ctx.fill(gp.path); ctx.restore() }
      ctx.restore();
    });
  },
};
function ctextIn(ctx,str,x,y,size){ ctext(ctx,str,x,y,size,W8.base,'C') }

/* =====================================================================
   FINALE: schede (Show del poster). M = la partita (game.js) con poss, buckets, heat, avg/dist/wall, trailAll, goals
   ===================================================================== */
export const Show={
  phase:null, i:-1, next:0, t0:0, prep:null, M:null, onDone:null,
  cards:[{title:'Ball possession',k:'poss'},{title:'Hot zones',k:'heat'},{title:'Run',k:'run'},{title:'Ball tracker',k:'trail'},{title:'Final score',k:'score'}],
  start(M,win,onDone){ this.M=M; this.onDone=onDone; this.phase='victory'; this.i=-1; Fx.victory(M,win) },
  stop(){ this.phase=null; this.i=-1; Replay.stop() },
  goCard(i){ this.i=i; this.phase='card'; this.t0=now(); this.prep=this.cards[i].k==='heat'?{A:heatCanvas(this.M,'A'),B:heatCanvas(this.M,'B')}:null; Stage.open() },
  skip(){ if(!this.phase) return; Fx.stop(); Stage.hide(); Replay.stop(); this.done() },
  done(){ this.phase=null; Stage.hide(); this.onDone&&this.onDone() },
  update(){ if(!this.phase) return; const t=now(), el=t-this.t0, C=CFG.finale, D=CFG.stage.dur;
    if(this.phase==='victory'){ if(Fx.mode!=='victory'){ Stage.close(); this.phase='gap'; this.t0=t; this.next=0 } return }
    if(this.phase==='gap'){ if(el>=D+C.pause){ if(this.next<this.cards.length) this.goCard(this.next); else if(Replay.start(this.M)){ this.phase='replay'; Stage.hide() } else this.done() } return }
    // dopo le schede: i replay dei gol (replay.js); finiti quelli la partita è chiusa come sempre
    if(this.phase==='replay'){ Replay.update(); if(!Replay.playing) this.done(); return }
    if(this.phase==='card'){ if(el>=C.card-D&&Stage.dir>0) Stage.closeAt(this.t0+C.card-D); if(el>=C.card||!Stage.on){ this.phase='gap'; this.t0=t; this.next=this.i+1 } } },
  draw(ctx){ if(this.phase!=='card'||!Stage.on) return; const c=this.cards[this.i], e=Stage.visE(), box=Stage.rect(), K=Band.K;
    const u=e>=1&&Stage.dir>0?Math.max(0,now()-this.t0-CFG.stage.dur):null;
    // barra nera del titolo che cresce dall'alto con la banda; il titolo compare quando è quasi piena
    const bh=72*K, hb=bh*e, ch=CH.bar*K, cap=capOf(ch), pad=(bh-cap)/2; ctx.fillStyle='#000'; ctx.fillRect(box.x,box.y,box.w,hb);
    const o=clamp((e-.6)/.4,0,1); if(o>0){ ctx.globalAlpha=o; ctext(ctx,c.title,box.x+pad,box.y+bh/2+cap/2,fsz(ch),W8.base,'L','#fff'); ctx.globalAlpha=1 }
    const PL=22*K, p=lerp(0,PL,e), I={x:box.x+p,y:box.y+hb+p,w:box.w-2*p,h:box.h-hb-2*p}; if(I.w<10||I.h<10) return;
    if(c.k==='score'){ this.scoreCard(box,hb,e); return }
    ctx.save(); ctx.beginPath(); ctx.rect(box.x,box.y+hb,box.w,box.h-hb); ctx.clip();
    try{ this['c_'+c.k](ctx,I,e,u) }catch(err){ console.warn('[finale]',c.title,err) } ctx.restore() },
  // FINAL SCORE come nel poster (cardScore = scorePanel(inner(box,e,PL), lerp(1,1.8,e))): è la banda del risultato stessa che
  // si allarga dal suo posto fino a coprire la pagina, con il contenuto che cresce insieme (testi ×1 → ×1,8)
  scoreCard(box,hb,e){ const sv=this.card||(this.card=document.getElementById('cardSvg')); if(!sv) return; const ks0=(Score.H||110)/376;
    // parte dalla grandezza del risultato (più piccolo dal prompt 09 b) e arriva alla stessa di prima: 1,8 × il risultato largo 4 colonne (6 sul telefono)
    const fw=Band.full().w, ksE=(Band.W<960?fw:(fw+16*Band.K)/3-16*Band.K)/1384, PL=22*lerp(ks0,ksE,e);
    const C={x:box.x,y:box.y+hb,w:box.w,h:box.h-hb}; if(C.w<10||C.h<10){ sv.style.display='none'; return }
    const key=[C.x,C.y,C.w,C.h].map(v=>Math.round(v)).join(',')+'|'+this.M.score.A+':'+this.M.score.B;
    sv.style.display='block'; if(key===this.cardKey) return; this.cardKey=key;
    Object.assign(sv.style,{left:C.x+'px',top:C.y+'px',width:C.w+'px',height:C.h+'px'}); sv.setAttribute('viewBox',`0 0 ${f2(C.w)} ${f2(C.h)}`);
    sv.innerHTML=scoreMarkup(this.M,C.w,C.h,lerp(ks0,1.8*ksE,e),PL,null) },
  c_poss(ctx,C,e){ const M=this.M, K=Band.K, k=lerp(1,2.4,e)*K, tot=M.poss.A+M.poss.B, pa=tot?Math.round(100*M.poss.A/tot):50;
    const PAD=11*k, OV=10*k, GAP=11*k, ch=CH.label*k, fl=fsz(ch), capS=capOf(ch), lw=Math.max(1,lerp(1.5,2.25,e)*K), aw=lerp(2,3,e)*K;
    const yA=C.y+PAD+OV, yB=C.y+C.h-PAD-OV, yM=(yA+yB)/2, iA=ink('A',W8.base,fl), x0=C.x+PAD+(iA.right-iA.left)+GAP, ax=x0+GAP;
    const i100=ink('100%',W8.base,fl), pctX=C.x+C.w-PAD-(i100.right-i100.left), tip=pctX-GAP, x1=tip-16*k;
    ctext(ctx,'A',C.x+PAD,yA+capS/2,fl); ctext(ctx,'B',C.x+PAD,yB+capS/2,fl);
    ctx.strokeStyle='#000'; ctx.lineWidth=lw; ctx.beginPath(); for(const y of [yA,yM,yB]){ ctx.moveTo(x0,y); ctx.lineTo(tip,y) } ctx.moveTo(ax,yA-OV); ctx.lineTo(ax,yB+OV); ctx.stroke();
    ctx.lineWidth=aw; ctx.beginPath(); for(const y of [yA,yM,yB]){ ctx.moveTo(tip-8*k,y-7*k); ctx.lineTo(tip,y); ctx.lineTo(tip-8*k,y+7*k) } ctx.stroke();
    const lv={A:yA,N:yM,B:yB}, pts=[[ax,yM]], NB=M.buckets.length, cur=Math.min(NB-1,Math.floor(M.elapsed/M.duration*NB));
    for(let i=0;i<=cur;i++){ const bk=M.buckets[i], st=bk.A>=bk.B&&bk.A>=bk.N?'A':bk.B>=bk.N?'B':'N'; pts.push([i<cur?ax+(i+.5)/NB*(x1-ax):ax+clamp(M.elapsed/M.duration,0,1)*(x1-ax),lv[st]]) }
    ctx.strokeStyle=ORANGE; ctx.lineWidth=lerp(4,10,e)*K; ctx.lineJoin='miter'; ctx.beginPath(); pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1])); ctx.stroke();
    ctext(ctx,pa+'%',C.x+C.w-PAD,yA+capS/2,fl,W8.base,'R'); ctext(ctx,(100-pa)+'%',C.x+C.w-PAD,yB+capS/2,fl,W8.base,'R') },
  c_heat(ctx,C,e){ const PL=22*Band.K, s=Math.floor(Math.min((C.w-PL)/2,C.h)), x=C.x+(C.w-(2*s+PL))/2, y=C.y+(C.h-s)/2;
    for(const [t,bx] of [['A',x],['B',x+s+PL]]){ fieldBox(ctx,bx,y,s,s); if(this.prep&&this.prep[t]) ctx.drawImage(this.prep[t],bx,y,s,s);
      const ik=ink(t,W8.letters,100), kk=(s/2)/((ik.top-ik.bottom)||70); ctext(ctx,t,bx+s/2,y+s/2+(ik.top*kk)/2,100*kk,W8.letters,'C') } },
  c_run(ctx,C,e){ const M=this.M, K=Band.K, k=lerp(1,5,e)*K*.55, half=C.h/2, ch=CH.label*k, cH=capOf(ch), r=CH.run*k*1.4, step=18*k*1.3;
    for(const [t,y0] of [['A',C.y],['B',C.y+half]]){ ctext(ctx,t,C.x,y0+(t==='A'?0:22*Band.K)+cH,fsz(ch));
      const v=[Math.round(M.avg[t]||0)+'cm/s',String(M.wall[t]||0),Math.round(M.dist[t]||0)+'cm'];
      [['Avg speed',v[0]],['Distance',v[2]],['Wall hits',v[1]]].forEach((row,i)=>{ const y=y0+half-(t==='A'?22*Band.K:0)-(2-i)*step; ctext(ctx,row[0],C.x,y,fsz(r)); ctext(ctx,row[1],C.x+C.w,y,fsz(r),W8.base,'R') }) }
    ctx.fillStyle=GRID; ctx.fillRect(C.x-22*Band.K*e,C.y+half,C.w+44*Band.K*e,Math.max(1,1.5*Band.K)) },
  c_trail(ctx,C,e,u){ const M=this.M, s=Math.min(C.w,C.h), x=C.x+(C.w-s)/2, y=C.y+(C.h-s)/2, k=lerp(1,2.6,e)*Band.K, pad=4.5*k; fieldBox(ctx,x,y,s,s);
    const map=trailMap(s,Math.max(1,1.5*Band.K)/2+3.5*k/2), mx=v=>x+v[0], my=v=>y+v[1], all=[{x:.5,y:.5},...M.trailAll].map(map); let pts=all;
    if(u!=null){ const q=clamp((u-.3)/CFG.finale.trailReplay,0,1), f=q*(all.length-1), i=Math.floor(f), a=all[i], b=all[Math.min(i+1,all.length-1)], fr=f-i;
      pts=all.slice(0,i+1); if(fr>0) pts.push([lerp(a[0],b[0],fr),lerp(a[1],b[1],fr)]) }
    if(pts.length>1){ ctx.strokeStyle=ORANGE; ctx.lineWidth=3.5*k; ctx.lineJoin='round'; ctx.lineCap='round'; ctx.beginPath(); pts.forEach((p,i)=>i?ctx.lineTo(mx(p),my(p)):ctx.moveTo(mx(p),my(p))); ctx.stroke() }
    const d=pts[pts.length-1]||[s/2,s/2]; ctx.fillStyle='#000'; ctx.beginPath(); ctx.arc(mx(d),my(d),4.5*k,0,7); ctx.fill() },
  c_score(ctx,C,e){ const M=this.M, K=Band.K, ks=C.h/376, PL=22*ks; ctx.strokeStyle=GRID; ctx.lineWidth=Math.max(1,1.5*K); ctx.strokeRect(C.x,C.y,C.w,C.h);
    const cx=C.x+C.w/2, fsD=Math.min(244/F.cap,196/F.adv)*ks, base=C.y+C.h/2+fsD*F.cap/2;
    ctext(ctx,String(M.score.A),cx-160*ks,base,fsD,W8.score,'C'); ctext(ctx,':',cx,base,fsD,W8.score,'C'); ctext(ctx,String(M.score.B),cx+160*ks,base,fsD,W8.score,'C');
    const yb=C.y+C.h/2+capOf(CH.bar)*ks/2; ctext(ctx,'Player A',C.x+PL,yb,fsz(CH.bar)*ks); ctext(ctx,'Player B',C.x+C.w-PL,yb,fsz(CH.bar)*ks,W8.base,'R');
    ctext(ctx,`${M.total.A}:${M.total.B}`,cx,(base+C.y+C.h)/2+capOf(CH.total)*ks/2,fsz(CH.total)*ks,W8.base,'C') },
};
// riquadro del campo come nelle schede del poster: cornice, griglia 4×4 e angoli smussati
const CUT=(293.82-127.16)/(1573.63-127.16);
function fieldBox(ctx,x,y,w,h){ const LW=Math.max(1,1.5*Band.K); ctx.fillStyle='#fff'; ctx.fillRect(x,y,w,h); ctx.strokeStyle=GRID; ctx.lineWidth=LW; ctx.strokeRect(x,y,w,h); ctx.beginPath();
  for(let j=1;j<4;j++){ ctx.moveTo(x+w*j/4,y); ctx.lineTo(x+w*j/4,y+h); ctx.moveTo(x,y+h*j/4); ctx.lineTo(x+w,y+h*j/4) }
  const a=w*CUT, b=h*CUT; ctx.moveTo(x+a,y); ctx.lineTo(x,y+b); ctx.moveTo(x+w-a,y); ctx.lineTo(x+w,y+b); ctx.moveTo(x,y+h-b); ctx.lineTo(x+a,y+h); ctx.moveTo(x+w,y+h-b); ctx.lineTo(x+w-a,y+h); ctx.stroke() }
// Ball tracker: il centro della palla arriva al massimo a un raggio dalla sponda (ottagono rientrato di TR_R); quell'ottagono va sull'ottagono
// rientrato di e px dentro la cornice (e = metà linea grigia + metà tratto arancio), triangolo per triangolo dal centro: palla contro la sponda
// = tratto che tocca il bordo interno, anche sugli smussi degli angoli. Palla dentro la porta = sul bordo. Restituisce [x,y] in px dal riquadro.
const TR_R=FIELD.ballR/(FIELD.lineR-FIELD.lineL);
const octo=(c,r,S)=>[[c,r],[S-c,r],[S-r,c],[S-r,S-c],[S-c,S-r],[c,S-r],[r,S-c],[r,c]];
function trailMap(s,e){ const A=octo(CUT+TR_R*(Math.SQRT2-1),TR_R,1), B=octo(CUT*s+e*(Math.SQRT2-1),e,s), h=s/2;
  return p=>{ const px=p.x-.5, py=p.y-.5;
    for(let i=0;i<8;i++){ const a=A[i], c=A[(i+1)%8], ax=a[0]-.5, ay=a[1]-.5, cx=c[0]-.5, cy=c[1]-.5, D=ax*cy-ay*cx, al=(px*cy-py*cx)/D, be=(ax*py-ay*px)/D;
      if(al<-1e-9||be<-1e-9) continue; const b=B[i], d=B[(i+1)%8];
      return [clamp(h+al*(b[0]-h)+be*(d[0]-h),e,s-e),clamp(h+al*(b[1]-h)+be*(d[1]-h),e,s-e)] }
    return [h,h] } }
// mappa di calore (come heatURL del poster: 40 × 40, sfocatura binomiale, 1 − e^(−v/τ))
function heatCanvas(M,who){ const N=40, src=M.heat[who], k=[1,4,6,4,1]; let a=Float32Array.from(src), b=new Float32Array(N*N);
  for(let pass=0;pass<2;pass++){ for(let y=0;y<N;y++)for(let x=0;x<N;x++){let s=0,w=0;for(let j=-2;j<=2;j++){const xx=x+j;if(xx<0||xx>=N)continue;s+=a[y*N+xx]*k[j+2];w+=k[j+2]}b[y*N+x]=s/w}
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){let s=0,w=0;for(let j=-2;j<=2;j++){const yy=y+j;if(yy<0||yy>=N)continue;s+=b[yy*N+x]*k[j+2];w+=k[j+2]}a[y*N+x]=s/w} }
  const off=document.createElement('canvas'); off.width=off.height=N; const oc=off.getContext('2d'), id=oc.createImageData(N,N);
  for(let i=0;i<N*N;i++){ const v=1-Math.exp(-a[i]/CFG.heatTau); id.data[i*4]=245; id.data[i*4+1]=65; id.data[i*4+2]=40; id.data[i*4+3]=Math.round(clamp(v,0,1)*255) }
  oc.putImageData(id,0,0); const cv=document.createElement('canvas'); cv.width=cv.height=400; const c=cv.getContext('2d'); c.imageSmoothingQuality='high'; c.filter='blur(6px)'; c.drawImage(off,0,0,400,400); return cv }

/* ---------- ciclo: banda + parole + schede su un canvas ---------- */
export function drawBand(){
  const ctx=Band.ctx; if(!ctx) return; Stage.update(); Fx.update(); Show.update();
  // la tela della banda si pulisce solo se c'è qualcosa da togliere: vuota resta ferma (niente ricomposizione a ogni fotogramma)
  if(!Stage.on){ underBand(null); if(Band.dirty){ ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,Band.cv.width,Band.cv.height); Band.dirty=false } hideCard(); return }
  ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,Band.cv.width,Band.cv.height); Band.dirty=true;
  ctx.setTransform(Band.dpr,0,0,Band.dpr,0,0); const r=Stage.rect(), x=Math.round(r.x), y=Math.round(r.y);
  underBand({x,y,w:Math.round(r.x+r.w)-x,h:Math.round(r.y+r.h)-y});
  ctx.fillStyle='#fff'; ctx.fillRect(x,y,Math.round(r.x+r.w)-x,Math.round(r.y+r.h)-y);
  ctx.save(); ctx.beginPath(); ctx.rect(x,y,Math.round(r.x+r.w)-x,Math.round(r.y+r.h)-y); ctx.clip(); Fx.draw(ctx); Show.draw(ctx); ctx.restore();
  hideCard();
}
/* risultato (con la sua cornice) e tempo sotto la banda, come le barre nere del poster (v41): spariscono di colpo
   nell'istante in cui il bianco li tocca e tornano interi solo quando il bianco li ha lasciati (r = bianco disegnato, o null) */
function underBand(r){ const h=r?Band.host.getBoundingClientRect():null;
  for(const el of [Score.el,document.getElementById('clock')]){ if(!el) continue; let hide=false;
    if(r){ const b=el.getBoundingClientRect(), bx=b.left-h.left, by=b.top-h.top; hide=b.width>0&&r.x<bx+b.width&&r.x+r.w>bx&&r.y<by+b.height&&r.y+r.h>by }
    if(el._under!==hide){ el._under=hide; el.style.visibility=hide?'hidden':'' } } }
function hideCard(){ const c=Show.cards[Show.i]; if(!(Show.phase==='card'&&Stage.on&&c&&c.k==='score')){ const sv=Show.card||document.getElementById('cardSvg'); if(sv&&sv.style.display!=='none'){ sv.style.display='none'; Show.cardKey='' } } }
export const POSTER={CH,W8,CFG,F,fsz,capOf};
