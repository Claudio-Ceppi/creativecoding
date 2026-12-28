/* =====================================================================
   pinch.js — Pinch in Trial (prompt 16): usa la camera condivisa (camera.js, Cam).
   - distanza pollice–indice → peso (pizzico chiuso = 50, aperto = 140), misurata SULL'IMMAGINE e divisa per la
     grandezza del palmo sull'immagine (polso, nocca dell'indice, nocca del mignolo): non conta quanto la mano è lontana.
     (prompt 16 f: i punti "in metri" di MediaPipe stimano male la profondità: con pollice e indice che si toccano davano
     7–8 cm, quasi come con le dita aperte → il pizzico chiuso non arrivava mai a 50. Misure sulle foto: dita che si
     toccano 0,18–0,21; pollice in su 0,94; indice in su 1,14; due dita a V 1,22);
   - posizione orizzontale della mano (centro del palmo, nel quadrato mostrato) → Tracking, da TRACK.min a TRACK.max;
   - posizione verticale (prompt 24) → Leading, da LEAD.min a LEAD.max: mano in alto = righe più larghe;
   - il peso dipende SOLO dall'apertura pollice–indice (prompt 16 e): spostando il braccio la mano si gira e MediaPipe
     stima l'apertura un po' diversa, quindi (1) mentre la mano si sposta (centro del palmo o distanza dalla camera)
     il peso resta fermo e riparte PINCH.settle s dopo che la mano si è fermata; (2) da ferma il peso cambia solo
     quando l'apertura cambia più di PINCH.dead (zona morta "a gioco": le piccole derive non passano);
   - morbido: filtro "One Euro" sulle letture (toglie il tremolio da fermi, segue subito i movimenti veloci)
     e poi avvicinamento a ogni fotogramma come il poster (1 − e^(−dt·14));
   - chi comanda (prompt 16c): la mano scrive peso e Tracking SOLO mentre la camera la vede; dopo PINCH.lost s senza mano
     lascia il controllo e i valori restano dove sono. Rientrando parte dai valori attuali e scivola verso la mano
     (PINCH.enter). Un valore cambiato a mano (slider, stili, frecce, tendina, tastiera) resta tuo finché la mano non esce
     e rientra;
   - pulsante: "Pinch off" / "Camera…" / "Pinch on" (pallino arancio); ripremuto spegne la camera;
   - anteprima (prompt 16 d): immagine a due toni nero → arancio del sito, pallini e linea bianchi; il testo del Trial
     non passa mai dietro: wrap() riserva il riquadro della camera (+ un intervallo) con uno spazio flottante
     all'inizio del testo (#wText.camwrap::before, CSS), così le righe vanno a capo prima della camera.
   Senza camera: messaggio sotto il pulsante e Trial funziona come sempre con slider e frecce.
   ===================================================================== */
import { Cam } from './camera.js';
import { $, Weight, TRACK, LEAD } from './sections.js';

export const PINCH={
  closed:.25,   // pollice–indice / grandezza del palmo (sull'immagine): fino a qui (dita che si toccano o quasi) → 50
  open:1.3,     // da qui in su (pollice e indice ben separati) → 140 (prompt 16 g: prima 0,3–0,9, troppo sensibile)
  left:.1, right:.9,   // tratto del quadrato della camera (0‥1, da sinistra) che va da TRACK.min a TRACK.max
  top:.1, bottom:.9,   // tratto del quadrato (0‥1, dall'alto) per il Leading: in alto LEAD.max, in basso LEAD.min (prompt 24)
  follow:24,    // avvicinamento al valore letto (più alto = più pronto, più basso = più morbido; prima 14)
  cutoff:2.5, beta:4,  // filtro One Euro: cutoff = morbidezza da fermi (Hz), beta = prontezza nei movimenti veloci (prima 1 e 1,5)
  still:.8,     // velocità della mano (larghezze del quadrato al secondo) oltre la quale il peso resta fermo: solo spostamenti
                // veloci (prima 0,25: scattava coi piccoli movimenti naturali e il peso rispondeva tardi)
  settle:.1,    // s di mano ferma prima che il peso riparta (prima 0,3)
  dead:.03,     // zona morta dell'apertura (0‥1 = 50‥140: 0,03 ≈ 3 unità di peso; prima 0,05)
  lost:.5,      // s senza mano dopo i quali la mano lascia il controllo
  enter:.8,     // s di ingresso morbido: l'avvicinamento parte da fermo e arriva a "follow"
};
const W0=50, W1=140, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// filtro One Euro (Casiez 2012): poco tremolio da fermi, poco ritardo in movimento; si azzera dopo 0,5 s senza letture
function euro(){ let x=null, dx=0, t0=0; const a=(c,dt)=>1/(1+1/(2*Math.PI*c*dt));
  return (v,t)=>{ if(x==null||t-t0>.5){ x=v; dx=0; t0=t; return v } const dt=Math.max(1e-3,t-t0); t0=t;
    dx+=a(1,dt)*((v-x)/dt-dx); x+=a(PINCH.cutoff+PINCH.beta*Math.abs(dx),dt)*(v-x); return x } }

