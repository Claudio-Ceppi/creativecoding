/* =====================================================================
   fx.js — contesto audio e "tic" del pulsante Sound, e la banda bianca del poster con le parole a onda
   (GOOOOOAL, 3‑2‑1‑GO!, VICTORY!): le lettere entrano da sinistra con un rimbalzo, saltano a onda
   mentre il peso corre da sinistra a destra, poi escono a destra.
   ===================================================================== */
import { G, W0, W1, GRID, clamp, lerp, f2 } from './font.js';
import { Mixer } from './mixer.js';

export const Snd={
  on:false, ctx:null, noise:null,
  init(){ if(this.ctx) return this.ctx; try{ this.ctx=new (window.AudioContext||window.webkitAudioContext)();
      const n=this.ctx.sampleRate*2, b=this.ctx.createBuffer(1,n,this.ctx.sampleRate), d=b.getChannelData(0);
      for(let i=0;i<n;i++) d[i]=Math.random()*2-1; this.noise=b }catch(e){ this.ctx=null } return this.ctx },
  ready(){ if(!this.on) return null; const c=this.init(); if(c&&c.state==='suspended') c.resume(); return c },
  tick(v=.1){ const c=this.ctx; if(!this.on||!c||c.state!=='running') return; const t=c.currentTime;
    const s=c.createBufferSource(); s.buffer=this.noise; const f=c.createBiquadFilter(); f.type='highpass'; f.frequency.value=1800;
    const g=c.createGain(); g.gain.setValueAtTime(v,t); g.gain.exponentialRampToValueAtTime(.001,t+.05);
    s.connect(f); f.connect(g); g.connect(Mixer.bus(c,'fx')); s.start(t); s.stop(t+.06) },
};

const now=()=>performance.now()/1000;
const easeBack=t=>{ const c=1.9; t=clamp(t,0,1); return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2) };
const easeIn=t=>t*t*t, easeIO=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
export const wordDur=t=>1.15+.27*[...t].length;

/* banda bianca dentro un contenitore (posizione assoluta, a tutta sezione) */
export class Band{
  constructor(host){ this.host=host; this.svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); host.appendChild(this.svg); this.busy=false; this.skip=false; this.token=0 }
  stop(){ this.skip=true; this.token++; this.svg.innerHTML=''; this.busy=false }
  async play(words,{from,inset,sub}={}){
    const tok=++this.token; this.busy=true; this.skip=false;
    const r=this.host.getBoundingClientRect(), W=r.width, H=r.height, u=W<960?W/390:Math.min(W,1920)/1440, M=inset!=null?inset:28*u;
    this.svg.setAttribute('viewBox',`0 0 ${f2(W)} ${f2(H)}`); this.svg.setAttribute('width',W); this.svg.setAttribute('height',H);
    const T={x:M,y:H*.2,w:W-2*M,h:H*.6}, F=from?{x:from.left-r.left,y:from.top-r.top,w:from.width,h:from.height}:{x:W/2-40*u,y:H/2-30*u,w:80*u,h:60*u};
    this.svg.innerHTML='<rect fill="#fff"/><g class="w"></g>'; const rect=this.svg.firstChild, gw=this.svg.lastChild;
    const setR=k=>{ const e=easeIO(k); rect.setAttribute('x',f2(lerp(F.x,T.x,e))); rect.setAttribute('y',f2(lerp(F.y,T.y,e))); rect.setAttribute('width',f2(lerp(F.w,T.w,e))); rect.setAttribute('height',f2(lerp(F.h,T.h,e))) };
    const anim=(dur,fn)=>new Promise(res=>{ const t0=now(); const f=()=>{ if(tok!==this.token) return res(false); const k=clamp((now()-t0)/dur,0,1); fn(k,now()-t0); if(k>=1||this.skip) res(true); else requestAnimationFrame(f) }; f() });
    await anim(.5,k=>setR(k)); if(tok!==this.token) return;
    for(const w of words){ if(this.skip||tok!==this.token) break; if(w.on) w.on(); await this.word(gw,T,u,w.t,w.d||wordDur(w.t),w.sub||sub,tok) }
    gw.innerHTML=''; if(tok!==this.token) return;
    await anim(.5,k=>setR(1-k)); if(tok===this.token){ this.svg.innerHTML=''; this.busy=false }
  }
  word(g,T,u,text,dur,sub,tok){
    return new Promise(res=>{
      const P=22*u*1.4, I={x:T.x+P,y:T.y+P,w:T.w-2*P,h:T.h-2*P};
      const size=Math.min(I.h*.56/.7, I.w/([...text].length*.64)), cap=size*.7, adv=size*.64, sc=size/1000;
      const subH=sub?17*u*1.6:0, capTop=I.y+(I.h-cap)/2-subH*.6, base=capTop+cap;
      const chars=[...text], N=chars.length, totalW=N*adv, x0=I.x+(I.w-totalW)/2, lw=Math.max(1,1.5*u);
      let html=`<line x1="${I.x}" x2="${I.x+I.w}" y1="${f2(capTop)}" y2="${f2(capTop)}" stroke="${GRID}" stroke-width="${lw}"/><line x1="${I.x}" x2="${I.x+I.w}" y1="${f2(base)}" y2="${f2(base)}" stroke="${GRID}" stroke-width="${lw}"/>`;
      html+=chars.map((c,i)=>`<line id="a${i}" stroke="${GRID}" stroke-width="${lw}"/><line id="b${i}" stroke="${GRID}" stroke-width="${lw}"/><path id="p${i}" fill="#000"/>`).join('');
      if(sub) html+=`<text x="${f2(T.x+T.w/2)}" y="${f2(base+cap*.1+17*u*1.9)}" font-size="${f2(17*u*1.35+4)}" text-anchor="middle" fill="#000">${sub}</text>`;
      g.innerHTML=html;
      const els=chars.map((c,i)=>({p:g.querySelector('#p'+i),a:g.querySelector('#a'+i),b:g.querySelector('#b'+i)}));
      const t0=now();
      const fr=()=>{
        if(tok!==this.token) return res();
        const t=now()-t0; if(t>=dur||this.skip){ res(); return }
        chars.forEach((c,i)=>{ const E=els[i];
          if(c===' '){ E.p.setAttribute('d',''); return }
          const e=easeBack((t-i*.06)/.38), wv=W0+(W1-W0)*(.5+.5*Math.sin(2*Math.PI*.75*t-i*.55));
          const hop=t>.45?Math.max(0,Math.sin(2*Math.PI*1.05*t-i*.6))*cap*.07:0;
          const ex=easeIn(clamp((t-(dur-.6)-(N-1-i)*.04)/.45,0,1))*(I.w*1.15);
          const gl=G.get(c,wv); if(!gl||e<=0){ E.p.setAttribute('d',''); return }
          const s=sc*e, ox=x0+i*adv+adv*(1-e)/2+ex, b=base-hop;
          E.p.setAttribute('d',G.d(gl,ox,b,s));
          const l=ox+gl.minX*s, rr=ox+gl.maxX*s, vis=ex<I.w*.02;
          for(const [L,x] of [[E.a,l],[E.b,rr]]){ L.setAttribute('x1',f2(x)); L.setAttribute('x2',f2(x)); L.setAttribute('y1',f2(I.y)); L.setAttribute('y2',f2(I.y+I.h)); L.setAttribute('opacity',vis?1:0) } });
        requestAnimationFrame(fr);
      };
      fr();
    });
  }
}
