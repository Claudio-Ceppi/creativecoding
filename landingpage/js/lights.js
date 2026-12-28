/* =====================================================================
   lights.js — i fari del robot 3D comandati dal telefono (prompt 21a).
   Stessa logica del firmware del robot vero (controller/robot-microbit.js, "FARI" ed "EFFETTI FARI"):
   stessi messaggi ("COL:r,g,b#", "LUC:n#", "LUM:n#"), stessi colori, stessi tempi, stesso lato.
   Destra e sinistra viste da chi guida (robot visto da dietro), come nel firmware.
   Differenze volute: cambiando effetto quello nuovo parte subito da capo (sul robot vero il passo in corso
   finisce prima, e lo strobo poteva lasciare i fari spenti); un lampo più corto di un fotogramma si vede
   comunque per un fotogramma. La freccia sul display 5×5 dell'effetto "frecce" passa a display.js (onArrow, prompt 21b).
   ===================================================================== */
const RAINBOW=[0xff0000,0xff6000,0xffd000,0x80ff00,0x00ff40,0x00ffd0,0x0080ff,0x2000ff,0xa000ff,0xff00a0];
const BEAT=[1,0,1,0,0,0,0,0,0,0];       // battito (tu-tum ... tu-tum): 10 passi da 100 ms
const POLICE=[1,0,1,0,2,0,2,0];
const INT=2;                             // intensità del colore scelto dal telefono (come prima: setLed(c,2))
const rgb=c=>[(c>>16)&255,(c>>8)&255,c&255];
const hex=(r,g,b)=>(r<<16)|(g<<8)|b;
const randint=(a,b)=>a+Math.floor(Math.random()*(b-a+1));   // come randint di MakeCode: estremi compresi
const clampI=(v,a,b)=>Math.min(b,Math.max(a,v));

class Lamps{
  constructor(slot){ this.slot=slot; this.col=null; this.lum=100; this.fx=0; this.p=0; this.sub=0; this.next=0;
    this.st={L:[0,0],R:[0,0]}; this.shown='' }
  // stato di un faro = [colore, fattore 0‥1]; il fattore è la luminosità (PWM del LED: luce proporzionale)
  side(s,c,k=1){ this.st[s]=[c,k*this.lum/100] }
  both(c,k=1){ this.side('L',c,k); this.side('R',c,k) }
  off(s){ s?this.side(s,0,0):this.both(0,0) }
  lit(){ return this.st.L[1]>0&&this.st.L[0]!==0||this.st.R[1]>0&&this.st.R[0]!==0 }
  // un passo del ciclo del firmware: imposta i fari e restituisce la pausa (ms)
  step(cmd){
    const p=this.p, c=this.col; let ms=100;
    switch(this.fx){
      case 1:{ let k=p%40; if(k>20) k=40-k; this.both(c,k*5/100); ms=50; break }            // respiro
      case 2: if(p%2===0) this.both(c); else this.off(); ms=300; break;                       // lampeggia
      case 3: if(BEAT[p%10]===1) this.both(c); else this.off(); ms=100; break;                // battito
      case 4: if(p%2===0){ this.side('L',c); this.off('R') } else { this.off('L'); this.side('R',c) } ms=250; break;   // ping pong
      case 5:{ const on=p%2===0, [sx,dx]=cmd(), l=sx<dx-10, r=dx<sx-10;                       // frecce: lampeggia il lato verso cui si curva
        if(l&&on) this.side('L',0xff6e00); else if(l) this.off('L'); else this.side('L',c);
        if(r&&on) this.side('R',0xff6e00); else if(r) this.off('R'); else this.side('R',c);
        Lights.onArrow&&Lights.onArrow(this.slot,l?'L':r?'R':null,on);                       // freccia lampeggiante anche sul display (display.js)
        ms=350; break }
      case 6: this.both(RAINBOW[p%RAINBOW.length]); ms=150; break;                            // arcobaleno
      case 7: this.side('L',RAINBOW[randint(0,9)]); this.side('R',RAINBOW[randint(0,9)]); ms=180; break;   // disco
      case 8:{ const s=POLICE[p%8]; if(s===1) this.both(0xff0000); else if(s===2) this.both(0x0000ff); else this.off(); ms=80; break }   // polizia
      case 9:{ const f=p%7; this.both(f<3?0x00ff00:f<4?0xffa000:0xff0000); ms=500; break }   // semaforo: verde, giallo, rosso
      case 10:{ const k=randint(45,100); this.both(hex(255,randint(60,110),0),k/100); ms=randint(40,140); break }   // candela
      case 11: if(this.sub===0){ this.both(0xffffff); this.sub=1; return 30 }                 // strobo: lampo 30 ms …
        this.off(); this.sub=0; ms=110; break;                                                // … poi buio 110 ms
      default: ms=100;                                                                        // 0 fisso (e numeri sconosciuti): il ciclo non tocca i fari
    }
    this.p++; return ms }
  steady(){ this.both(this.col) }
}

