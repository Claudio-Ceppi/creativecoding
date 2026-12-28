/* =====================================================================
   online.js — partita online fra due computer in posti diversi (prompt 38).
   · Chi preme "Online" crea la stanza (= la stessa dei QR dei telefoni, stesso broker MQTT di relay.js) ed è il "padrone":
     solo il suo computer calcola la partita (fisica, regole, statistiche) e la manda all'altro.
   · L'amico apre il link d'invito (…/?online=<stanza>&b=<broker>#match): arriva su Play, nella stessa stanza, con gli
     stessi due QR. I telefoni parlano a tutti e due i computer (stato "Connected" su entrambi, fari e display uguali).
   · Padrone → ospite ("down"): "S|{…}" posizioni ~20 volte al secondo, "E|{n,t,d}" eventi (3‑2‑1, gol, fine…).
     L'ospite mostra tutto con ONLINE.delay s di ritardo, interpolando, e fa partire ogni evento quando la sua
     immagine arriva a quel momento (banda del gol e palla in porta insieme).
   · Ospite → padrone ("up"): "K|l,r" tastiera/leve dell'ospite (robot B), "C|btn" (Start/Pause/Skip/Play again), "C|restart" e "C|pause" (Restart, pausa automatica: prompt 27b),
     "C|hello" (chiede lo stato della partita), "H" (ci sono, ogni ONLINE.hb s).
   · Keys / Phones (prompt 27): lo decide il padrone per tutti e due ("v" nelle posizioni; l'ospite chiede con "C|via:keys|phone").
     Keys: il padrone guida A con la tastiera, l'ospite B. Phones: ognuno col suo telefono (un QR: A il padrone, B l'ospite), tastiere ferme.
   ===================================================================== */
import { Remote, CONTROLLER_URL } from './remote.js';

// ▼ VALORI: invii al secondo · ritardo dell'immagine dell'ospite (s) · s senza notizie = l'altro non c'è · battito (s) · tastiera ripetuta ogni (s)
export const ONLINE={rate:20, delay:.12, lost:4, hb:1.5, keyEvery:.2};

const now=()=>performance.now()/1000;
const r4=v=>Math.round(v*1e4)/1e4, r3=v=>Math.round(v*1e3)/1e3, r2=v=>Math.round(v*100)/100;
const lerp=(a,b,t)=>a+(b-a)*t, turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const $=id=>document.getElementById(id);

