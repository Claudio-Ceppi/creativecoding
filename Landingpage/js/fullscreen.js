/* =====================================================================
   fullscreen.js — Play a schermo intero (prompt 09c)
   Va a schermo intero tutta la pagina (la tela 3D #gl sta fuori da #match), con html.fs: niente menu né barra di
   scorrimento, la pagina resta ferma su Play (main.js, Snap). Il campo prende da solo lo spazio (match.js freeArea).
   Entrando i pulsanti in basso sono già fuori dallo schermo (prompt 28). Mouse fermo per FS_IDLE secondi → i pulsanti in basso scendono fuori dallo schermo; un movimento del mouse o un tocco
   li riporta su (i tasti no). Uscita: Esc, il pulsante, o da sola a fine partita (Game.onOver in main.js).
   Dove lo schermo intero non c'è (iPhone) il pulsante non compare.
   ===================================================================== */

/* ---------- valori da regolare ---------- */
export const FS_IDLE=2.5;   // secondi di mouse fermo prima che i pulsanti in basso scendano fuori dallo schermo
export const FS_MSG=2.5;    // secondi in cui resta "Press Esc to exit full screen" prima di svanire
export const FS_FADE=.6;    // durata della dissolvenza del messaggio (s)
const FS_SETTLE=1;          // entrando e uscendo: secondi in cui la pagina resta ferma su Play mentre il browser cambia grandezza
const FS_WAIT=3;            // dopo il clic: secondi al massimo di attesa dell'ingresso vero (animazione di macOS) con la pagina ferma su Play

const d=document, html=d.documentElement, ms=()=>performance.now();
const fsEl=()=>d.fullscreenElement||d.webkitFullscreenElement||null;

export const Fs={
  ok:!!(d.fullscreenEnabled||d.webkitFullscreenEnabled)&&!!(html.requestFullscreen||html.webkitRequestFullscreen),
  on:false, pending:false, onLayout:null, until:0, idleT:0, msgT:0, px:null, py:null,
  // schermo intero, o appena entrati/usciti (il browser sta ancora cambiando la grandezza della finestra)
  active(){ return this.on||ms()<this.until },
  init(){ this.btn=d.getElementById('fsBtn'); this.msg=d.getElementById('fsMsg'); this.sec=d.getElementById('match'); if(!this.btn) return;
    if(!this.ok) return;                                         // pulsante nascosto (attributo hidden nell'HTML)
    this.btn.parentElement.hidden=false; this.msg.style.transition=`opacity ${FS_FADE}s`;
    this.btn.addEventListener('click',()=>{ this.btn.blur(); this.on?this.exit():this.enter() });   // blur: Spazio resta Start/Pausa
    for(const ev of ['fullscreenchange','webkitfullscreenchange']) d.addEventListener(ev,()=>this.change());
    for(const ev of ['fullscreenerror','webkitfullscreenerror']) d.addEventListener(ev,()=>{ if(this.pending) this.pre(false) });
    addEventListener('resize',()=>{ if(ms()<this.until) this.until=Math.max(this.until,ms()+400) });
    // solo il mouse che si muove davvero (Chrome manda "mousemove" finti quando la pagina cambia sotto il puntatore) o un tocco
    addEventListener('pointermove',e=>{ if(!this.on||e.pointerType==='touch') return;
      if(this.px==null){ this.px=e.screenX; this.py=e.screenY; return }   // primo movimento dopo l'ingresso: solo la posizione (può essere finto)
      if(Math.abs(e.screenX-this.px)+Math.abs(e.screenY-this.py)<3) return; this.px=e.screenX; this.py=e.screenY; this.wake() });
    addEventListener('pointerdown',()=>{ if(this.on) this.wake() });
    addEventListener('touchstart',()=>{ if(this.on) this.wake() },{passive:true}) },
  // prompt 28: la disposizione dello schermo intero (niente menu, risultato in alto, pulsanti giù) parte già al clic,
  // non alla fine dell'animazione di macOS (fullscreenchange arriva solo allora); se il browser rifiuta, si torna com'era
  enter(){ this.pre(true); try{ const p=html.requestFullscreen?html.requestFullscreen({navigationUI:'hide'}):html.webkitRequestFullscreen(); if(p&&p.catch) p.catch(()=>this.pre(false)) }catch(e){ this.pre(false) } },
  pre(on){ if(this.on) return; this.pending=on; html.classList.toggle('fs',on); this.px=null;
    clearTimeout(this.waitT); if(on){ this.until=ms()+FS_WAIT*1000; this.hideNow(); this.waitT=setTimeout(()=>{ if(this.pending) this.pre(false) },FS_WAIT*1000) }
    else { this.until=0; this.sec.classList.remove('fs-idle') }
    if(this.onLayout) this.onLayout() },
  exit(){ if(!fsEl()) return; try{ const p=d.exitFullscreen?d.exitFullscreen():d.webkitExitFullscreen(); if(p&&p.catch) p.catch(()=>{}) }catch(e){} },
  change(){ const on=!!fsEl(); if(on===this.on) return; this.on=on; this.pending=false; clearTimeout(this.waitT); this.until=ms()+FS_SETTLE*1000;
    html.classList.toggle('fs',on); this.btn.classList.toggle('exit',on); this.btn.setAttribute('aria-label',on?'Exit full screen':'Full screen');
    clearTimeout(this.idleT); clearTimeout(this.msgT); this.sec.classList.remove('fs-idle'); this.px=null;
    if(on){ this.showMsg(); this.hideNow() } else { this.msg.classList.remove('on'); this.sec.classList.remove('fs-note') } },
  // messaggio accanto al pulsante: compare subito, resta FS_MSG s, svanisce in FS_FADE s
  showMsg(){ const m=this.msg; m.style.transition='none'; m.classList.add('on'); this.sec.classList.add('fs-note'); void m.offsetWidth; m.style.transition=`opacity ${FS_FADE}s`;
    this.msgT=setTimeout(()=>{ m.classList.remove('on'); this.msgT=setTimeout(()=>this.sec.classList.remove('fs-note'),FS_FADE*1000) },FS_MSG*1000) },
  // entrando a schermo intero: pulsanti già giù, di colpo (senza la discesa); tornano col mouse o un tocco
  // prompt 27 b: con le leve sullo schermo (telefono, Keyboard) i comandi restano sempre su, altrimenti le leve sparirebbero mentre si gioca
  levers(){ const t=d.getElementById('touchpad'); return !!t&&!t.hidden },
  // prompt 28b: anche il cursore disegnato (#cur) sparisce di colpo con loro
  hideNow(){ if(this.levers()) return; const el=[this.sec.querySelector('.pctl'),d.getElementById('cur')].filter(Boolean);
    for(const e of el) e.style.transition='none'; this.sec.classList.add('fs-idle'); for(const e of el){ void getComputedStyle(e).opacity; e.style.transition='' } },
  // pulsanti su; dopo FS_IDLE s senza movimenti del mouse scendono fuori dallo schermo
  wake(){ this.sec.classList.remove('fs-idle'); clearTimeout(this.idleT); this.idleT=setTimeout(()=>{ if(this.on&&!this.levers()) this.sec.classList.add('fs-idle') },FS_IDLE*1000) },
};