export const Lights={
  lamps:{}, robot:null, cmd:null, def:null, onArrow:null,   // onArrow(slot,'L'|'R'|null,acceso): freccia dell'effetto "frecce" sul display (prompt 21b)
  // robot(slot) → Robot 3D; cmd(slot) → ultimi comandi delle ruote [sx,dx] dopo la curva del firmware (0,0 dopo 1 s);
  // def(slot) → colore di partenza del robot 3D (quello che ha prima del primo messaggio del telefono)
  init({robot,cmd,def}){ this.robot=robot; this.cmd=cmd; this.def=def },
  get(slot){ let L=this.lamps[slot]; if(!L){ L=this.lamps[slot]=new Lamps(slot); L.col=this.def(slot) } return L },
  // messaggio dal telefono, come bluetooth.onUartDataReceived del firmware
  msg(slot,cmd,arg){
    const L=this.get(slot), t=performance.now();
    if(cmd==='COL'){ const c=arg.split(','); if(c.length!==3) return;
      const [r,g,b]=c.map(v=>clampI(parseInt(v)||0,0,255)); L.col=hex(r,g,b);
      if(L.fx>5) this.set(L,0,t);                     // gli effetti con colori propri tornano a "fisso"
      else if(L.fx===0){ L.steady(); this.draw(L,t,true) } }
    else if(cmd==='LUC'){ const n=parseInt(arg); if(!isNaN(n)) this.set(L,n,t) }
    else if(cmd==='LUM'){ const n=parseInt(arg); if(isNaN(n)) return; L.lum=clampI(n,10,100);
      if(L.fx===0){ L.steady(); this.draw(L,t,true) } }
  },
  // nuovo effetto: quello vecchio si ferma subito e il nuovo parte da capo, ora
  set(L,n,t){ L.fx=n; L.p=0; L.sub=0; L.next=t; if(n===0) L.steady(); this.onArrow&&this.onArrow(L.slot,null); this.advance(L,t,true) },
  advance(L,t,force){
    if(t-L.next>1000) L.next=t;                         // pagina rimasta ferma (scheda nascosta): si riparte da adesso
    let flash=null; const cmd=()=>this.cmd(L.slot);
    while(t>=L.next){ L.next+=L.step(cmd); if(L.lit()) flash={L:L.st.L,R:L.st.R} }
    // un lampo acceso e già spento tra due fotogrammi (strobo con fps bassi) si vede comunque per un fotogramma
    this.draw(L,t,force,!L.lit()&&flash?flash:null) },
  draw(L,t,force,over){
    const r=this.robot(L.slot); if(!r) return; const st=over||L.st, key=st.L.join()+'|'+st.R.join();
    if(!force&&key===L.shown) return; L.shown=key;
    r.setLed(st.L[0],INT,'L',st.L[1]); r.setLed(st.R[0],INT,'R',st.R[1]) },
  update(){ const t=performance.now(); for(const s in this.lamps) this.advance(this.lamps[s],t,false) },
};
