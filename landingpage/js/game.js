/* =====================================================================
   game.js — la partita (logica): stesse regole e stessi comandi della partita vera, statistiche come il poster.
   · 90 s; gol = centro della palla oltre la linea di porta di 0,01 del campo, dentro la bocca
   · dopo un gol: GOOOOOAL (5,2 s, tempo fermo), poi robot e palla tornano DA SOLI al loro posto e 3‑2‑1‑GO
   · fine: tre fischi, VICTORY! → PLAYER X → WINS! → risultato (o DRAW!), poi le schede del poster, poi "Play again"
   · pareggio a fine tempo: EXTRA TIME (banda come GOOOOOAL), robot al loro posto, 3‑2‑1‑GO, 1 minuto con TRE palline
     (centro + metà campo sopra e sotto); i gol aggiornano solo il risultato, il tempo non si ferma, la pallina entrata
     riappare al centro appena è libero; alla fine VICTORY o DRAW (niente secondo minuto extra)
   · comandi = telecomando ("sinistra,destra" −100…100) con la curva del firmware (CURVA 2, LIMITE 0,5) e lo stop
     di sicurezza dopo 1 s senza comandi; tastiera WASD / frecce; leve sullo schermo del telefono; telefoni via QR
   · la palla non può uscire: contenuta nel perimetro (porte comprese) a ogni sotto-passo
   La scena 3D è in match.js; qui ci sono fisica, regole, statistiche e comandi.
   ===================================================================== */
import { FIELD, WALLS } from './stage3d.js';
import { clamp, lerp } from './font.js';
import { Snd } from './fx.js';
import { PlayAudio } from './playaudio.js';
import { Fx, Show, Score, Stage, clockBar, now } from './poster.js';
import { Remote } from './remote.js';
import { Replay } from './replay.js';
import { Online } from './online.js';

export const RULE={duration:90,extra:60,goalPast:.01,touchCm:1.0,possHold:.6};
// palline al calcio d'inizio: la prima al centro; nel minuto extra altre due sulla linea di metà campo, sopra e sotto, alla stessa distanza dal centro
const BALLS0=[{x:0,z:0},{x:0,z:-.13},{x:0,z:.13}], BALL_E=.9;   // BALL_E: rimbalzo pallina-pallina (restituzione 0,9)
export const QR_HIDE=3;   // Phones: secondi con i due telefoni collegati ("Connected") prima che i QR spariscano e si veda il campo (si guida già, Start riallinea)
const WALL_BOUNCE=1.85;   // rimbalzo della palla sulle sponde: 1 + coefficiente di restituzione (era 1.6 = 0,6; ora 0,85)
const FW=FIELD.half*2, VMAX=.32, TRACK=.07, TAU=.09, NB=45;
const BODY={u0:-.037,u1:.063,v:.0396}, PRONG={u0:.063,u1:.08,v0:.0265,v1:.0325}, BR=FIELD.ballR;
// casualità ripetibile del bot (stessa partita = stesse scelte; le prove nel codice danno sempre lo stesso risultato)
let SEED=20261127; const rnd=()=>{ SEED=(SEED*1664525+1013904223)>>>0; return SEED/4294967296 };
export const KICK={A:{x:-.17,z:0,a:0},B:{x:.17,z:0,a:Math.PI}};

/* ---------- logica del telecomando (stessa matematica di controller/index.html) ---------- */
const DEAD=.08, FULL=.96, MIN_PWR=15, SPIN=.6;
const curvaL=v=>{ const a=Math.abs(v); return a<DEAD?0:Math.sign(v)*Math.min(1,(a-DEAD)/(FULL-DEAD)) };
const expo=(v,k)=>Math.sign(v)*Math.pow(Math.abs(v),k);
const power=v=>Math.abs(v)<.01?0:Math.sign(v)*Math.round(MIN_PWR+(100-MIN_PWR)*Math.min(1,Math.abs(v)));
export function speedsFrom(t,s){ if(t===0) return [power(s*SPIN),power(-s*SPIN)];
  const est=power(t); let q=1-Math.abs(s); if(q<.1) q=0; const int=Math.round(est*q); return s<0?[int,est]:[est,int] }
const keySpeeds=(up,down,left,right)=>{ const t=((up?1:0)-(down?1:0))*.8, s=((right?1:0)-(left?1:0))*(t!==0?.4:1); return speedsFrom(t,s) };
const leverSpeeds=(gas,ste)=>speedsFrom(expo(curvaL(gas),2.2),expo(curvaL(ste),2)*.72);
export function firmware(sx,dx){ sx=clamp(Math.round(sx),-100,100); dx=clamp(Math.round(dx),-100,100); const C=2, LIM=.5;
  if(sx!==dx&&sx*dx>=0){ if(Math.abs(sx)>Math.abs(dx)){ dx=clamp(Math.round(sx-(sx-dx)*C),-100,100); if(dx*sx<0&&Math.abs(dx)>Math.abs(sx)*LIM) dx=-Math.round(sx*LIM) }
    else { sx=clamp(Math.round(dx-(dx-sx)*C),-100,100); if(sx*dx<0&&Math.abs(sx)>Math.abs(dx)*LIM) sx=-Math.round(dx*LIM) } }
  return [sx,dx] }

/* ---------- geometria ---------- */
function local(R,x,z){ const c=Math.cos(R.a), s=Math.sin(R.a), dx=x-R.x, dz=z-R.z; return [dx*c+dz*s, dx*s-dz*c] }
function world(R,u,v){ const c=Math.cos(R.a), s=Math.sin(R.a); return [R.x+u*c+v*s, R.z+u*s-v*c] }
const rectPoly=(R,u0,u1,v0,v1)=>[world(R,u0,v0),world(R,u1,v0),world(R,u1,v1),world(R,u0,v1)];
const bodyPoly=R=>rectPoly(R,BODY.u0,BODY.u1,-BODY.v,BODY.v);
const closestRect=(u,v,u0,u1,v0,v1)=>[clamp(u,u0,u1),clamp(v,v0,v1)];
function sat(A,B){ let best=null, bd=1e9; for(const P of [A,B]) for(let i=0;i<P.length;i++){ const p=P[i], q=P[(i+1)%P.length]; let nx=q[1]-p[1], nz=-(q[0]-p[0]); const L=Math.hypot(nx,nz); nx/=L; nz/=L;
    let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9; for(const v of A){ const d=v[0]*nx+v[1]*nz; a0=Math.min(a0,d); a1=Math.max(a1,d) } for(const v of B){ const d=v[0]*nx+v[1]*nz; b0=Math.min(b0,d); b1=Math.max(b1,d) }
    const o=Math.min(a1,b1)-Math.max(a0,b0); if(o<=0) return null; if(o<bd){ bd=o; best=[nx,nz] } }
  const ca=A.reduce((s,v)=>[s[0]+v[0]/4,s[1]+v[1]/4],[0,0]), cb=B.reduce((s,v)=>[s[0]+v[0]/4,s[1]+v[1]/4],[0,0]);
  if((cb[0]-ca[0])*best[0]+(cb[1]-ca[1])*best[1]>0) best=[-best[0],-best[1]]; return {nx:best[0],nz:best[1],d:bd} }
