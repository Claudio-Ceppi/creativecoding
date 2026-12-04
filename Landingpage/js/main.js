/* =====================================================================
   main.js — avvio, scorrimento morbido (Lenis), menu, un solo ciclo di animazione, qualità adattiva e contatore fps
   ===================================================================== */
import { S3, loadRobot, ORANGE_HEX } from './stage3d.js';
import { Comp } from './companion.js';
import { $, $$, Hero, Wipes, Weight, Glyphs, Foot, RM } from './sections.js';
import { Match } from './match.js';
import { Game, firmware } from './game.js';
import { Lights } from './lights.js';
import { Display } from './display.js';
import { Snd } from './fx.js';
import { Mixer } from './mixer.js';
import { Motor } from './motor.js';
import { RunAudio } from './runaudio.js';
import { PlayAudio } from './playaudio.js';
import { UiAudio } from './uiaudio.js';
import { Pinch } from './pinch.js';
import { Score, Band } from './poster.js';
import { Cursor } from './cursor.js';
import { Fs } from './fullscreen.js';

/* ---------- Play: aggancio "magnetico" (prompt 09b) — valori da regolare ----------
   (× altezza = in altezze della finestra, così vale uguale su ogni schermo) */
const SNAP_DIST=.3;      // distanza di aggancio: Play si aggancia quando il suo bordo alto è a meno di 0,3 × altezza dalla cima della finestra
const SNAP_TIME=.7;      // morbidezza: secondi circa per arrivare all'inquadratura (più alto = più lento e morbido; 0 = di colpo)
const SNAP_RELEASE=1;    // soglia di sgancio: scorrimento da accumulare (× altezza) per uscire, su o giù
const SNAP_FORGET=.6;    // memoria della soglia: in circa tanti secondi lo scorrimento accumulato si "dimentica" (più basso = scrollate più ravvicinate)
const SNAP_GIVE=.04;     // quanto cede la pagina mentre si accumula (× altezza; torna da sola al suo posto; 0 = ferma)
const SNAP_PAUSE=.15;    // appena agganciata, lo scorrimento che stava arrivando (slancio del trackpad, dito) non conta finché non c'è una pausa di tanti secondi
const SNAP_PUSH=.45;     // allo sgancio con rotella/trackpad la pagina prosegue da sola di tanto (× altezza) nella direzione scelta

const html=document.documentElement;
let lenis=null;
// lerp: quanto in fretta la pagina raggiunge la rotella/il trackpad (.1 = coda lunga, "eco"; .22 = risponde subito
// e si ferma quasi insieme al dito, ma resta morbido). Il trackpad del Mac ha già la sua inerzia: niente doppia coda.
// virtualScroll: mentre Play è agganciata Lenis non riceve rotella/dito (li gestisce Snap), così i due non si contrastano
try{ if(window.Lenis&&!RM) lenis=new Lenis({lerp:.22,smoothWheel:true,syncTouch:false,wheelMultiplier:1,virtualScroll:()=>!Snap.on}) }catch(e){ lenis=null }
window.__lenis=lenis;

/* ---------- menu: prende il colore del capitolo; nei passaggi una copia del menu col colore nuovo
   viene "scoperta" dallo stesso bordo che tira il robot. Anche fondo pagina e barra di scorrimento seguono. ---------- */