export const Pinch={
  seq:-1, tw:null, tt:null, tl:null, cw:null, ct:null, cl:null,
  seen:null,          // ultima volta (s) che la mano è stata vista; null = la mano non ha il controllo
  mine:{},            // valori cambiati a mano mentre la mano c'era: { w, tr, lh }
  init(){ this.t=$('#wText'); this.btn=$('#handBtn'); this.lbl=this.btn.querySelector('.lbl'); this.cv=$('#handCv'); this.msg=$('#handMsg'); this.head=$('#head');
    this.u=Cam.user($('#trial'),dt=>this.frame(dt));
    Cam.listen((s,m)=>this.show(s,m));
    addEventListener('resize',()=>this.wrap());
    Weight.onManual=k=>{ this.mine[k]=true };
    this.reset(); this.btn.addEventListener('click',()=>this.toggle()) },
  // spazio riservato nel testo = parte della camera che sta sopra il testo, + un intervallo (= distanza pulsante–camera)
  wrap(){ const t=this.t; if(!this.cv.classList.contains('on')){ t.classList.remove('camwrap'); return }
    const c=this.cv.getBoundingClientRect(), r=t.getBoundingClientRect(), gap=c.top-this.btn.getBoundingClientRect().bottom;
    const right=(c.left+c.right)/2>(r.left+r.right)/2, w=(right?r.right-c.left:c.right-r.left)+gap, h=c.bottom-r.top+gap;
    if(w<=gap||h<=gap){ t.classList.remove('camwrap'); return }
    t.style.setProperty('--camw',w+'px'); t.style.setProperty('--camh',h+'px'); t.style.setProperty('--camside',right?'right':'left');
    t.classList.add('camwrap') },
  toggle(){ if(Cam.state==='loading') return; const on=!(this.u.want&&Cam.state==='on'); this.reset(); Cam.want(this.u,on) },
  reset(){ this.fw=euro(); this.ft=euro(); this.fl=euro(); this.tw=this.tt=this.tl=this.cw=this.ct=this.cl=this.hw=this.pc=null; this.mv=0; this.lockT=-1e9; this.seen=null; this.mine={} },
  show(s,m){ if(s==='error') this.u.want=false;
    const on=s==='on'&&this.u.want;
    this.btn.setAttribute('aria-pressed',on); this.btn.disabled=s==='loading';
    this.lbl.textContent=s==='loading'&&this.u.want?'Camera…':on?'Pinch on':'Pinch off';
    this.cv.classList.toggle('on',on);
    this.msg.textContent=s==='error'?m:''; this.wrap() },
  frame(dt){
    Cam.draw(this.cv,{line:[4,8],only:0,tint:'#F54128',mark:'#fff'});
    // prompt 35: la mano comanda solo mentre il testo del Trial si vede sotto il menu; più in basso (box Specimen)
    // peso, Tracking e Leading non cambiano, così l'altezza del Trial non sposta la pagina
    const r=this.t.getBoundingClientRect(), top=this.head?this.head.getBoundingClientRect().bottom:0, seenText=r.bottom>top&&r.top<innerHeight;
    const now=Cam.now(), here=!!(Cam.fresh()&&Cam.hands[0])&&seenText;
    if(this.seen!=null&&now-this.seen>PINCH.lost) this.reset();      // mano uscita: lascia il controllo
    if(here){ if(this.seen==null) this.reset(); this.seen=now }       // mano (ri)entrata: si riparte da zero
    if(Cam.seq!==this.seq){ this.seq=Cam.seq; const h=Cam.hands[0];
      if(here){
        const P=[0,5,9,13,17], cx=P.reduce((s,i)=>s+h[i].x,0)/5, cy=P.reduce((s,i)=>s+h[i].y,0)/5, t=Cam.now();
        const d2=(a,b)=>Math.hypot(h[a].x-h[b].x,h[a].y-h[b].y), size=(d2(0,5)+d2(0,17)+d2(5,17))/3;   // grandezza del palmo sull'immagine
        const r=d2(4,8)/Math.max(1e-4,size);                                                             // apertura pollice–indice
        // quanto si sta spostando la mano: di lato/in alto/in basso e verso o via dalla camera (palmo che cresce o cala)
        if(this.pc&&t-this.pc.t>0&&t-this.pc.t<.5){ const dt2=t-this.pc.t, v=Math.hypot(cx-this.pc.x,cy-this.pc.y)/dt2+Math.abs(Math.log(size/this.pc.s))/dt2*.5;
          this.mv+=(v-this.mv)*(1-Math.exp(-dt2*15)) }
        this.pc={x:cx,y:cy,s:size,t}; if(this.mv>PINCH.still) this.lockT=t;
        const f=this.fw(clamp((r-PINCH.closed)/(PINCH.open-PINCH.closed),-2*PINCH.dead,1+2*PINCH.dead),t);   // oltre gli estremi: la zona morta non impedisce di arrivare a 50 e 140
        if(t-this.lockT>PINCH.settle){
          if(this.hw==null) this.hw=f; else if(Math.abs(f-this.hw)>PINCH.dead) this.hw=f-Math.sign(f-this.hw)*PINCH.dead;
          this.tw=clamp(this.hw,0,1) }
        this.tt=this.ft(clamp((cx-PINCH.left)/(PINCH.right-PINCH.left),0,1),t);
        this.tl=this.fl(clamp((PINCH.bottom-cy)/(PINCH.bottom-PINCH.top),0,1),t) } }
    if(!here) return;                                                 // mano non vista: i valori non si toccano
    // avvicinamento con ingresso morbido: c = posizione 0‥1 partita dal valore attuale, a = s da quando la mano lo muove
    const glide=(c,to,a)=>c+(to-c)*(1-Math.exp(-dt*PINCH.follow*Math.min(1,a/PINCH.enter)**2));
    let W=Weight.w, T=Weight.tr, L=Weight.lh;
    if(this.tw!=null&&!this.mine.w){
      if(this.cw==null){ this.cw=(W-W0)/(W1-W0); this.aw=0 }
      this.aw+=dt; this.cw=glide(this.cw,this.tw,this.aw); W=Math.round(W0+(W1-W0)*this.cw) }
    if(this.tt!=null&&!this.mine.tr){
      if(this.ct==null){ this.ct=(T-TRACK.min)/(TRACK.max-TRACK.min); this.at=0 }
      this.at+=dt; this.ct=glide(this.ct,this.tt,this.at); T=Math.round(TRACK.min+(TRACK.max-TRACK.min)*this.ct) }
    if(this.tl!=null&&!this.mine.lh){
      if(this.cl==null){ this.cl=(L-LEAD.min)/(LEAD.max-LEAD.min); this.al=0 }
      this.al+=dt; this.cl=glide(this.cl,this.tl,this.al); L=Math.round(LEAD.min+(LEAD.max-LEAD.min)*this.cl) }
    if(W!==Weight.w||T!==Weight.tr||L!==Weight.lh){ Weight.tr=T; Weight.lh=L; Weight.setW(W) } },
};