export const Online={
  role:null, G:null, snaps:[], evq:[], off:null, offs:[], sendT:0, hbT:0, keyT:0, lastKey:'', peerT:-99, peerOn:false, left:false,
  ctl:{A:'',B:''}, ctlS:'', odo:null, copyT:0,
  init(G){ this.G=G; Remote.onMsg=(sub,s)=>this.recv(sub,s); Remote.onAttach=c=>this.sub(c);
    $('invBtn').addEventListener('click',()=>this.invite()) },
  topic(dir){ return Remote.topic('game',dir) },
  sub(c){ if(this.role&&c) c.sub(this.topic(this.role==='host'?'up':'down')) },
  pub(dir,s){ if(Remote.mq) Remote.mq.pub(this.topic(dir),s) },
  clear(){ this.snaps=[]; this.evq=[]; this.off=null; this.offs=[]; this.odo=null; this.peerT=-99; this.peerOn=false; this.left=false; this.lastKey=''; this.ctl={A:'',B:''}; this.ctlS='' },

  /* ---------- entrare e uscire ---------- */
  async host(){ this.role='host'; Remote.quiet=false; this.clear(); this.ui();
    const ok=await Remote.open(); if(this.role!=='host') return; if(ok){ this.sub(Remote.mq); this.event('sync',this.state()) } this.ui() },
  async guest(code,b){ this.role='guest'; Remote.quiet=true; this.clear(); this.ui();
    const ok=await Remote.open({code,b}); if(this.role!=='guest') return; if(ok){ this.sub(Remote.mq); this.hello() } this.ui() },
  stop(){ if(this.role==='host') this.event('off'); this.role=null; Remote.quiet=false; Remote.owner={A:null,B:null}; this.clear(); this.ui() },
  hello(){ if(this.role==='guest') this.pub('up','C|hello') },
  url(){ return new URL(`./?online=${Remote.code}&b=${Remote.b}#match`,CONTROLLER_URL||location.href).href },
  invite(){ if(this.role!=='host'||!Remote.mq) return; const u=this.url(), btn=$('invBtn');
    const done=t=>{ btn.textContent=t; clearTimeout(this.copyT); this.copyT=setTimeout(()=>{ btn.textContent='Copy invite link' },2000) };
    if(navigator.share&&matchMedia('(pointer:coarse)').matches){ navigator.share({url:u}).catch(()=>{}); return }   // telefono/tablet: condividi (WhatsApp…)
    if(navigator.clipboard&&isSecureContext) navigator.clipboard.writeText(u).then(()=>done('Link copied'),()=>prompt('Copy this link',u));
    else prompt('Copy this link',u) },

  /* ---------- riga sotto i QR ---------- */
  ui(){ const box=$('qrInvite'), btn=$('invBtn'), st=$('invSt'); if(!box) return;
    box.hidden=!this.role; if(!this.role) return;
    const conn=!!Remote.mq;
    btn.hidden=this.role!=='host'||!conn;
    let t, ok=false;
    if(!conn) t='Connecting…';
    else if(this.role==='host'){ ok=this.peerOn; t='You are Robot A · '+(ok?'Friend connected':'Send the link to a friend') }
    else { ok=this.peerOn&&!this.left; t='You are Robot B · '+(this.left?'Your friend left the match':ok?'Online with your friend':'Waiting for your friend…') }
    st.textContent=t; box.classList.toggle('ok',ok);
    if(ok!==this.fOn){ this.fOn=ok; setTimeout(()=>this.G.phones()) } },   // prompt 27: l'amico arriva o se ne va → Game ricontrolla quando nascondere il pannello
  friend(){ return !!this.fOn },
  setCtl(t,v){ if(this.ctl[t]===v) return; this.ctl[t]=v; this.G.phones() },

  /* ---------- messaggi in arrivo ---------- */
  recv(sub,s){
    if(this.role==='host'&&sub==='game/up'){ const ty=s[0], d=s.slice(2); this.peerT=now();
      if(ty==='K'){ const [l,r]=d.split(',').map(Number); if(!isFinite(l)||!isFinite(r)) return; const B=this.G.B; B.key=[l,r]; B.keyT=now(); if(l||r) this.setCtl('B','k') }
      else if(ty==='C'){ if(d==='hello') this.event('sync',this.state()); else if(d==='btn') this.G.startBtn(); else if(d==='restart') this.G.restart(true); else if(d==='pause') this.G.pause(); else if(d.startsWith('via:')) this.G.setVia(d.slice(4),true) }   // prompt 27: Keys/Phones chiesto dall'ospite
      if(!this.peerOn){ this.peerOn=true; this.ui() } return }
    if(this.role==='guest'&&sub==='game/down'){ let m; try{ m=JSON.parse(s.slice(2)) }catch(e){ return }
      const T=now(); this.peerT=T; if(!this.peerOn||this.left){ this.peerOn=true; this.left=false; this.ui() }
      // orologio: differenza più piccola (= arrivo più veloce) tra il mio tempo e quello del padrone negli ultimi ~3 s
      this.offs.push(T-m.t); if(this.offs.length>60) this.offs.shift(); this.off=Math.min(...this.offs);
      if(s[0]==='S'){ this.snaps.push(m); if(this.snaps.length>120) this.snaps.shift(); if(m.o) Remote.owner={A:m.o[0]||null,B:m.o[1]||null};
        if(m.c!==this.ctlS){ this.ctlS=m.c; this.ctl={A:m.c[0]==='k'?'k':'',B:m.c[1]==='k'?'k':''}; this.G.phones() }
        const v=m.v?'phone':'keys'; if(v!==this.G.via) this.G.setVia(v,true) }
      else if(s[0]==='E'){ if(m.n==='sync'){ this.evq=[]; this.G.netEvent(m) }
        else if(m.n==='off'){ this.left=true; this.peerOn=false; this.ui() }
        else { this.evq.push(m); if(this.evq.length>100) this.evq.shift() } } } },

  /* ---------- padrone: invii ---------- */
  event(n,d){ if(this.role==='host') this.pub('down','E|'+JSON.stringify({n,t:r3(now()),d})) },
  state(){ const G=this.G; return {st:G.state,sc:{...G.score},goals:G.goals,seq:G.seq,x:G.extra?1:0,dur:G.duration,tot:{...G.total},p:G.paused?1:0,e:r3(G.elapsed)} },
  // statistiche per le schede del finale (le calcola solo il padrone)
  stats(){ const G=this.G, f=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,r3(v)]));
    return {poss:f(G.poss),buckets:G.buckets.map(f),heat:{A:Array.from(G.heat.A,r2),B:Array.from(G.heat.B,r2)},avg:f(G.avg),dist:f(G.dist),wall:{...G.wall},
      trail:G.trailAll.flatMap(p=>[r4(p.x),r4(p.y)])} },
  unstats(d){ const tr=[]; for(let i=0;i+1<d.trail.length;i+=2) tr.push({x:d.trail[i],y:d.trail[i+1]});
    return {poss:d.poss,buckets:d.buckets,heat:{A:Float32Array.from(d.heat.A),B:Float32Array.from(d.heat.B)},avg:d.avg,dist:d.dist,wall:d.wall,trailAll:tr} },

  // prompt 27b: posizioni inviate subito (pausa automatica: anche con la pagina del padrone nascosta, quando i fotogrammi si fermano)
  flush(){ if(this.role!=='host') return; this.sendT=-99; this.update() },

  /* ---------- ogni fotogramma (da Game.update) ---------- */
  update(){ const T=now(), G=this.G;
    if(this.role==='host'){
      const on=T-this.peerT<ONLINE.lost; if(on!==this.peerOn){ this.peerOn=on; this.ui() }
      if(!on&&this.ctl.B) this.setCtl('B','');
      if(!Remote.mq||T-this.sendT<1/ONLINE.rate) return; this.sendT=T;
      const R=k=>{ const r=G[k]; return [r4(r.x),r4(r.z),r3(r.a),r4(r.odo[0]),r4(r.odo[1])] };
      this.pub('down','S|'+JSON.stringify({t:r3(T),A:R('A'),B:R('B'),b:G.balls.map(b=>[r4(b.x),r4(b.z),b.on?1:0,r3(b.lift||0)]),e:r3(G.elapsed),p:G.paused?1:0,
        c:(this.ctl.A||'-')+(this.ctl.B||'-'),v:G.via==='phone'?1:0,o:[Remote.conns.A||'',Remote.conns.B||'']})); return }
    if(this.role!=='guest') return;
    if(this.peerOn&&T-this.peerT>ONLINE.lost){ this.peerOn=false; this.ui() }
    if(T-this.hbT>ONLINE.hb){ this.hbT=T; this.pub('up','H') }
    // tastiera / leve di questo computer → robot B del padrone
    const k=G.localSpeeds().join(','); if(k!==this.lastKey||(k!=='0,0'&&T-this.keyT>ONLINE.keyEvery)){ this.lastKey=k; this.keyT=T; this.pub('up','K|'+k) }
    if(this.off==null) return; const rt=T-this.off-ONLINE.delay;
    while(this.evq.length&&this.evq[0].t<=rt) G.netEvent(this.evq.shift());
    const S=this.snaps; if(!S.length) return; while(S.length>2&&S[1].t<=rt) S.shift();
    const a=S[0], b=S[1]&&rt>a.t?S[1]:a, f=b.t>a.t?Math.min(1,(rt-a.t)/(b.t-a.t)):0;
    ['A','B'].forEach((k,i)=>{ const R=G[k], p=a[k], q=b[k]; R.x=lerp(p[0],q[0],f); R.z=lerp(p[1],q[1],f); R.a=turn(p[2],q[2],f);
      const oL=lerp(p[3],q[3],f), oR=lerp(p[4],q[4],f);
      if(this.odo){ const dl=oL-this.odo[i][0], dr=oR-this.odo[i][1]; if(Math.abs(dl)<.05&&Math.abs(dr)<.05){ R.dl+=dl; R.dr+=dr } }   // ruote: strada fatta dal fotogramma prima
      (this.odo||(this.odo=[[0,0],[0,0]]))[i]=[oL,oR] });
    G.balls.forEach((B,i)=>{ const p=a.b[i], q=b.b[i]; if(!p||!q) return; B.x=lerp(p[0],q[0],f); B.z=lerp(p[1],q[1],f); B.on=!!p[2]; B.lift=lerp(p[3],q[3],f) });
    G.elapsed=Math.abs(b.e-a.e)>1?b.e:lerp(a.e,b.e,f);
    if(!!a.p!==G.paused){ G.paused=!!a.p; G.btn() } },
};