// muri con la normale verso l'interno (perimetro in senso orario → interno = destra)
const WSEG=WALLS.map(w=>{ const dx=w.x2-w.x1, dz=w.z2-w.z1, L=Math.hypot(dx,dz); return {...w,L,tx:dx/L,tz:dz/L,nx:-dz/L,nz:dx/L} });
const RINGP=WALLS.map(w=>[w.x1,w.z1]);
function inPoly(x,z){ let c=false; for(let i=0,j=RINGP.length-1;i<RINGP.length;j=i++){ const [xi,zi]=RINGP[i],[xj,zj]=RINGP[j]; if(((zi>z)!==(zj>z))&&(x<(xj-xi)*(z-zi)/(zj-zi)+xi)) c=!c } return c }
const fx=x=>(x-FIELD.lineL)/(FIELD.lineR-FIELD.lineL), fy=z=>(z-FIELD.top)/(FIELD.bottom-FIELD.top);

export const Game={
  state:'off', mode:'bot', via:'keys', net:null, paused:false,   // via (prompt 27): 'keys' = tutti con la tastiera, 'phone' = tutti col telefono (mai misti); net: partita online (prompt 38), 'host' = questo computer calcola la partita, 'guest' = la riceve
  keys:{}, levers:{A:{gas:0,ste:0},B:{gas:0,ste:0}}, get lever(){ return this.levers.A }, armed:false,   // leve sullo schermo: A (anche Vs bot e Online), B solo in 2 players
  // modello (anche per le schede del poster)
  score:{A:0,B:0}, total:{A:0,B:0}, goals:[], seq:0, duration:RULE.duration, elapsed:0,
  A:null, B:null, ball:null, balls:null, extra:false,
  init(){ this.A=this.bot('A'); this.B=this.bot('B'); this.balls=BALLS0.map(()=>({x:0,z:0,vx:0,vz:0,on:false,lift:0})); this.ball=this.balls[0]; this.place(); this.resetStats(); this.ui();
    Remote.onCmd=(slot,l,r)=>{ const R=slot==='A'?this.A:this.B; R.remote=[l,r]; R.cmdT=now() };
    Remote.onLight=(slot,cmd,arg)=>{ this.onLight&&this.onLight(slot,cmd,arg) };
    Remote.onDisplay=(slot,cmd,arg)=>{ this.onDisplay&&this.onDisplay(slot,cmd,arg) }; Remote.onStatus=()=>this.phones(); Online.init(this) },
  // QR (prompt 27): con Phones uno per giocatore di questo computer — Vs bot: A; 2 players: A e B; Online: il mio robot (A chi ha creato la stanza, B l'amico)
  slots(){ return this.via!=='phone'?[]:this.mode==='two'?['A','B']:this.mode==='online'?[this.net==='guest'?'B':'A']:['A'] },
  // telefoni collegati o scollegati: con i QR mostrati tutti collegati (e in Online con l'amico arrivato), dopo QR_HIDE s il pannello lascia il posto al campo
  phones(){ clearTimeout(this.qrT); this.qrOff=false;
    const sl=this.slots(); for(const t of ['A','B']){ const e=document.getElementById('qrc'+t); if(e) e.hidden=!sl.includes(t) }
    if(sl.every(t=>Remote.connected(t))&&(this.mode!=='online'||Online.friend())) this.qrT=setTimeout(()=>{ this.qrOff=true; this.btn() },QR_HIDE*1000);
    this.sync(); Online.ui() },
  bot(t){ return {t,x:0,z:0,a:0,vl:0,vr:0,cl:0,cr:0,cmdT:-9,remote:null,key:null,keyT:-9,prev:null,dl:0,dr:0,odo:[0,0],wallT:0,wnx:0,wnz:0,ai:null} },   // odo: strada delle ruote da sempre (online); key: tastiera dell'ospite
  place(){ for(const t of ['A','B']){ Object.assign(this[t],KICK[t],{vl:0,vr:0,prev:null,ai:null}) }
    this.balls.forEach((b,i)=>Object.assign(b,BALLS0[i],{vx:0,vz:0,lift:0,on:i===0||this.extra})) },
  resetStats(){ this.poss={A:0,B:0}; this.buckets=Array.from({length:NB},()=>({A:0,B:0,N:0})); this.heat={A:new Float32Array(1600),B:new Float32Array(1600)};
    this.avg={A:0,B:0}; this.playT=0; this.dist={A:0,B:0}; this.wall={A:0,B:0}; this.trailAll=[]; this.trailT=0; this.holder=null; this.contact={A:-9,B:-9} },

  /* ---------- interfaccia ---------- */
  ui(){
    document.querySelectorAll('#match [data-mode]').forEach(b=>b.addEventListener('click',()=>this.setMode(b.dataset.mode)));
    document.querySelectorAll('#match [data-via]').forEach(b=>b.addEventListener('click',()=>this.setVia(b.dataset.via)));
    document.querySelectorAll('#match [data-view]').forEach(b=>b.addEventListener('click',()=>this.setView(b.dataset.view)));
    document.getElementById('startBtn').addEventListener('click',()=>this.startBtn());
    document.getElementById('restartBtn').addEventListener('click',()=>this.restart());
    addEventListener('keydown',e=>{ if(!this.focus()) return; const k=e.key.length===1?e.key.toLowerCase():e.key;
      if(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(k)) e.preventDefault();
      if(e.repeat) return; this.keys[k]=true; if(k===' ') this.startBtn(); else if(k==='v') this.setView(this.view==='tv'?'top':'tv') });
    addEventListener('keyup',e=>{ const k=e.key.length===1?e.key.toLowerCase():e.key; this.keys[k]=false });
    addEventListener('blur',()=>{ this.keys={}; this.autoPause() });   // prompt 27b: finestra in secondo piano → pausa
    document.addEventListener('visibilitychange',()=>{ if(document.hidden) this.autoPause() });   // altra scheda → pausa
    // leve sullo schermo (prompt 27c: come le levette di controller.html, makeStick): il pallino va dove sta il dito rispetto al centro della pillola,
    // fino in fondo = ±1 (corsa = (lunghezza − spessore)/2), torna al centro lasciando; un dito per leva → le due leve insieme con due dita
    const bind=(el,L,key,axis)=>{ let id=null; const t=el.querySelector('.trk'), k=t.querySelector('i'), travel=()=>Math.abs(t.clientHeight-t.clientWidth)/2;
      const draw=()=>{ const d=L[key]*travel(); k.style.transform=axis==='y'?`translate(-50%, calc(-50% + ${-d}px))`:`translate(calc(-50% + ${d}px), -50%)` };
      const set=e=>{ const r=t.getBoundingClientRect(), tr=Math.max(1,travel()), v=axis==='y'?-(e.clientY-(r.top+r.height/2))/tr:(e.clientX-(r.left+r.width/2))/tr; L[key]=clamp(v,-1,1); draw() };
      el.addEventListener('pointerdown',e=>{ if(id!==null) return; e.preventDefault(); id=e.pointerId; try{ el.setPointerCapture(id) }catch(_){} k.classList.add('drag'); set(e) });
      el.addEventListener('pointermove',e=>{ if(e.pointerId===id) set(e) });
      const end=e=>{ if(e.pointerId!==id) return; id=null; L[key]=0; k.classList.remove('drag'); draw() };
      el.addEventListener('pointerup',end); el.addEventListener('pointercancel',end); el.addEventListener('lostpointercapture',end) };
    document.querySelectorAll('#touchpad .lvset').forEach(g=>{ const L=this.levers[g.dataset.t]; bind(g.querySelector('.gas'),L,'gas','y'); bind(g.querySelector('.ste'),L,'ste','x') });
    this.view=innerWidth<960?'top':'tv'; this.setView(this.view);
  },
  focus(){ return this.state!=='off'&&this.visible },
  // prompt 27b: partita in corso = da Start (robot che tornano al loro posto, 3‑2‑1) al fischio finale; modi e Keyboard/Controller bloccati, Restart attivo
  inMatch(){ return ['reset','countdown','playing','goal','extra'].includes(this.state) },
  // Restart: si torna all'inizio, come prima di Start (0 : 0, tempo, statistiche, robot e palla al loro posto, pulsanti di nuovo liberi); si riparte con Start.
  // Online: l'ospite lo chiede al padrone, che lo manda all'ospite ('new' + 'sync' con lo stato "ready")
  restart(net){ if(!this.inMatch()) return; Snd.init();
    if(this.net==='guest'&&!net){ Online.pub('up','C|restart'); return }
    this.cheerOff(); this.fresh(); this.state='ready'; this.place(); this.sync();
    if(this.net){ Online.event('new'); Online.event('sync',Online.state()) } },
  cheerOff(){ PlayAudio.fade(['gol','festa','coro','eccitazione','occasione','buu'],.5); PlayAudio.chantAt=0 },   // tifosi del gol in corso: sfumano
  // pausa automatica (prompt 27b): uscendo dall'inquadratura agganciata, cambiando scheda o con la finestra in secondo piano. Riprende solo con Resume.
  // Durante 3‑2‑1 / GOOOOOAL / EXTRA TIME la pausa resta in attesa (hold) e la partita parte già in pausa. Online: l'ospite la chiede al padrone
  autoPause(){ if(!this.inMatch()) return;
    if(this.net==='guest'){ Online.pub('up','C|pause'); return }
    this.pause() },
  pause(){ if(!this.inMatch()) return; if(this.state==='playing'){ if(!this.paused){ this.paused=true; this.btn() } } else this.hold=true;
    if(this.net==='host') Online.flush() },   // subito all'ospite, anche con questa pagina nascosta (niente fotogrammi)
  setMode(m){
    if(this.inMatch()) return;
    if(m!=='online'&&this.net){ const g=this.net==='guest'; Online.stop(); this.net=null; if(g){ Remote.close(); this.fresh(); if(this.state!=='off') this.enter() } }   // ospite che esce: partita sua, da capo (e stanza sua)
    if(m==='online'&&!this.net){ this.net='host'; Online.host() }
    this.mode=m; document.querySelectorAll('#match [data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===m));
    this.room(); this.phones() },
  // Keys / Phones (prompt 27). Online: decide chi ha creato la stanza e vale per tutti e due; l'ospite chiede, il padrone cambia e lo manda nelle posizioni
  setVia(v,net){ if(this.inMatch()&&!(net&&this.net==='guest')) return; if(this.net==='guest'&&!net){ Online.pub('up','C|via:'+v); return }
    this.via=v==='phone'?'phone':'keys'; document.querySelectorAll('#match [data-via]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.via===this.via));
    this.room(); this.phones() },
  // stanza dei telefoni: aperta con Phones; con Keys chiusa (i telefoni non comandano più), tranne in Online dove serve alla partita
  room(){ if(this.net) return; if(this.via==='phone') Remote.open(); else if(Remote.opened) Remote.close() },
  // link d'invito (main.js): questa pagina entra nella stanza di un altro computer
  join(code,b){ if(this.net) Online.stop(); this.net='guest'; this.mode='online'; document.querySelectorAll('#match [data-mode]').forEach(e=>e.setAttribute('aria-pressed',e.dataset.mode==='online'));
    Online.guest(code,b); this.phones() },
  setView(v){ this.view=v; document.querySelectorAll('#match [data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===v)) },
  sync(){ const ph=innerWidth<960;
    // leve visibili sul telefono con Keyboard (prompt 27 b); 2 players: due gruppi, A a sinistra e B a destra, con la lettera davanti
    const tp=document.getElementById('touchpad'), two=this.mode==='two', lv=ph&&this.via!=='phone'&&this.state!=='off';
    if(tp.hidden!==!lv&&!lv) for(const t of ['A','B']) Object.assign(this.levers[t],{gas:0,ste:0});
    tp.hidden=!lv; if(lv) document.getElementById('match').classList.remove('fs-idle');   // a schermo intero i comandi tornano su con le leve
    tp.querySelectorAll('.lvset').forEach(g=>{ g.hidden=g.dataset.t==='B'&&!two;
      g.querySelector('.gas b').textContent=(two?g.dataset.t+' · ':'')+'Drive'; g.querySelector('.ste b').textContent=(two?g.dataset.t+' · ':'')+'Steer' });
    const AR='<b class="kar">← ↑ → ↓</b>';   // frecce: Autoscape non le ha → font di riserva in grassetto, asta spessa come W A S D (prompt 33)
    const k=document.getElementById('keys'); if(k) k.innerHTML=this.via==='phone'?'':this.mode==='two'?'A  W A S D   ·   B  '+AR:ph?'':'W A S D  /  '+AR;
    this.btn() },
  btn(){ const s=this.state, b=document.getElementById('startTxt');
    const lock=this.inMatch(); document.querySelectorAll('#match [data-mode],#match [data-via]').forEach(e=>{ e.disabled=lock }); document.getElementById('restartBtn').disabled=!lock;   // prompt 27b
    b.textContent=s==='over'?'Play again':s==='playing'?(this.paused?'Resume':'Pause'):s==='ready'?'Start':s==='ended'||s==='finale'?'Skip':'…';
    document.getElementById('match').classList.toggle('playing',s==='playing'&&!this.paused);
    // Phones: i due QR grandi e centrati solo prima di cominciare (e a fine partita); durante il gioco spariscono
    // prima di cominciare, con i due telefoni collegati da QR_HIDE s (qrOff), si vede il campo e si provano i robot
    // anche a fine partita (over) i QR tornano solo se un telefono non è collegato
    // Online con Keys: pannello senza QR, solo la riga dell'invito, finché l'amico non arriva
    document.getElementById('qrPanel').hidden=!((this.via==='phone'||this.mode==='online')&&(s==='ready'||s==='over')&&!this.qrOff) },
  startBtn(){ if(this.state==='off') return; Snd.init();
    if(this.net==='guest'){ Online.pub('up','C|btn'); return }   // online: il pulsante dell'ospite lo preme il padrone
    if(this.state==='ready') this.glide();
    else if(this.state==='playing'){ this.paused=!this.paused; this.btn() }
    else if(this.state==='finale'||this.state==='ended'){ Show.skip(); this.net&&Online.event('skip') }
    else if(this.state==='over') this.newMatch() },
  // pronto a giocare (chiamato da match.js alla fine della trasformazione del campo)
  enter(){ this.state='ready'; this.hold=false; this.place(); Replay.cut(); this.sync(); Online.hello() },   // ospite: chiede subito com'è la partita
  leave(){ this.state='off'; Fx.stop(); Show.stop(); Stage.hide(); this.sync() },
  newMatch(){ this.fresh(); this.net&&Online.event('new'); this.glide() },
  fresh(){ Show.stop(); Replay.clear(); Fx.stop(); Stage.hide(); this.score={A:0,B:0}; this.goals=[]; this.seq=0; this.elapsed=0; this.paused=false; this.hold=false;
    this.extra=false; this.duration=RULE.duration; for(let i=1;i<this.balls.length;i++) this.balls[i].on=false; this.ball.on=true; this.resetStats(); Score.dirty=true },
  // robot e palline tornano da soli al loro posto; nel minuto extra le due palline in più compaiono al loro posto con un saltello
  glide(){ this.state='reset'; this.resetT=now();
    this.balls.forEach((b,i)=>{ if((i===0||this.extra)&&!b.on){ Object.assign(b,BALLS0[i],{vx:0,vz:0}); b.on=true } });
    this.from={A:{...this.A},B:{...this.B},balls:this.balls.map(b=>({...b}))}; this.btn(); this.net&&Online.event('glide') },
  countdown(){ this.state='countdown'; this.btn(); Fx.countdown(3); this.tick=3; this.net==='host'&&Online.event('count') },
  kickoff(){ this.state='playing'; this.paused=!!this.hold; this.hold=false; PlayAudio.kick(); this.btn(); this.net==='host'&&Online.event('kick') },
  goal(team){ const o=team==='A'?'B':'A', own=this.contact[o]>this.contact[team]&&now()-this.contact[o]<4;   // autogol (audio e testo del replay, og come nel poster: "Own goal"): ultimo tocco di chi difende quella porta
    this.score[team]++; this.seq++; const g={team,t:this.elapsed,n:this.seq,d:this.duration,og:own?o:null}; this.goals.push(g); Replay.goal(g,this); this.state='goal'; this.btn();
    PlayAudio.goal(own); Score.dirty=true; Fx.goal(this,team); this.net&&Online.event('goal',{g,sc:{...this.score}}) },
  // fine del tempo: pareggio nel tempo normale → minuto extra; altrimenti (o dopo il minuto extra) il finale di sempre
  timeUp(){ if(!this.extra&&this.score.A===this.score.B) this.startExtra(); else this.end() },
  startExtra(){ this.extra=true; this.duration=RULE.duration+RULE.extra;
    // possesso: altre colonne da 2 s per il minuto extra (stessa larghezza di quelle del tempo normale)
    for(let i=Math.round(RULE.extra/RULE.duration*NB);i>0;i--) this.buckets.push({A:0,B:0,N:0});
    this.state='extra'; PlayAudio.extra(); Score.dirty=true; this.btn(); Fx.extra(); this.net==='host'&&Online.event('extra') },
  // gol nel minuto extra: solo il risultato (niente banda, il tempo corre); la pallina sparisce e torna al centro appena è libero
  extraGoal(b,team){ this.score[team]++; this.seq++; const g={team,t:this.elapsed,n:this.seq,d:this.duration}; this.goals.push(g); Replay.goal(g,this,b); Score.dirty=true; b.on=false; b.vx=b.vz=0; PlayAudio.extraGoal(); this.net&&Online.event('xgoal',{g,i:this.balls.indexOf(b),sc:{...this.score}}) },
  // centro libero: nessun robot (corpo e rebbi) e nessuna pallina sopra il punto del calcio d'inizio
  centerFree(){ for(const R of [this.A,this.B]) for(const [u0,u1,v0,v1] of [[BODY.u0,BODY.u1,-BODY.v,BODY.v],[PRONG.u0,PRONG.u1,PRONG.v0,PRONG.v1],[PRONG.u0,PRONG.u1,-PRONG.v1,-PRONG.v0]]){
      const [u,v]=local(R,0,0), [cu,cv]=closestRect(u,v,u0,u1,v0,v1); if(Math.hypot(u-cu,v-cv)<BR+.008) return false }
    for(const b of this.balls) if(b.on&&Math.hypot(b.x,b.z)<2*BR+.004) return false; return true },
  end(){ this.state='ended'; const {A,B}=this.score, win=A>B?'A':B>A?'B':null; if(win) this.total[win]++; PlayAudio.end(); Score.dirty=true; this.btn();
    if(this.net==='host') Online.event('end',{st:Online.stats(),tot:{...this.total}});
    Show.start(this,win,()=>{ this.state='over'; this.btn(); this.onOver&&this.onOver() }); this.state='finale'; this.btn() },   // onOver: esce dallo schermo intero (main.js)

  /* ---------- partita online, ospite (prompt 38): eventi del padrone, stessi suoni e animazioni ---------- */
  netEvent(ev){ const d=ev.d||{};
    switch(ev.n){
      case 'sync': if(this.state==='off') return; Fx.stop(); Show.stop(); Stage.hide();
        Object.assign(this,{score:{...d.sc},goals:d.goals,seq:d.seq,extra:!!d.x,duration:d.dur,total:{...d.tot},paused:!!d.p,elapsed:d.e});
        this.state=d.st==='ended'||d.st==='finale'?'over':d.st==='off'?'ready':d.st; Score.dirty=true; this.btn(); break;
      case 'new': if(this.inMatch()) this.cheerOff(); this.fresh(); break;
      case 'glide': this.state='reset'; this.btn(); break;
      case 'count': this.countdown(); break;
      case 'kick': this.kickoff(); break;
      case 'goal': { const g=d.g; this.score={...d.sc}; this.seq=g.n; this.goals.push(g); Replay.goal(g,this); this.state='goal'; this.btn();
        PlayAudio.goal(!!g.og); Score.dirty=true; Fx.goal(this,g.team); break }
      case 'extra': this.startExtra(); break;
      case 'xgoal': { const g=d.g, b=this.balls[d.i]; this.score={...d.sc}; this.seq=g.n; this.goals.push(g); if(b){ Replay.goal(g,this,b); b.on=false } Score.dirty=true; PlayAudio.extraGoal(); break }
      case 'end': Object.assign(this,Online.unstats(d.st)); this.end(); this.total={...d.tot}; break;
      case 'skip': Show.skip(); break } },
  // tastiera o leve di questo computer (comandi del telecomando, prima della curva del firmware)
  localSpeeds(){ const K=this.keys;
    return (K.w||K.s||K.a||K.d||K.ArrowUp||K.ArrowDown||K.ArrowLeft||K.ArrowRight)?keySpeeds(K.w||K.ArrowUp,K.s||K.ArrowDown,K.a||K.ArrowLeft,K.d||K.ArrowRight):leverSpeeds(this.lever.gas,this.lever.ste) },

  /* ---------- comandi ---------- */
  input(R){
    const t=R.t, K=this.keys, tm=now(); let c=null;
    if(this.state==='countdown'||this.state==='goal'||this.state==='extra'||this.state==='reset'||this.state==='finale'||(this.state==='over'&&this.via!=='phone'&&this.mode!=='online')||this.state==='ended'||this.paused){ R.cl=R.cr=0; R.ai=null; return }   // bot: memoria azzerata a ogni ripresa; Phones: a fine partita (over) i robot si guidano dal telefono come prima di Start
    // Phones (prompt 27): i giocatori solo col telefono (fermi finché non è collegato), il bot di Vs bot gioca da solo
    if(this.via==='phone'){ c=t==='B'&&this.mode==='bot'?this.ai(R,this.state==='playing'):Remote.connected(t)&&R.remote&&tm-R.cmdT<1?R.remote:[0,0] }
    // online con Keys: A = tastiera di questo computer, B = tastiera dell'ospite (ferma dopo 1 s senza notizie, come il telecomando)
    else if(this.mode==='online') c=t==='A'?this.localSpeeds():R.key&&tm-R.keyT<1?R.key:[0,0];
    else if(t==='A'){ c=this.mode==='two'?(K.w||K.s||K.a||K.d?keySpeeds(K.w,K.s,K.a,K.d):leverSpeeds(this.levers.A.gas,this.levers.A.ste)):
        (K.w||K.s||K.a||K.d||K.ArrowUp||K.ArrowDown||K.ArrowLeft||K.ArrowRight)?keySpeeds(K.w||K.ArrowUp,K.s||K.ArrowDown,K.a||K.ArrowLeft,K.d||K.ArrowRight):leverSpeeds(this.lever.gas,this.lever.ste) }
    else if(t==='B'&&this.mode==='two') c=K.ArrowUp||K.ArrowDown||K.ArrowLeft||K.ArrowRight?keySpeeds(K.ArrowUp,K.ArrowDown,K.ArrowLeft,K.ArrowRight):leverSpeeds(this.levers.B.gas,this.levers.B.ste);
    else c=this.ai(R,this.state==='playing');
    const [l,r]=firmware(c[0],c[1]); R.cl=l; R.cr=r },
  // bot: gioca la palla, non l'avversario (stessa fisica e stessa velocità massima della tastiera, 0,8 → 83).
  // · va dietro la palla rispetto alla porta che attacca e la spinge; se l'avversario è sulla linea, la spinge di lato per passargli accanto
  // · gira attorno all'avversario; se lo tocca si stacca; se resta fermo (robot, muro, angolo) si sblocca da solo, indietro e di lato
  // · battibile: reagisce ~8 volte al secondo, mira imprecisa dentro la porta, a volte esita
  ai(R,playing){
    const T=now(), O=R.t==='A'?this.B:this.A, right=R.t==='A', wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
    const S=R.ai||(R.ai={best:9,progT:T,aligned:false,ux:0,uz:0,esc:0,escDir:-1,turn:1,cool:0,cT:T,cx:R.x,cz:R.z,ca:R.a,stuck:0,want:0,tT:-9,tx:0,tz:0,fast:.75,aimT:-9,aimZ:0,lazyT:0,pick:0,pT:-9});
    const b=this.pick(R,S,T);
    if(!playing){ S.esc=0; S.stuck=0; S.progT=T; S.best=9; S.cT=T; S.cx=R.x; S.cz=R.z; S.ca=R.a; S.tT=-9;
      const K=KICK[R.t], d=Math.hypot(K.x-R.x,K.z-R.z);
      if(d<.014){ const e=wrap(K.a-R.a); return Math.abs(e)<.07?[0,0]:speedsFrom(0,Math.sign(e)*.75) }
      const e=wrap(Math.atan2(K.z-R.z,K.x-R.x)-R.a); if(Math.abs(e)>.9) return speedsFrom(0,Math.sign(e)*.75);
      return speedsFrom(clamp(d*6,.35,1)*.6,clamp(e*1.5,-1,1)*.7) }
    // sblocco: per un attimo indietro (o avanti, se l'ostacolo è dietro) girando in modo da allontanare il muso dall'ostacolo
    const escape=(px,pz,dur)=>{ const e=wrap(Math.atan2(pz-R.z,px-R.x)-R.a), sg=e>=0?1:-1; S.escDir=Math.abs(e)<Math.PI/2?-1:1; S.turn=S.escDir<0?sg:-sg;
      S.esc=T+dur; S.cool=T+dur+.6; S.stuck=0; S.tT=-9 };
    if(T<S.esc){ S.cT=T; S.cx=R.x; S.cz=R.z; S.ca=R.a; return speedsFrom(.55*S.escDir,.55*S.turn) }
    // tocca l'avversario → si stacca
    if(T-(this.rTouch||-9)<.05&&T>S.cool){ escape(O.x,O.z,.35); return speedsFrom(.55*S.escDir,.55*S.turn) }
    // bloccato: comanda di andare ma in 0,6 s non si è mosso né girato → si sblocca dall'ostacolo più vicino
    if(T-S.cT>.3){ const moved=Math.hypot(R.x-S.cx,R.z-S.cz), turned=Math.abs(wrap(R.a-S.ca));
      S.stuck=S.want>.25&&moved<.008&&turned<.12?S.stuck+1:0; S.cT=T; S.cx=R.x; S.cz=R.z; S.ca=R.a;
      if(S.stuck>=2&&T>S.cool){ let px=O.x, pz=O.z, bd=Math.hypot(O.x-R.x,O.z-R.z)-.09;
        for(const w of WSEG){ const rx=R.x-w.x1, rz=R.z-w.z1, t=clamp(rx*w.tx+rz*w.tz,0,w.L), cx=w.x1+w.tx*t, cz=w.z1+w.tz*t, d=Math.hypot(R.x-cx,R.z-cz)-.045; if(d<bd){ bd=d; px=cx; pz=cz } }
        const db=Math.hypot(b.x-R.x,b.z-R.z)-.06; if(db<bd){ px=b.x; pz=b.z }
        escape(px,pz,.5); return speedsFrom(.55*S.escDir,.55*S.turn) } }
    // obiettivo (aggiornato ~8 volte al secondo: tempo di reazione)
    if(T-S.tT>.12){ S.tT=T;
      if(T>S.aimT){ S.aimT=T+2+rnd()*2; S.aimZ=(rnd()-.5)*.09; S.lazyT=rnd()<.25?T+.25+rnd()*.35:0 }
      const bx=b.x+b.vx*.2, bz=b.z+b.vz*.2, gx=right?FIELD.lineR+.03:FIELD.lineL-.03;
      // mira: un punto della porta; se l'avversario è sulla linea, l'altra parte della porta o la palla portata di lato, accanto a lui
      const clear=(qx,qz)=>{ const dx=qx-bx, dz=qz-bz, L=Math.hypot(dx,dz)||1, ox=O.x-bx, oz=O.z-bz, al=(ox*dx+oz*dz)/L;
        return al<-.02||al>L+.04?.2:Math.min(.2,Math.abs(-ox*dz+oz*dx)/L) };
      let qx=gx, qz=S.aimZ, best=clear(qx,qz);
      if(best<.1){ const cand=[[gx,.045],[gx,-.045]]; for(const sd of [1,-1]){ const dx=gx-bx, dz=-bz, L=Math.hypot(dx,dz)||1; cand.push([O.x-dz/L*sd*.19,O.z+dx/L*sd*.19]) }
        for(const [cx,cz] of cand){ const c=clear(cx,cz)-(cx===gx?0:.02); if(c>best+.005){ best=c; qx=cx; qz=cz } } }
      let ux=qx-bx, uz=qz-bz, L=Math.hypot(ux,uz)||1; ux/=L; uz/=L;
      // palla vicino a una sponda e punto "dietro la palla" fuori dal campo: la spinge lungo la sponda, verso la porta che attacca
      let wb=null, wd=.06; for(const w of WSEG){ const rx=bx-w.x1, rz=bz-w.z1, t=rx*w.tx+rz*w.tz; if(t<0||t>w.L) continue; const dd=rx*w.nx+rz*w.nz; if(dd<wd){ wd=dd; wb=w } }
      if(wb&&-(ux*wb.nx+uz*wb.nz)<-.3){ const sg=ux*wb.tx+uz*wb.tz>=0?1:-1; ux=wb.tx*sg; uz=wb.tz*sg }
      const [lu,lv]=local(R,b.x,b.z); S.ux=ux; S.uz=uz;
      S.aligned=lu>0&&lu<.13&&Math.abs(lv)<.024&&(Math.cos(R.a)*ux+Math.sin(R.a)*uz)>.8;
      // allineato: spinge la palla verso la mira; altrimenti va nel punto dietro la palla (dentro il campo, a mezzo robot dalle sponde)
      if(S.aligned){ S.tx=bx+ux*.3; S.tz=bz+uz*.3 }
      else { S.tx=bx-ux*.11; S.tz=bz-uz*.11;
        // mai a meno di 17 cm dal centro dell'avversario (i rebbi dei due robot arrivano a 8 cm dal centro)
        const ox=S.tx-O.x, oz=S.tz-O.z, od=Math.hypot(ox,oz)||1e-6; if(od<.17){ S.tx=O.x+ox/od*.17; S.tz=O.z+oz/od*.17 }
        S.tx=clamp(S.tx,FIELD.lineL+.045,FIELD.lineR-.045); S.tz=clamp(S.tz,FIELD.top+.045,FIELD.bottom-.045) } }
    // nessun progresso (non tocca la palla e non le si avvicina) per 2,5 s → si sblocca e riprova
    const dB=Math.hypot(b.x-R.x,b.z-R.z);
    if(T-this.contact[R.t]<.1||dB<S.best-.01){ S.best=dB; S.progT=T }
    if(T-S.progT>2.5&&T>S.cool){ S.progT=T; S.best=9; escape(b.x,b.z,.45); return speedsFrom(.55*S.escDir,.55*S.turn) }
    // direzione: verso l'obiettivo, girando attorno all'avversario se è davanti e vicino
    if(T<S.lazyT){ S.want=0; return [0,0] }
    let hx=S.tx-R.x, hz=S.tz-R.z, d=Math.hypot(hx,hz)||1e-6, near=false, dO;
    // arrivato dietro la palla (a 11 cm: girandosi non la tocca), o col muso contro la sponda vicino al punto: si gira verso la palla e la avvicina piano
    // (non se la palla è attaccata all'avversario: lì aspetta)
    if(!S.aligned&&(d<.035||(T-R.wallT<.2&&d<.09))&&Math.hypot(b.x-O.x,b.z-O.z)>.11){ hx=b.x-R.x; hz=b.z-R.z; d=Math.hypot(hx,hz)||1e-6; near=true }
    hx/=d; hz/=d;
    // gira attorno a un ostacolo (centro ox,oz, raggio rad) se è davanti, dalla parte in cui si trova già
    const around=(ox,oz,rad,k0)=>{ const rx=R.x-ox, rz=R.z-oz, dd=Math.hypot(rx,rz)||1e-6;
      if(dd<rad&&-(rx*hx+rz*hz)/dd>.1){ const k=(rad-dd)/rad*k0, sd=(-rz*hx+rx*hz)>=0?1:-1; hx+=(rx*.6-rz*sd)/dd*k; hz+=(rz*.6+rx*sd)/dd*k; const L=Math.hypot(hx,hz)||1; hx/=L; hz/=L } };
    if(dO=Math.hypot(R.x-O.x,R.z-O.z), dO<d+.02) around(O.x,O.z,.2,2.4);   // solo se l'avversario è sulla strada, prima della meta
    // la palla è un ostacolo finché il bot sta dalla parte sbagliata (tra la palla e la porta che attacca)
    if(!S.aligned&&!near&&(R.x-b.x)*(S.ux||0)+(R.z-b.z)*(S.uz||0)>-.04) around(b.x,b.z,.12,2);
    const e=wrap(Math.atan2(hz,hx)-R.a);
    if(Math.abs(e)>.9){ S.want=0; return speedsFrom(0,Math.sign(e)*.75) }
    const t=near?.42:S.aligned?.8:Math.min(.8,clamp(d*8,.5,1)*.75); S.want=t;
    return speedsFrom(t,clamp(e*1.5,-1,1)*.7) },

  // minuto extra: la pallina più utile = vicina al bot, vicina alla porta che attacca, e meglio se il bot è già dietro di lei.
  // Si ricontrolla ~8 volte al secondo e si cambia solo se un'altra è chiaramente meglio (niente indecisioni). Con una pallina sola: quella.
  pick(R,S,T){ const on=this.balls.filter(b=>b.on); if(on.length<2) return on[0]||this.ball;
    const cur=this.balls[S.pick]; if(T-S.pT<.12&&cur&&cur.on) return cur; S.pT=T;
    const sg=R.t==='A'?1:-1, gx=sg>0?FIELD.lineR:FIELD.lineL, cost=b=>Math.hypot(b.x-R.x,b.z-R.z)+.5*Math.hypot(gx-b.x,b.z)+((b.x-R.x)*sg>0?0:.1);
    let best=cur&&cur.on?cur:null, bc=best?cost(best)-.06:1e9; for(const b of on){ const c=cost(b); if(c<bc){ bc=c; best=b } }
    const i=this.balls.indexOf(best); if(i!==S.pick){ S.pick=i; S.best=9; S.progT=T; S.tT=-9 } return best },

  /* ---------- fisica ---------- */
  stepRobot(R,dt){ const tl=R.cl/100*VMAX, tr=R.cr/100*VMAX, k=1-Math.exp(-dt/TAU); R.vl+=(tl-R.vl)*k; R.vr+=(tr-R.vr)*k;
    const v=(R.vl+R.vr)/2, w=(R.vl-R.vr)/TRACK; R.prev={x:R.x,z:R.z,a:R.a}; R.a+=w*dt; R.x+=Math.cos(R.a)*v*dt; R.z+=Math.sin(R.a)*v*dt; R.dl+=R.vl*dt; R.dr+=R.vr*dt; R.odo[0]+=R.vl*dt; R.odo[1]+=R.vr*dt },
  wallsRobot(R){ let hit=false;
    for(let it=0;it<4;it++){ const P=bodyPoly(R).concat(rectPoly(R,PRONG.u0,PRONG.u1,PRONG.v0,PRONG.v1),rectPoly(R,PRONG.u0,PRONG.u1,-PRONG.v1,-PRONG.v0)); let moved=false;
      // angolo del robot fuori dal campo → il robot torna dentro fino al punto più vicino della sponda (prima le sponde erano allungate
      // di 4 mm oltre i loro estremi: vicino ai pali il bordo della tasca sporgeva nel campo e il robot si incastrava)
      let fix=null, fd=0;
      for(const p of P){ if(inPoly(p[0],p[1])) continue; let bx=0, bz=0, bd=1e9;
        for(const w of WSEG){ const rx=p[0]-w.x1, rz=p[1]-w.z1, t=clamp(rx*w.tx+rz*w.tz,0,w.L), cx=w.x1+w.tx*t-p[0], cz=w.z1+w.tz*t-p[1], d=Math.hypot(cx,cz); if(d<bd){ bd=d; bx=cx; bz=cz } }
        if(bd>fd){ fd=bd; fix=[bx,bz] } }
      if(fix){ const L=Math.hypot(fix[0],fix[1])||1, dx=fix[0]+fix[0]/L*1e-5, dz=fix[1]+fix[1]/L*1e-5; R.x+=dx; R.z+=dz; R.wnx+=dx; R.wnz+=dz; moved=true; hit=true }
      for(const w of WSEG){ const [u,v]=local(R,w.x1,w.z1); if(u>BODY.u0&&u<BODY.u1&&Math.abs(v)<BODY.v){ const du=Math.min(u-BODY.u0,BODY.u1-u), dv=BODY.v-Math.abs(v), c=Math.cos(R.a), sn=Math.sin(R.a);
          if(du<dv){ const s=u-BODY.u0<BODY.u1-u?1:-1; R.x+=c*du*s; R.z+=sn*du*s; R.wnx+=c*du*s; R.wnz+=sn*du*s } else { const s=v>0?-1:1; R.x+=sn*dv*s; R.z+=-c*dv*s; R.wnx+=sn*dv*s; R.wnz-=c*dv*s } moved=true; hit=true } }
      if(!moved) break }
    // sicurezza: il centro del robot non esce mai dal perimetro
    if(!inPoly(R.x,R.z)&&R.prev){ R.x=R.prev.x; R.z=R.prev.z }
    if(hit&&this.state==='playing'){ const t=now(); if(t-R.wallT>.6){ this.wall[R.t]++ } R.wallT=t } return hit },
  // robot-robot: corpo + rebbi, a passi ripetuti insieme ai muri (niente compenetrazioni). Di solito ciascuno si sposta di metà;
  // chi è già contro la sponda in quella direzione non si sposta e la correzione va tutta all'altro: non si può "incollare" né schiacciare
  // un robot nel muro, e chi è spinto può sempre girarsi e andarsene (le velocità non vengono toccate). Uguale per A e B.
  robots(){ const A=this.A, B=this.B, parts=R=>[bodyPoly(R),rectPoly(R,PRONG.u0,PRONG.u1,PRONG.v0,PRONG.v1),rectPoly(R,PRONG.u0,PRONG.u1,-PRONG.v1,-PRONG.v0)];
    const pinned=(R,nx,nz)=>{ const L=Math.hypot(R.wnx,R.wnz); return L>1e-9&&(nx*R.wnx+nz*R.wnz)/L<-.3 };
    let hit=false;
    for(let it=0;it<4;it++){ let o=null; const PA=parts(A), PB=parts(B);
      for(const pa of PA) for(const pb of PB){ const q=sat(pa,pb); if(q&&(!o||q.d>o.d)) o=q }
      if(!o) break; hit=true;
      const pa=pinned(A,o.nx,o.nz), pb=pinned(B,-o.nx,-o.nz), wa=pa&&!pb?0:pb&&!pa?1:.5, d=o.d+1e-4;
      A.x+=o.nx*d*wa; A.z+=o.nz*d*wa; B.x-=o.nx*d*(1-wa); B.z-=o.nz*d*(1-wa);
      this.wallsRobot(A); this.wallsRobot(B) }
    if(hit) this.rTouch=now() },
  // b = stato della palla su cui calcolare il contatto (physics() passa a A e B la stessa copia: nessuno dei due viene prima)
  ballRobot(R,dt,b=this.ball){ let touched=false;
    for(const [u0,u1,v0,v1] of [[BODY.u0,BODY.u1,-BODY.v,BODY.v],[PRONG.u0,PRONG.u1,PRONG.v0,PRONG.v1],[PRONG.u0,PRONG.u1,-PRONG.v1,-PRONG.v0]]){
      const [u,v]=local(R,b.x,b.z), [cu,cv]=closestRect(u,v,u0,u1,v0,v1); let du=u-cu, dv=v-cv, d=Math.hypot(du,dv);
      if(d>=BR) continue; touched=true;
      if(d<1e-6){ const o=[[u-u0,-1,0],[u1-u,1,0],[v-v0,0,-1],[v1-v,0,1]].sort((a,b)=>a[0]-b[0])[0]; du=o[1]; dv=o[2]; d=0 } else { du/=d; dv/=d }
      const c=Math.cos(R.a), s=Math.sin(R.a), nx=du*c+dv*s, nz=du*s-dv*c, pen=BR-d; b.x+=nx*pen; b.z+=nz*pen;
      const [px,pz]=world(R,cu,cv), P0=R.prev||R, pc=Math.cos(P0.a), ps=Math.sin(P0.a), ox=P0.x+cu*pc+cv*ps, oz=P0.z+cu*ps-cv*pc;
      let vpx=(px-ox)/dt, vpz=(pz-oz)/dt;
      // le correzioni di posizione (muri, altro robot) non diventano velocità: al massimo quella delle ruote in quel punto
      const kv=(R.vl+R.vr)/2, kw=(R.vl-R.vr)/TRACK, kx=Math.cos(R.a)*kv-kw*(pz-R.z), kz=Math.sin(R.a)*kv+kw*(px-R.x), km=Math.hypot(kx,kz)+.02, vm=Math.hypot(vpx,vpz);
      if(vm>km){ vpx*=km/vm; vpz*=km/vm }
      const rvn=(b.vx-vpx)*nx+(b.vz-vpz)*nz; if(rvn<0){ b.vx-=1.35*rvn*nx; b.vz-=1.35*rvn*nz } }
    return touched },
  ballWalls(b=this.ball){
    for(const w of WSEG){ const rx=b.x-w.x1, rz=b.z-w.z1, t=clamp(rx*w.tx+rz*w.tz,0,w.L), cx=w.x1+w.tx*t, cz=w.z1+w.tz*t, dx=b.x-cx, dz=b.z-cz, d=Math.hypot(dx,dz);
      if(d<BR&&rx*w.nx+rz*w.nz>-BR){ const nx=d>1e-6?dx/d:w.nx, nz=d>1e-6?dz/d:w.nz; b.x=cx+nx*BR; b.z=cz+nz*BR; const vn=b.vx*nx+b.vz*nz; if(vn<0){ b.vx-=WALL_BOUNCE*vn*nx; b.vz-=WALL_BOUNCE*vn*nz; this.trailHit(b) } } }
    // contenimento: se il centro è fuori dal perimetro (spinta contro la sponda) torna dentro sul punto più vicino
    if(!inPoly(b.x,b.z)){ let best=null, bd=1e9; for(const w of WSEG){ const rx=b.x-w.x1, rz=b.z-w.z1, t=clamp(rx*w.tx+rz*w.tz,0,w.L), cx=w.x1+w.tx*t, cz=w.z1+w.tz*t, d=Math.hypot(b.x-cx,b.z-cz); if(d<bd){ bd=d; best={w,cx,cz} } }
      if(best){ b.x=best.cx+best.w.nx*BR*1.05; b.z=best.cz+best.w.nz*BR*1.05; const vn=b.vx*best.w.nx+b.vz*best.w.nz; if(vn<0){ b.vx-=WALL_BOUNCE*vn*best.w.nx; b.vz-=WALL_BOUNCE*vn*best.w.nz } } } },
  // Ball tracker: punto esatto del rimbalzo sulla sponda (i campioni ogni 0,1 s da soli tagliavano l'angolo del rimbalzo)
  trailHit(b){ if(b!==this.ball||!b.on||this.state!=='playing'||this.paused) return; const p={x:clamp(fx(b.x),0,1),y:clamp(fy(b.z),0,1)}, l=this.trailAll[this.trailAll.length-1];
    if(!l||Math.hypot(p.x-l.x,p.y-l.y)>.001) this.trailAll.push(p) },
  // sotto-passi: almeno 6; con fps bassi di più, così in un sotto-passo la palla non va mai oltre metà del suo raggio (non attraversa rebbi e sponde)
  // pallina–pallina (minuto extra): urto tra due sfere uguali, si separano a metà ciascuna
  ballBalls(BS){ for(let i=0;i<BS.length;i++) for(let j=i+1;j<BS.length;j++){ const p=BS[i], q=BS[j]; let nx=q.x-p.x, nz=q.z-p.z; const d=Math.hypot(nx,nz);
      if(d>=2*BR) continue; if(d<1e-6){ nx=1; nz=0 } else { nx/=d; nz/=d } const pen=(2*BR-d)/2; p.x-=nx*pen; p.z-=nz*pen; q.x+=nx*pen; q.z+=nz*pen;
      const vn=(q.vx-p.vx)*nx+(q.vz-p.vz)*nz; if(vn<0){ const J=-(1+BALL_E)*vn/2; p.vx-=J*nx; p.vz-=J*nz; q.vx+=J*nx; q.vz+=J*nz }
      this.ballWalls(p); this.ballWalls(q) } },
  // tutte le palline in gioco (nel tempo normale una sola: stessi passi di prima)
  physics(dt){ const N=Math.max(6,Math.ceil(1.85*dt/(BR*.5))), h=dt/N, BS=this.balls.filter(b=>b.on);
    for(let i=0;i<N;i++){
      for(const R of [this.A,this.B]){ R.wnx=R.wnz=0; this.stepRobot(R,h); this.wallsRobot(R) }
      this.robots();
      for(const b of BS){
      b.x+=b.vx*h; b.z+=b.vz*h; const sp=Math.hypot(b.vx,b.vz); if(sp>1.4){ b.vx*=1.4/sp; b.vz*=1.4/sp }
      if(sp>0){ const ns=Math.max(0,sp-(.06+sp*.55)*h); b.vx*=ns/Math.max(sp,1e-9); b.vz*=ns/Math.max(sp,1e-9) }
      // palla–robot simmetrico: A e B vedono la stessa palla, le loro spinte si sommano (prima B "vinceva" sempre perché veniva dopo)
      const b0={x:b.x,z:b.z,vx:b.vx,vz:b.vz}, d={x:0,z:0,vx:0,vz:0};
      for(const R of [this.A,this.B]){ const c={...b0}; if(this.ballRobot(R,h,c)){ this.contact[R.t]=now() } for(const k in d) d[k]+=c[k]-b0[k] }
      b.x=b0.x+d.x; b.z=b0.z+d.z; b.vx=b0.vx+d.vx; b.vz=b0.vz+d.vz;
      this.ballWalls(b) }
      if(BS.length>1) this.ballBalls(BS);
      for(const b of BS){
      // palla schiacciata tra robot e sponda: arretra il robot, non la palla
      // (corpo e rebbi: prima solo il corpo, così con la palla stretta tra i due robot un rebbio poteva entrarci per metà)
      for(const R of [this.A,this.B]) for(const [u0,u1,v0,v1] of [[BODY.u0,BODY.u1,-BODY.v,BODY.v],[PRONG.u0,PRONG.u1,PRONG.v0,PRONG.v1],[PRONG.u0,PRONG.u1,-PRONG.v1,-PRONG.v0]]){
        const [u,v]=local(R,b.x,b.z), [cu,cv]=closestRect(u,v,u0,u1,v0,v1), d=Math.hypot(u-cu,v-cv);
        if(d<BR*.98){ let du=u-cu, dv=v-cv; if(d<1e-6){ const o=[[u-u0,-1,0],[u1-u,1,0],[v-v0,0,-1],[v1-v,0,1]].sort((a,b)=>a[0]-b[0])[0]; du=o[1]; dv=o[2] } else { du/=d; dv/=d }
          // il robot si sposta indietro lungo la normale (può sempre girare): niente stallo con la palla tra due robot
          const c=Math.cos(R.a), sn=Math.sin(R.a), nx=du*c+dv*sn, nz=du*sn-dv*c, pen=BR-d; R.x-=nx*pen; R.z-=nz*pen; const kd=Math.pow(.6,h*360); R.vl*=kd; R.vr*=kd;
          if(!inPoly(R.x,R.z)&&R.prev){ R.x=R.prev.x; R.z=R.prev.z } } } }
      this.robots() } },

  /* ---------- statistiche (come il poster) ---------- */
  stats(dt){ const T=now(), b=this.ball, el=this.elapsed;
    let h=null; for(const t of ['A','B']) if(T-this.contact[t]<RULE.possHold) h=h&&this.contact[h]>this.contact[t]?h:t; this.holder=h;
    const nb=this.buckets.length; if(h) this.poss[h]+=dt; const bi=Math.min(nb-1,Math.floor(el/this.duration*nb)); this.buckets[bi][h||'N']+=dt;
    this.playT+=dt;   // tempo di gioco effettivo: stats() gira solo col cronometro che corre (minuto extra compreso)
    for(const t of ['A','B']){ const R=this[t], gx=clamp(Math.floor(fx(R.x)*40),0,39), gy=clamp(Math.floor(fy(R.z)*40),0,39); this.heat[t][gy*40+gx]+=dt;
      this.dist[t]+=Math.abs((R.vl+R.vr)/2)*dt*100; this.avg[t]=this.playT>=1?this.dist[t]/this.playT:0 }   // Avg speed (prompt 28d): distanza ÷ tempo di gioco, fermi compresi
    this.trailT+=dt; if(this.trailT>=.1&&b.on){ this.trailT=0; this.trailAll.push({x:clamp(fx(b.x),0,1),y:clamp(fy(b.z),0,1)}) } },

  /* ---------- passo ---------- */
  update(dt){
    if(this.state==='off') return; dt=Math.min(dt,1/20);
    if(this.net){ Online.update(); if(this.net==='guest') return }   // ospite: posizioni ed eventi arrivano dal padrone, niente fisica né regole qui
    if(!this.visible&&this.state==='playing'&&!this.paused){ this.paused=true; this.btn() }
    for(const R of [this.A,this.B]) this.input(R);
    if(this.state==='countdown'&&Fx.countDone()) this.kickoff();
    // dopo il GOOOOOAL: tutto torna da solo al suo posto, poi 3‑2‑1
    if(this.state==='goal'&&Fx.mode!=='goal') this.glide();
    // dopo EXTRA TIME: uguale (tutto al suo posto, poi 3‑2‑1)
    if(this.state==='extra'&&Fx.mode!=='extra') this.glide();
    if(this.state==='reset'){ const k=clamp((now()-this.resetT)/1.3,0,1), e=k*k*(3-2*k), wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
      for(const t of ['A','B']){ const f=this.from[t], R=this[t], K=KICK[t]; R.x=lerp(f.x,K.x,e); R.z=lerp(f.z,K.z,e); R.a=f.a+wrap(K.a-f.a)*e; R.vl=R.vr=0; R.dl+=.002; R.dr+=.002; R.odo[0]+=.002; R.odo[1]+=.002 }
      this.balls.forEach((b,i)=>{ if(!b.on) return; const fb=this.from.balls[i], P=BALLS0[i]; b.x=lerp(fb.x,P.x,e); b.z=lerp(fb.z,P.z,e); b.vx=b.vz=0; b.lift=Math.sin(Math.PI*k)*.06 });
      if(k>=1){ for(const b of this.balls) b.lift=0; this.countdown() } return }
    if(!(this.state==='playing'&&this.paused)&&this.state!=='countdown') this.physics(dt);
    if(this.state==='playing'&&!this.paused){ this.elapsed+=dt; this.stats(dt); if(this.elapsed>=this.duration){ this.elapsed=this.duration; this.timeUp(); return }
      const past=RULE.goalPast*FW;
      for(const b of this.balls){ if(!b.on) continue; const inMouth=b.z>FIELD.mouthT&&b.z<FIELD.mouthB, team=inMouth&&b.x>FIELD.lineR+past?'A':inMouth&&b.x<FIELD.lineL-past?'B':null;
        if(!team) continue; if(this.extra) this.extraGoal(b,team); else { this.goal(team); break } }
      // minuto extra: la pallina entrata torna al centro appena è libero
      if(this.extra&&this.balls.some(b=>!b.on)&&this.centerFree()){ const b=this.balls.find(b=>!b.on); Object.assign(b,{x:0,z:0,vx:0,vz:0,lift:0,on:true}) } }
  },
};