const THEME={grey:['#000','#C4C4C4','rgba(0,0,0,.45)'],orange:['#000','#F54128','rgba(0,0,0,.5)'],black:['#fff','#000','rgba(255,255,255,.45)'],white:['#000','#fff','rgba(0,0,0,.4)'],field:['#fff','transparent','rgba(255,255,255,.45)']};
const PAGEBG={grey:'#C4C4C4',orange:'#F54128',black:'#000',white:'#fff',field:'#000'};
const NAVOF={history:'history',wipe1:'history',trial:'trial',specimen:'trial',wipe2:'trial',glyphs:'glyphs',match:'match',credits:'match'};
let htop=null, lastPg='', SECS=null;
// si scrive nel DOM solo quando il valore cambia (scrivere a ogni fotogramma obbliga il browser a ricalcolare gli stili)
function paintHead(el,th){ if(el._th===th) return; el._th=th; const [fg,bg,dim]=THEME[th]||THEME.orange; el.style.setProperty('--hfg',fg); el.style.setProperty('--hbar',bg); el.style.setProperty('--hdim',dim) }
function navOn(root,id){ if(root._nav===id) return; root._nav=id; root.querySelectorAll(':scope > .nav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+id)) }
// letture del menu fatte prima che i passaggi scrivano negli stili (niente ricalcolo del layout a metà fotogramma)
let headSec={th:'orange',id:''};
function headMeasure(){ if(!SECS) SECS=$$('main > .sec'); let th='orange', id='';
  for(const s of SECS){ const r=s.getBoundingClientRect(); if(r.top<=4&&r.bottom>4){ th=s.dataset.theme; id=s.id; break } } headSec.th=th; headSec.id=id }
function header(){
  const head=$('#head'); let th=headSec.th, id=headSec.id;
  if(!htop){ htop=document.createElement('div'); htop.className='htop g12'; htop.setAttribute('aria-hidden','true');
    for(const c of head.children){ const k=c.cloneNode(true); k.removeAttribute('id'); k.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id')); k.tabIndex=-1; htop.appendChild(k) } head.appendChild(htop) }
  let pg=th; const w=Wipes.active;
  if(w&&w.el.id===id&&w.f>0){ th=w.f>=1?w.next:w.from; pg=w.edgeK>.5?w.next:w.from;
    if(w.f<1){ paintHead(htop,w.next); if(htop._clip!==w.clip){ htop._clip=w.clip; htop.style.clipPath=w.clip } if(!('on' in htop.dataset)) htop.dataset.on=''; navOn(htop,NAVOF[w.dir>0?'trial':'glyphs']);
      const snd=$('#soundBtn'), hs=htop.querySelector('.snd'); if(hs.textContent!==snd.textContent){ hs.textContent=snd.textContent; hs.setAttribute('aria-pressed',snd.getAttribute('aria-pressed')) } }
    else if('on' in htop.dataset) delete htop.dataset.on }
  else if('on' in htop.dataset) delete htop.dataset.on;
  paintHead(head,th); navOn(head,NAVOF[id]||'');
  if(pg!==lastPg){ lastPg=pg; const bg=PAGEBG[pg]||PAGEBG.orange, rs=document.documentElement.style; rs.setProperty('--pagebg',bg); rs.setProperty('--sbthumb',(THEME[pg]||THEME.orange)[2]);
    const m=document.querySelector('meta[name=theme-color]'); if(m) m.content=bg }
}

/* ---------- link interni: scorrimento morbido; "Play" salta la corsa ---------- */
function go(hash){ const el=document.querySelector(hash); if(!el) return; const top=el.getBoundingClientRect().top+scrollY;
  Match.bypass=true; Match.unlock(); if(hash==='#match'&&Match.ready&&Match.phase!=='game') Match.toGame(true);
  const done=()=>{ Match.bypass=false; Match.lastTop=null };
  if(lenis) lenis.scrollTo(top,{duration:1.4,onComplete:done,force:true}); else { scrollTo({top,behavior:RM?'auto':'smooth'}); setTimeout(done,1300) } }
document.addEventListener('click',e=>{ const a=e.target.closest('a[href^="#"]'); if(!a) return; e.preventDefault(); go(a.getAttribute('href')) });

/* ---------- Play: aggancio "magnetico" (valori SNAP_* in cima al file) ----------
   Solo con Play in partita (la corsa ha già il suo blocco). Vicino a Play la pagina va da sola, con una molla senza rimbalzi,
   all'inquadratura della partita (bordo alto della sezione = cima della finestra, come il link "Play"). Agganciata, rotella e dito
   non arrivano a Lenis: si sommano in `acc` (che si dimentica col tempo) e la pagina cede appena; superata la soglia si sgancia
   e torna a scorrere con Lenis. Dopo lo sgancio si riaggancia solo dopo essere usciti dalla zona di aggancio. */
const Snap={ on:false, armed:true, y:0, v:0, acc:0, deaf:false, lastIn:0, extT:-9, set_:0, py:null, vel:0, kind:'wheel',
  now:()=>performance.now()/1000,
  can(){ return !!Match.el&&Match.phase==='game'&&!Match.locked&&!Match.bypass },
  put(y){ if(lenis) lenis.scrollTo(y,{immediate:true,force:true}); else scrollTo(0,y); this.set_=scrollY },
  hook(sy,sec){ this.on=true; this.deaf=true; this.acc=0; this.y=sy; this.lastIn=this.now(); this.extT=-9;
    // parte con la velocità che aveva la pagina (verso Play), limitata perché la molla non vada oltre l'inquadratura
    const x0=sy-sec, s=-Math.sign(x0), w=6/Math.max(.01,SNAP_TIME); this.v=s*Math.min(Math.max(this.vel*s,0),w*Math.abs(x0));
    this.put(sy) },                                       // ferma la coda di Lenis
  off(){ this.on=false; this.acc=0; this.deaf=false },
  release(dir){ const sec=Match.el.getBoundingClientRect().top+scrollY; this.off(); this.armed=false;
    if(this.kind!=='wheel') return;                       // col dito continua lo scorrimento nativo del dito stesso
    const y=sec+dir*SNAP_PUSH*innerHeight; if(lenis) lenis.scrollTo(y); else scrollTo({top:y,behavior:RM?'auto':'smooth'}) },
  input(d,kind){ if(Fs.active()) return; this.lastIn=this.now(); this.kind=kind; if(this.deaf) return;
    if(this.acc&&Math.sign(d)!==Math.sign(this.acc)) this.acc=0;   // cambio di direzione: si ricomincia
    this.acc+=d; if(Math.abs(this.acc)>=SNAP_RELEASE*innerHeight) this.release(Math.sign(this.acc)) },
  update(dt){ if(!Match.el) return;
    const vh=innerHeight, sy=scrollY, top=Match.el.getBoundingClientRect().top, sec=top+sy, far=Math.abs(top)>SNAP_DIST*vh, t=this.now();
    if(!this.on&&this.py!=null&&dt>0) this.vel+=((sy-this.py)/dt-this.vel)*.5; this.py=sy;
    if(Match.bypass){ this.off(); this.armed=true; return }      // link del menu / ritorno in cima: comandano loro
    if(!this.can()){ this.off(); return }
    // schermo intero (prompt 09c) e poco dopo l'uscita: pagina ferma su Play mentre il browser cambia grandezza, niente sgancio; poi resta agganciata
    if(Fs.active()){ this.on=true; this.armed=true; this.deaf=false; this.acc=0; this.v=0; this.extT=-9; this.y=sec; if(Math.abs(sy-sec)>.5) this.put(sec); return }
    if(!this.on){ if(far) this.armed=true; if(!this.armed||far) return; this.hook(sy,sec) }
    // spostata da fuori (barra di scorrimento, PagGiù, slancio del dito su iPhone): lontano = sgancio; vicino = si aspetta che finisca e si torna
    if(Math.abs(sy-this.set_)>1){ this.extT=t; this.y=sy; this.v=0; this.set_=sy; if(far){ this.off(); this.armed=false; return } }
    this.acc*=Math.exp(-dt/SNAP_FORGET);
    if(t-this.extT<.12) return;
    const goal=sec+SNAP_GIVE*vh*Math.max(-1,Math.min(1,this.acc/(SNAP_RELEASE*vh))), x0=this.y-goal;
    if(RM||SNAP_TIME<=0){ this.y=goal; this.v=0 }
    else { const w=6/SNAP_TIME, e=Math.exp(-w*dt), c=this.v+w*x0, x=(x0+c*dt)*e;   // molla smorzata critica (soluzione esatta: niente rimbalzi)
      this.v=(this.v-w*c*dt)*e; this.y=goal+x; if(Math.abs(x)<.3&&Math.abs(this.v)<4){ this.y=goal; this.v=0 } }
    if(Math.abs(this.y-sy)>.05) this.put(this.y);
    if(this.deaf&&Math.abs(this.y-sec)<2&&t-this.lastIn>SNAP_PAUSE) this.deaf=false } };
addEventListener('wheel',e=>{ if(!Snap.on||e.ctrlKey) return; if(e.cancelable) e.preventDefault();
  Snap.input(e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?innerHeight:1),'wheel') },{passive:false});
let snapTY=null, snapCtl=false;
addEventListener('touchstart',e=>{ snapTY=e.touches.length===1?e.touches[0].clientY:null; snapCtl=!!(e.target.closest&&e.target.closest('#touchpad,.pctl,.qr,button,a')) },{passive:true});
addEventListener('touchmove',e=>{ if(!Snap.on||snapTY==null||e.touches.length!==1) return; if(e.cancelable) e.preventDefault();
  const y=e.touches[0].clientY, d=snapTY-y; snapTY=y; if(!snapCtl) Snap.input(d,'touch') },{passive:false});   // leve e pulsanti di gioco non contano
addEventListener('touchend',()=>{ snapTY=null });
// tasti di gioco: agganciata, frecce e Spazio non fanno mai scorrere la pagina (WASD non scorre comunque)
addEventListener('keydown',e=>{ if(!Snap.on||e.defaultPrevented) return;   // a schermo intero anche PagSu/PagGiù/Home/Fine
  if((['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' ','Spacebar'].includes(e.key)||(Fs.active()&&['PageUp','PageDown','Home','End'].includes(e.key)))&&!(e.target.closest&&e.target.closest('input,textarea,select,[contenteditable]'))) e.preventDefault() });

/* ---------- suono (spento finché non lo si accende) ---------- */
$('#soundBtn').addEventListener('click',()=>{ Snd.on=!Snd.on; if(Snd.on){ Snd.init(); Snd.ready(); Mixer.set(true); Snd.tick(.2) } else Mixer.set(false); const b=$('#soundBtn'); b.setAttribute('aria-pressed',Snd.on); b.textContent=Snd.on?'Sound on':'Sound off' });

// motore dei robot (passaggi, footer, Run), cori della Run e audio della partita: dopo che i robot si sono mossi (prompt 17)
function sounds(dt){
  const run=Match.phase==='run'&&!!Match.onScreen, robots=[...Comp.bots.values()].map(b=>[b.r,b.visible]);
  if(Match.robot) robots.push([Match.robot,run]);
  Motor.update(dt,robots); RunAudio.update(dt,Match.u,run);
  PlayAudio.update(dt,Game,Match.phase,!!Match.onScreen);
}

/* ---------- qualità adattiva e contatore fps (?fps) ---------- */
const FPS={show:/[?&]fps/.test(location.search), n:0, t:0, acc:0, last:'', ft:[], lowT:0};
if(FPS.show) $('#fps').hidden=false;
const quality={ by:{run:{max:9},game:{max:9},page:{max:9}}, cur:'page',
  key(){ if(!Match.ready||!Match.el) return 'page'; const r=Match.el.getBoundingClientRect(); return !(r.top<innerHeight&&r.bottom>0)?'page':Match.phase==='game'?'game':'run' },
  apply(key){ this.cur=key; const m=this.by[key].max; if(m!==S3.dprMax){ S3.dprMax=m; S3.resize() } },
  // al cambio di scena si passa subito alla risoluzione di quella scena
  sync(){ const k=this.key(); if(k!==this.cur) this.apply(k) } };
function perf(dt){ FPS.ft.push(dt); if(FPS.ft.length>90) FPS.ft.shift(); FPS.acc+=dt; FPS.n++;
  if(FPS.acc>=1){ const fps=FPS.n/FPS.acc, sc=Match.phase+(Match.phase==='run'?' u='+Match.u.toFixed(1):'');
    if(FPS.show) $('#fps').textContent=`${fps.toFixed(0)} fps · ${sc} · dpr ${S3.dpr.toFixed(2)} · crowd ${Match.std?Match.std.crowd.count:0}`;
    // risoluzione separata per lo stadio (scena pesante) e per la partita (scena leggera): se lo stadio fatica, il campo di gioco resta nitido.
    // sotto 50 fps per 2 s: nello stadio prima meno folla, poi meno pixel (mai sotto 1,25× sugli schermi ad alta densità);
    // sopra 57 fps per 5 s la risoluzione risale, ma non torna per 30 s al livello che aveva appena fatto calare gli fps (niente altalena)
    const vis=Match.el&&Match.el.getBoundingClientRect().top<innerHeight&&Match.el.getBoundingClientRect().bottom>0, key=quality.key();
    if(vis&&S3.ok){ const floor=Math.min(S3.dprTarget,(devicePixelRatio||1)>1.2?1.25:1), t=performance.now(), Q=quality.by[key];
      if(fps<50){ FPS.lowT++; FPS.hiT=0; if(FPS.lowT>=2){ FPS.lowT=0;
          if(key==='run'&&Match.std&&Match.std.crowd.count>Match.std.crowdMin){ Match.std.crowd.count=Math.max(Match.std.crowdMin,Math.floor(Match.std.crowd.count*.8)) }
          else if(S3.dpr>floor+.01){ Q.block={lvl:S3.dpr,until:t+30000}; Q.max=Math.max(floor,S3.dpr-.25); quality.apply(key) } } }
      else if(fps>57){ FPS.lowT=0; FPS.hiT=(FPS.hiT||0)+1;
        const up=Math.min(S3.dprTarget,S3.dpr+.25), blocked=Q.block&&t<Q.block.until&&up>=Q.block.lvl-.01;
        if(FPS.hiT>=5&&S3.dpr<S3.dprTarget-.01&&!blocked){ FPS.hiT=0; Q.max=up; quality.apply(key) } }
      else { FPS.lowT=0; FPS.hiT=0 } }
    FPS.acc=0; FPS.n=0 } }

/* ---------- avvio ---------- */
async function boot(){
  Cursor.init(); RunAudio.load(); PlayAudio.load(); UiAudio.load(); Motor.load();
  await document.fonts.load('114 20px AS').catch(()=>{});
  Hero.init(); Wipes.init(); Foot.init();
  Foot.onTop=done=>{ Match.bypass=true; Match.unlock(); const fin=()=>{ Match.bypass=false; Match.lastTop=null; done() };
    // velocità costante con rampe brevi (20 % del tempo all'inizio e alla fine): con la curva di Lenis (easeOutExpo) gli
    // ultimi ~2,6 s coprivano solo l'ultimo tratto, cioè il passaggio arancio ↔ nero, e la risalita sembrava bloccarsi lì
    const RA=.2, VM=1/(1-RA), even=t=>t<RA?VM*t*t/(2*RA):t>1-RA?1-VM*(1-t)*(1-t)/(2*RA):VM*(t-RA/2);
    if(lenis) lenis.scrollTo(0,{duration:3.2,easing:even,force:true,onComplete:fin}); else { scrollTo({top:0,behavior:'smooth'}); setTimeout(fin,3000) } }; Weight.init(); Pinch.init(); Glyphs.init(); Game.init();
  Fs.init(); Fs.onLayout=()=>Score.layout();   // schermo intero già al clic (prompt 28): risultato subito alla grandezza giusta
  for(const ev of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(ev,()=>Score.layout());   // dopo Fs (classe html.fs già messa): risultato subito alla grandezza giusta (prompt 25 b)
  Game.onOver=()=>Fs.exit();              // schermo intero: a fine partita (dopo VICTORY/DRAW e le schede) si esce da soli
  if(S3.init($('#gl'))){ Comp.init(); try{ await loadRobot() }catch(e){ console.warn('[3D] robot non caricato',e); S3.ok=false; $('#gl').style.display='none' } }
  // fari del robot 3D dal telefono (prompt 21a): colori, effetti e luminosità come il firmware del robot vero (lights.js)
  Lights.init({ robot:slot=>slot==='A'?Match.robot:Match.robotB, def:()=>ORANGE_HEX,
    cmd:slot=>{ const R=Game[slot], t=performance.now()/1000; return R&&R.remote&&t-R.cmdT<1?firmware(R.remote[0],R.remote[1]):[0,0] } });
  Game.onLight=(slot,cmd,arg)=>Lights.msg(slot,cmd,arg);
  // display 5×5 della micro:bit dal telefono (prompt 21b): disegni e animazioni come il firmware, lettera di default (display.js)
  Display.init({ robot:slot=>slot==='A'?Match.robot:Match.robotB, on:()=>Match.phase==='game' });
  Game.onDisplay=(slot,cmd,arg)=>Display.msg(slot,cmd,arg); Lights.onArrow=(slot,dir,lit)=>Display.arrow(slot,dir,lit);
  await Match.init(lenis);
  // link d'invito di una partita online (prompt 38): …/?online=<stanza>&b=<broker>#match → questa pagina entra nella stanza
  { const q=new URLSearchParams(location.search), room=(q.get('online')||'').replace(/[^a-z0-9]/gi,'').slice(0,12); if(room) Game.join(room,+q.get('b')||0) }
  html.classList.add('ready');
  let last=performance.now(), snapWas=false;
  const loop=t=>{
    const raw=Math.max(0,(t-last)/1000), dt=Math.min(.05,raw); last=t;
    if(lenis) lenis.raf(t);
    Snap.update(dt);                                   // aggancio di Play: dopo Lenis, prima di ogni lettura della pagina
    if(snapWas&&!Snap.on) Game.autoPause(); snapWas=Snap.on;   // prompt 27b: uscita dall'inquadratura agganciata della partita → pausa
    headMeasure(); Cursor.update(); Wipes.update(dt); header(); Hero.update(dt); Foot.update(dt); Match.update(dt); Lights.update(); Display.update();
    sounds(dt);
    if(S3.ok){ quality.sync(); S3.begin(); Match.render(); Comp.render(); S3.end() }
    perf(Math.min(raw,1)); requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  let rt=0; addEventListener('resize',()=>{ Score.layout(); clearTimeout(rt);   // risultato subito, senza aspettare (prompt 25 b)
    rt=setTimeout(()=>{ S3.resize(); Hero.layout(); Wipes.layout(); Glyphs.layout(); Score.layout(); Band.layout(); Game.sync() },120) });
  if(location.hash) setTimeout(()=>go(location.hash),300);
}
boot();
