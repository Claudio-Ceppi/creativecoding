/* =====================================================================
   replay.js — replay dei gol nel finale della partita (prompt 19), come il riepilogo del poster ma nel campo 3D:
   · durante la partita si tengono in memoria solo i dati (posizioni, rotazioni, strada delle ruote, palline) degli
     ultimi secondi; a ogni gol diventano una clip da "pre" s prima a "post" s dopo
   · se un gol arriva quando la sua clip si sovrappone a quella di prima (minuto extra), le due diventano UNA clip sola,
     così le stesse immagini non si rivedono due volte; il testo dice chi ha segnato (Player A / Player B)
   · dopo le schede del finale si rivedono tutte le clip in ordine di tempo, a metà velocità; il riquadro "Replay 01/03"
     (#replayHud) prende il posto del risultato. La posa della scena è in match.js (poseReplay). Niente motori.
   ===================================================================== */
import { clockAt } from './poster.js';
import { PlayAudio } from './playaudio.js';

// ▼ TEMPI (come CONFIG.replay del poster): s prima e dopo il gol · velocità · pausa sull'ultima immagine di ogni clip
export const REPLAY={pre:2.4, post:.6, speed:.5, tail:.3};

const now=()=>performance.now()/1000;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const pad=n=>String(n).padStart(2,'0');
const $=s=>document.querySelector(s);

export const Replay={
  t:0, buf:[], segs:[], hold:[], cum:{A:[0,0],B:[0,0]},
  playing:false, list:null, i:0, k:0, t0:0,
  /* ---------- registrazione ---------- */
  clear(){ this.stop(); this.segs=[]; this.cut() },                                   // partita nuova
  cut(){ this.buf=[]; this.hold=[]; for(const s of this.segs) s.end=-Infinity },     // il campo ricomincia: niente unioni con prima
  // ogni fotogramma della partita, dopo Game.update e prima di disegnare (R.dl, R.dr = strada delle ruote del fotogramma)
  record(dt,M){
    if(M.state==='off'||(M.state==='playing'&&M.paused)) return;
    this.t+=Math.min(dt,1/20);
    for(const k of ['A','B']){ this.cum[k][0]+=M[k].dl; this.cum[k][1]+=M[k].dr }
    const f={t:this.t, R:['A','B'].map(k=>[M[k].x,M[k].z,M[k].a,this.cum[k][0],this.cum[k][1]]),
      b:M.balls.map((b,i)=>{ const h=this.hold[i]; return h&&this.t<=h.until?[h.x,h.z,1,0]:[b.x,b.z,b.on?1:0,b.lift||0] })};
    this.buf.push(f); while(this.buf[0].t<this.t-REPLAY.pre-.1) this.buf.shift();
    const s=this.segs[this.segs.length-1]; if(s&&f.t<=s.end) s.frames.push(f);
  },
  // al gol (g = voce di Game.goals). b = pallina entrata nel minuto extra: in partita sparisce subito, nel replay resta in porta
  goal(g,M,b){
    const T=this.t, C=REPLAY; if(b) this.hold[M.balls.indexOf(b)]={x:b.x,z:b.z,until:T+C.post};
    let s=this.segs[this.segs.length-1];
    if(s&&T-C.pre<=s.end){ const last=s.frames.length?s.frames[s.frames.length-1].t:-1; for(const f of this.buf) if(f.t>last) s.frames.push(f) }
    else { s={frames:this.buf.filter(f=>f.t>=T-C.pre),goals:[]}; this.segs.push(s) }
    s.goals.push(g); s.end=T+C.post;
  },
  /* ---------- riproduzione ---------- */
  start(M){
    this.list=this.segs.map(s=>({frames:s.frames,goals:s.goals.filter(g=>M.goals.includes(g))})).filter(s=>s.goals.length&&s.frames.length>5);
    if(!this.list.length) return false;
    this.M=M; this.playing=true; this.hud(true); this.go(0); PlayAudio.replay(); return true;
  },
  go(i){
    this.i=i; this.k=0; this.t0=now();
    // prompt 26: "Goal · Player A" / autogol "Own goal · Player B" (26/12/2026, prima "Autogoal"; nella banda OWN GOOOOOAL come nel poster) (autogol = chi l'ha toccata per ultimo, g.og)
    const G=this.list[i].goals, seen=new Set(), who=G.map(g=>g.og?`Own goal · Player ${g.og}`:`Goal · Player ${g.team}`).filter(w=>!seen.has(w)&&seen.add(w)).join(' / ');
    $('#rpTitle').textContent=`Replay ${pad(i+1)}/${pad(this.list.length)}`;
    $('#rpSub').textContent=`${who} · ${clockAt(G[0].t,G[0].d||this.M.duration)}`;
    $('#rpLine').style.width='0';
  },
  stop(){ if(!this.playing) return; this.playing=false; this.list=null; this.hud(false) },
  hud(on){ const top=$('#match .gamehud .top'); if(top) top.classList.toggle('replaying',on) },
  dur(){ const F=this.list[this.i].frames; return (F[F.length-1].t-F[0].t)/REPLAY.speed },
  update(){
    if(!this.playing) return; const el=now()-this.t0, d=this.dur();
    $('#rpLine').style.width=(clamp(el/d,0,1)*100).toFixed(2)+'%';
    if(el>=d+REPLAY.tail){ if(this.i+1<this.list.length) this.go(this.i+1); else this.stop() }
  },
  // posa di adesso (fra due fotogrammi registrati); clip = numero della clip, per non far girare le ruote al cambio
  frame(){
    const F=this.list[this.i].frames, src=F[0].t+Math.min(now()-this.t0,this.dur())*REPLAY.speed;
    while(this.k<F.length-2&&F[this.k+1].t<=src) this.k++;
    const a=F[this.k], c=F[this.k+1], u=clamp((src-a.t)/Math.max(1e-6,c.t-a.t),0,1);
    return { clip:this.i,
      R:a.R.map((p,i)=>{ const q=c.R[i]; return [lerp(p[0],q[0],u),lerp(p[1],q[1],u),turn(p[2],q[2],u),lerp(p[3],q[3],u),lerp(p[4],q[4],u)] }),
      // pallina che compare, sparisce o salta al centro: niente scivolata in mezzo
      b:a.b.map((p,i)=>{ const q=c.b[i]; return p[2]&&q[2]&&Math.hypot(q[0]-p[0],q[1]-p[1])<.05?[lerp(p[0],q[0],u),lerp(p[1],q[1],u),1,lerp(p[3],q[3],u)]:p }) };
  },
};
