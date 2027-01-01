/* =====================================================================
   sections.js — capitoli 2D: apertura, passaggi di colore, Weight, Glyphs (Glyphs · Features · Technical), crediti.
   Tutto sulla griglia di 12 colonne; testo disegnato con i contorni veri del font quando serve precisione.
   ===================================================================== */
import { G, GD, ORANGE, GRID, clamp, lerp, f2, esc, marksSVG, isChar } from './font.js';
import { Comp, YAW_R, YAW_L, TILT } from './companion.js';

export const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
export const now=()=>performance.now()/1000;
export const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeIO=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
export const U=()=>innerWidth<960?innerWidth/390:Math.min(innerWidth,1920)/1440;
export const isPhone=()=>innerWidth<960;
export const pinP=el=>{ const r=el.getBoundingClientRect(), L=r.height-innerHeight; return L>0?clamp(-r.top/L,0,1):0 };
export const inView=(el,m=0)=>{ const r=el.getBoundingClientRect(); return r.bottom>-m&&r.top<innerHeight+m };
const setVB=(svg,W,H)=>svg.setAttribute('viewBox',`0 0 ${f2(W)} ${f2(H)}`);
const sz=el=>{ const r=el.getBoundingClientRect(); return {w:r.width,h:r.height} };
const lw=()=>Math.max(1,1.5*U());
// una riga di testo come path SVG (avanzamento monospaziato 640), x = bordo dell'avanzamento
function rowPath(str,w,x,base,size,tr=0){ const s=size/1000; let d='', ox=x; for(const ch of str){ const g=G.get(ch,w); if(g&&!g.empty) d+=G.d(g,ox,base,s); ox+=((g?g.adv:640)+tr)*s } return d }

/* =====================================================================
   APERTURA — "Autoscape" su una riga a tutta larghezza; peso = x del mouse (50 a sinistra, 140 a destra)
   ===================================================================== */
export const HERO_TR=w=>lerp(-110,-70,clamp((w-50)/90,0,1));   // spaziatura del titolo (unità): ~30 unità tra le lettere a ogni peso
export const Hero={
  w:114, tw:114, x:null,
  init(){ this.svg=$('#heroWord'); this.svg.innerHTML='<path/>'; this.p=this.svg.firstChild;
    addEventListener('pointermove',e=>{ if(e.pointerType==='touch'&&!this.drag) return; if(!inView($('#intro'))) return; this.tw=lerp(50,140,clamp(e.clientX/innerWidth,0,1)) });
    const intro=$('#intro'); intro.addEventListener('pointerdown',e=>{ if(e.pointerType==='touch'){ this.drag=true; this.tw=lerp(50,140,clamp(e.clientX/innerWidth,0,1)) } });
    addEventListener('pointerup',()=>{ this.drag=false });
    this.layout() },
  // px per unità del font quando la parola (dall'inchiostro della A a quello della e) riempie la larghezza
  sc(w){ const gA=G.get('A',w), gE=G.get('e',w); return this.W/(8*(640+HERO_TR(w))+gE.maxX-gA.minX) },
  layout(){ const {w}=sz(this.svg); if(!w) return; this.W=w; const H=900*this.sc(50); this.H=H; setVB(this.svg,w,H); this.svg.style.height=H+'px'; this.key='' },
  update(dt){ if(!inView($('#intro'))) return; this.w+=(this.tw-this.w)*Math.min(1,dt*6); const w=Math.round(this.w*4)/4; if(w===this.key) return; this.key=w;
    // la A tocca il margine sinistro, la e quello destro; sotto la discendente della p resta esattamente il margine (padding della sezione)
    const sc=this.sc(w), gA=G.get('A',w), gp=G.get('p',w);
    this.p.setAttribute('d',rowPath('Autoscape',w,-gA.minX*sc,this.H+gp.minY*sc,1000*sc,HERO_TR(w))) },
};

/* =====================================================================
   PASSAGGI DI COLORE — legati allo scorrimento ma lenti e smorzati. Ordine dei livelli: il colore NUOVO sotto (nella
   sezione), il colore VECCHIO sopra (strato fisso #wipeTop), il robot sopra tutti e due (tela 3D). Nella tela un piano
   invisibile alla profondità tra le due punte della forcella nasconde ciò che sta dietro al colore vecchio: la punta vicina
   passa davanti, la punta lontana dietro, il corpo resta tutto sul colore nuovo, come se il robot trascinasse lo schermo.
   ===================================================================== */
// ▼ valori da regolare
export const WIPE={
  scroll:1.8,      // altezze dello schermo di scorrimento per un passaggio completo
  lead:.08,        // parte iniziale/finale della zona in cui il robot non si muove ancora (frazione)
  follow:16,       // aggancio allo scorrimento (1/s): alto = il robot si ferma quasi subito quando si smette di scorrere
  maxSpeed:2.5,    // velocità massima (frazione del passaggio al secondo): serve solo contro i salti (barra di scorrimento, link)
  ease:.3,         // curva: 0 = velocità costante, 1 = smoothstep pieno. Basso = niente scatto a metà schermo
  // ripresa prospettica vera: camera ferma al centro dello schermo, il robot guida su un arco che si avvicina a chi guarda
  lens:1,          // distanza della camera in larghezze di schermo (1 ≈ 53° di campo orizzontale; più basso = più grandangolo)
  near:1.1,        // ingrandimento quando passa al centro (più vicino della pagina: "esce" dallo schermo)
  far:.95,         // ingrandimento agli estremi, fuori schermo (più lontano: "rientra" nello schermo)
                   // fisica: più differenza tra near e far = più sterzata verso la camera (si vede di più muso/retro)
  // bordo del colore vecchio: calcolato in companion.js grip() (tra il davanti del corpo e la punta lontana della forcella)
};
const smooth=t=>t*t*(3-2*t);
export const Wipes={
  list:[],
  init(){ const top=document.createElement('div'); top.id='wipeTop'; top.setAttribute('aria-hidden','true'); document.body.appendChild(top); this.top=top;
    for(const el of $$('.wipezone')){ const to=el.dataset.wipe, dir=+el.dataset.dir, st=el.querySelector('.stick'), title=el.dataset.title;
      const tc0=getComputedStyle(el).color, tc1=to==='#000'?'#fff':'#000';
      el.style.setProperty('--len',`calc(100vh + ${(WIPE.scroll/(1-2*WIPE.lead)*100).toFixed(1)}vh)`);
      // sotto (nella sezione): colore nuovo + titolo; sopra (strato fisso): colore vecchio + titolo, ritagliato davanti al robot
      const bg0=getComputedStyle(el).backgroundColor; st.style.background=to;
      st.innerHTML=`<div class="wtitle" style="--tc:${tc1}"><svg><path fill="currentColor"/></svg></div>`;
      const paint=document.createElement('div'); paint.className='paint'; paint.style.setProperty('--to',bg0); paint.hidden=true;
      paint.innerHTML=`<div class="pi"><div class="wtitle" style="--tc:${tc0}"><svg><path fill="currentColor"/></svg></div></div>`; top.appendChild(paint);
      this.list.push({el,st,dir,title,paint,pi:paint.firstChild,id:el.id,to,from:el.dataset.theme,next:to==='#000'?'black':'white',svgs:[st.querySelector('svg'),paint.querySelector('svg')],e:0,f:0}) }
    this.layout() },
  layout(){ for(const w of this.list){ const W=innerWidth-2*(isPhone()?14*U():28*U()), n=w.title.length, size=Math.min(W/(n*.64),innerHeight*.5/.7), H=size*.95, s=size/1000;
      const gF=G.get(w.title[0],135), d=rowPath(w.title,135,-gF.minX*s,size*.72,size); w.H=H; w.base=size*.72;
      for(const sv of w.svgs){ setVB(sv,W,H); sv.style.height=H+'px'; sv.firstChild.setAttribute('d',d) } } },
  active:null,
  update(dt=1/60){ let act=null; const W=innerWidth, H=innerHeight, L=Comp.len(), s=Comp.scale(), D=W*WIPE.lens, dpr=devicePixelRatio||1;
    /* pavimento: u = lungo lo schermo, v = verso chi guarda (px). È inclinato di TILT, quindi avvicinarsi = scendere
       un poco e venire avanti. Profondità di un punto: z = v·cos(TILT) → ingrandimento D/(D−z). */
    const cT=Math.cos(TILT), sT=Math.sin(TILT), vN=D*(1-1/WIPE.near)/cT, vF=D*(1-1/WIPE.far)/cT, U=(W/2)/WIPE.far+1.5*L;
    Comp.setLens(D);
    // 1) tutte le letture prima di qualunque scrittura: un solo calcolo del layout per fotogramma
    for(const w of this.list){ w._r=w.el.getBoundingClientRect(); w._sr=w.st.getBoundingClientRect(); w._tt=w.svgs[0].getBoundingClientRect().top }
    // 2) scritture
    // robot del footer che accompagna in cima: i passaggi seguono lo scorrimento senza ritardo e senza robot (il colore
    // cambia alla velocità della pagina, nessun rallentamento, la risalita dura uguale)
    const rush=Foot.st==='escort';
    for(const w of this.list){ const b=Comp.get(w.id), r=w._r, sr=w._sr, len=r.height-H;
      const target=clamp(((len>0?clamp(-r.top/len,0,1):0)-WIPE.lead)/(1-2*WIPE.lead),0,1);
      // fuori dallo schermo: si allinea subito allo scorrimento
      if(r.bottom<0||r.top>H){ w.f=target; if(!w.paint.hidden) w.paint.hidden=true; Comp.place(b,0,0,0,{vis:false}); w.edgeK=target>=1?1:0; w._u=null; continue }
      // aggancio stretto allo scorrimento (Lenis è già morbido): quando si smette di scorrere il robot si ferma subito.
      // La velocità massima interviene solo nei salti; se la sezione sta già uscendo recupera più in fretta.
      const vmax=WIPE.maxSpeed*(sr.top<-2||sr.top>2?4:1)*dt, k=1-Math.exp(-WIPE.follow*dt);
      w.f=clamp(w.f+clamp((target-w.f)*k,-vmax,vmax),0,1); if(rush||Math.abs(target-w.f)<1e-4) w.f=target;
      // velocità quasi costante: solo un accenno di accelerazione all'inizio e alla fine
      const e=lerp(w.f,smooth(w.f),WIPE.ease);
      /* traiettoria fisica: un arco sul pavimento. Entra da lontano (più piccolo), al centro passa più vicino della pagina
         (più grande, di profilo perfetto) e si allontana. Il robot sterza lungo l'arco (direzione = tangente), e la camera
         prospettica fa il resto: a sinistra si vede il muso, al centro il fianco, verso la fine il retro. */
      const u=w.dir*(2*e-1)*U, v=vF+(vN-vF)*Math.sin(Math.PI*e), du=w.dir*2*U, dv=(vN-vF)*Math.PI*Math.cos(Math.PI*e);
      const yaw=Math.atan2(-dv,du), yA=w._tt+w.base+L*.12;            // yA = linea su cui corre il robot a profondità 0 (base del titolo)
      const world=(uu,vv)=>[W/2+uu,-yA-vv*sT,vv*cT];
      const [X,Y,Z]=world(u,v);
      Comp.placeWorld(b,X,Y,Z,yaw,{vis:!rush&&w.f>0&&w.f<1});
      // il bordo del colore vecchio passa tra le due punte della forcella (companion.js grip), proiettate davvero dalla camera
      const edge=Math.round(clamp(Comp.grip(b,X,Y,Z,yaw,w.dir),0,W)*dpr)/dpr;
      // ruote: avanzamento lungo l'arco; in curva la ruota esterna fa più strada di quella interna (trazione differenziale)
      if(rush) w._u=null; else if(w._u!=null){ const ds=Math.hypot(u-w._u,v-w._v)/s*Math.sign(e-w._e||0); let dth=yaw-w._yaw; dth=Math.atan2(Math.sin(dth),Math.cos(dth));
        const half=b.r.track/2; b.r.roll(ds-half*dth,ds+half*dth) }
      if(!rush){ w._u=u; w._v=v; w._e=e; w._yaw=yaw }
      const clip=w.dir>0?`inset(0 ${f2(W-edge)}px 0 0)`:`inset(0 0 0 ${f2(edge)}px)`;          // parte già col colore nuovo (per il menu)
      /* strato sopra (colore vecchio): invece di un clip-path che obbliga a ridipingere tutto lo schermo a ogni fotogramma,
         lo strato si sposta e il suo contenuto si sposta all'indietro della stessa quantità: solo trasformazioni, che la
         scheda grafica compone senza ridisegnare. Segue lo "stick" in verticale (entra ed esce con la sezione). */
      const ox=w.dir>0?edge:edge-W, tf=`translate3d(${f2(ox)}px,${f2(sr.top)}px,0)`, ti=`translate3d(${f2(-ox)}px,0,0)`;
      const hid=w.f>=1; if(w.paint.hidden!==hid) w.paint.hidden=hid; if(w._tf!==tf){ w._tf=tf; w.paint.style.transform=tf } if(w._ti!==ti){ w._ti=ti; w.pi.style.transform=ti }
      w.clip=clip; w.edge=edge; w.edgeK=w.dir>0?edge/W:1-edge/W; w.sr=sr;
      if(sr.top<=4&&sr.bottom>4) act=w }
    const tv=this.list.some(w=>!w.paint.hidden)?'visible':'hidden'; if(this._tv!==tv){ this._tv=tv; this.top.style.visibility=tv }
    this.active=act;
  },
};

/* =====================================================================
   WEIGHT — un'unica sezione: peso, spaziatura, corpo, testo modificabile; pizzico della mano (facoltativo)
   ===================================================================== */
export const Weight={
  w:114, tr:0, size:96, lh:100,   // lh = interlinea in % del corpo (prompt 24)
  onManual:null,   // avvisato quando peso ('w'), Tracking ('tr') o Leading ('lh') vengono cambiati a mano: il Pinch lascia quel valore (prompt 16c)
  manual(k){ if(this.onManual) this.onManual(k) },
  init(){ this.t=$('#wText'); const wI=$('#wW'); this.size=isPhone()?34:96;
    /* testo modificabile solo come testo semplice (prompt 16 h): incollando, il browser portava dentro gli stili della fonte
       (corpo, spaziatura, peso, font) che valevano più di Tracking/Size/Weight. "plaintext-only" incolla solo il testo; dove non
       esiste, incolla e trascina vengono convertiti qui in testo semplice. In più il CSS (.wtext *) fa ereditare tutto. */
    const t=this.t; let plain=false; try{ t.contentEditable='plaintext-only'; plain=t.contentEditable==='plaintext-only' }catch(e){}
    if(!plain){ t.contentEditable='true';
      const put=(e,txt,x,y)=>{ if(txt==null) return; e.preventDefault();
        if(x!=null&&document.caretRangeFromPoint){ const r=document.caretRangeFromPoint(x,y); if(r){ const s=getSelection(); s.removeAllRanges(); s.addRange(r) } }
        if(!document.execCommand('insertText',false,txt)){ const s=getSelection(); if(!s.rangeCount) return; const r=s.getRangeAt(0); r.deleteContents(); const n=document.createTextNode(txt); r.insertNode(n); r.setStartAfter(n); r.collapse(true); s.removeAllRanges(); s.addRange(r) } };
      t.addEventListener('paste',e=>put(e,(e.clipboardData||window.clipboardData).getData('text/plain')));
      t.addEventListener('drop',e=>put(e,e.dataTransfer&&e.dataTransfer.getData('text/plain'),e.clientX,e.clientY)) }
    // ora che si aggiorna + luogo ricavato dal fuso orario (niente geolocalizzazione): Europe/Zurich → Zurich
    let tz=''; try{ tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'' }catch(e){}
    const place=(tz.split('/').pop()||'here').replace(/_/g,' '); const P=$('#wPlace'); if(P) P.textContent=/^(UTC|GMT|Etc)/i.test(place)||place==='here'?'here':'in '+place;
    const tick=()=>{ const n=$('#wNow'); if(!n) return clearInterval(this.clock); const t=new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false}); if(n.textContent!==t) n.textContent=t }; tick(); this.clock=setInterval(tick,1000);
    wI.addEventListener('pointerdown',()=>this.manual('w'));
    wI.addEventListener('input',()=>{ this.manual('w'); this.w=+wI.value; this.apply() });
    this.sty=styleBar($('#trial .sty'),v=>{ this.manual('w'); this.setW(v) });
    stepper($('#trial .stepper[data-k=tr]'),d=>{ this.manual('tr'); this.tr=clamp(this.tr+d,TRACK.min,TRACK.max); this.apply() },{values:TRV,fmt:fmtTr,get:()=>this.tr,set:v=>{ this.manual('tr'); this.tr=v; this.apply() }});
    stepper($('#trial .stepper[data-k=lh]'),d=>{ this.manual('lh'); this.lh=clamp(this.lh+d,LEAD.min,LEAD.max); this.apply() },{values:LDV,get:()=>this.lh,set:v=>{ this.manual('lh'); this.lh=v; this.apply() }});
    stepper($('#trial .stepper[data-k=sz]'),d=>{ this.size=clamp(Math.round(this.size*(d>0?1.15:1/1.15)),24,isPhone()?160:420); this.apply() },{values:[24,32,48,64,96,128,160,200,260,320,420].filter(v=>!isPhone()||v<=160),get:()=>this.size,set:v=>{ this.size=v; this.apply() }});
    this.apply() },
  setW(w){ this.w=Math.round(w); $('#wW').value=this.w; this.apply() },
  apply(){ const s=this.t.style; s.setProperty('--tw',this.w); s.setProperty('--ttr',(this.tr/1000)+'em'); s.setProperty('--ts',this.size+'px'); s.setProperty('--tlh',this.lh/100);
    $('#wTr').textContent=fmtTr(this.tr); $('#wLh').textContent=this.lh; $('#wSz').textContent=this.size; if(this.sty) this.sty(this.w) },
};
function stepper(el,fn,opt){ el.querySelectorAll('button[data-d]').forEach(b=>b.addEventListener('click',()=>fn(+b.dataset.d)));
  // freccia di destra: tendina con i valori (opt.values, opt.get = valore attuale, opt.set = imposta)
  const dd=el.querySelector('.dd'); if(dd&&opt) dropdown(el,dd,opt) }
// tendina comune a tutta la pagina: si apre sotto il box (el), larga quanto il box, al massimo DD_ROWS voci intere,
// si scorre con rotella/trackpad/dito senza muovere la pagina (data-lenis-prevent + overscroll contain), tastiera ↑ ↓ Invio Esc
const DD_ROWS=6;
function dropdown(el,dd,opt){ const ul=document.createElement('ul'); ul.className='ddl'; ul.setAttribute('role','listbox'); ul.setAttribute('data-lenis-prevent','');
  ul.tabIndex=-1; el.appendChild(ul); const fmt=opt.fmt||(v=>String(v)); let h=0;
  const opts=()=>[...ul.querySelectorAll('button[data-v]')];
  const show=i=>{ const top=i*h, bot=top+h; if(top<ul.scrollTop) ul.scrollTop=top; else if(bot>ul.scrollTop+ul.clientHeight) ul.scrollTop=bot-ul.clientHeight };   // voce i visibile, sempre a voci intere
  const close=(back)=>{ if(!ul.classList.contains('on')) return; ul.classList.remove('on'); dd.setAttribute('aria-expanded','false'); if(back) dd.focus({preventScroll:true}) };
  const open=()=>{ document.querySelectorAll('.ddl.on').forEach(u=>u._close&&u._close()); const cur=opt.get();
    ul.innerHTML=opt.values.map(v=>`<li><button role="option" tabindex="-1" data-v="${v}" aria-selected="${v===cur}">${fmt(v)}</button></li>`).join('');
    ul.style.maxHeight=''; ul.classList.add('on'); dd.setAttribute('aria-expanded','true');
    const bs=opts(); h=bs[0].getBoundingClientRect().height; const bw=ul.offsetHeight-ul.clientHeight;      // altezza di una voce + bordo della lista
    const vh=window.visualViewport?visualViewport.height:innerHeight, gap=ul.getBoundingClientRect().top-el.getBoundingClientRect().bottom;
    const room=vh-ul.getBoundingClientRect().top-gap-bw;                                                      // spazio fino al fondo dello schermo
    const rows=Math.max(1,Math.min(bs.length,DD_ROWS,Math.floor(room/h)));                                    // più corta se non sta, sempre a voci intere
    ul.style.maxHeight=(rows*h+bw)+'px';
    const i=Math.max(0,bs.findIndex(b=>b.getAttribute('aria-selected')==='true'));                          // voce scelta al centro, ma a voci intere
    ul.scrollTop=Math.max(0,i-Math.floor(rows/2))*h; bs[i].focus({preventScroll:true}); show(i) };
  ul._close=()=>close(false);
  dd.addEventListener('click',e=>{ e.stopPropagation(); ul.classList.contains('on')?close(false):open() });
  ul.addEventListener('click',e=>{ const b=e.target.closest('button[data-v]'); if(!b) return; e.stopPropagation(); opt.set(+b.dataset.v); close(true) });
  ul.addEventListener('keydown',e=>{ const bs=opts(), i=bs.indexOf(document.activeElement);
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); const j=Math.max(0,Math.min(bs.length-1,(i<0?0:i)+(e.key==='ArrowDown'?1:-1))); bs[j].focus({preventScroll:true}); show(j) }
    else if(e.key==='Enter'||e.key===' '){ e.preventDefault(); if(i>=0){ opt.set(+bs[i].dataset.v); close(true) } }
    else if(e.key==='Escape'){ e.preventDefault(); close(true) } });
  addEventListener('click',e=>{ if(!el.contains(e.target)) close(false) }); addEventListener('keydown',e=>{ if(e.key==='Escape') close(false) }) }
/* stili predefiniti (prompt 13): le tre istanze del font (fvar: 50, 100, 140; nel file si chiamano solo coi numeri)
   coi nomi del PDF di Lineto. Clic = lo slider va a quel peso; uno stile è acceso solo se il peso coincide. */
export const STYLES=[['Light',50],['Regular',100],['Bold',140]];
function styleBar(box,set){ box.innerHTML=STYLES.map(([n,v])=>`<button type="button" data-w="${v}" aria-pressed="false">${n}</button>`).join('');
  box.addEventListener('click',e=>{ const b=e.target.closest('button[data-w]'); if(b) set(+b.dataset.w) });
  const bs=[...box.querySelectorAll('button')]; return w=>bs.forEach(b=>b.setAttribute('aria-pressed',+b.dataset.w===Math.round(w))) }
// tracking: da −150 a +200 a passi di 10 (0 = predefinito; prompt 23: minimo −50 → −150)
export const TRACK={min:-150,max:200,step:10}; const TRV=[]; for(let v=TRACK.min;v<=TRACK.max;v+=TRACK.step) TRV.push(v);
// interlinea del Trial (prompt 24): da 70 a 200 % del corpo a passi di 10 (100 = righe che si toccano, com'era prima)
export const LEAD={min:70,max:200,step:10}; const LDV=[]; for(let v=LEAD.min;v<=LEAD.max;v+=LEAD.step) LDV.push(v);
const fmtTr=v=>(v>0?'+':v<0?(G.has('−')?'−':'-'):'')+Math.abs(v);

/* =====================================================================
   GLYPHS — schede come Lineto: Glyphs · Features · Technical. A sinistra (fissa) il riquadro del poster: la coppia
   del carattere scelto con nodi e maniglie e le linee metriche; peso e spaziatura con gli stessi controlli di Weight.
   ===================================================================== */
const FEATS=[
  ['ss01','Stylistic set 1','Mr Grants Jam'],['ss02','Stylistic set 2','QUIZ Q'],['ss03','Stylistic set 3','A & B'],
  ['case','Case-sensitive forms','(GO)-[A]:'],['frac','Fractions','1/2 3/4'],['ordn','Ordinals','No. 1a 2o'],['liga','Ligatures','fi fl'],
  ['sups','Superscript','m2 x3',true],['sinf','Scientific inferiors','H2O CO2',true]];
export const Glyphs={
  sel:'a', fixed:'a', w:114, tr:0,
  /* tutti i glifi del file del font (prompt 12): quelli con Unicode (chiave = il carattere) e quelli senza (chiave = nome del glifo, GD.n).
     Gruppi delle feature con i nomi OpenType che usa Lineto nella scheda Technical; il resto come prima. Ogni glifo una volta sola. */
  groups(){ const ch=cp=>String.fromCodePoint(cp), nm=k=>(isChar(k)?GD.g[k.codePointAt(0)]:GD.n[k]).n;
    const enc=Object.keys(GD.g).map(Number).filter(cp=>cp>32&&cp!==0xA0&&cp!==0xAD).sort((a,b)=>a-b).map(ch), keys=[...enc,...Object.keys(GD.n)];
    const SUP={uni2070:0,uni00B9:1,uni00B2:2,uni00B3:3};
    const FG=[['Superscript',n=>/^uni(00B[239]|207\d)$/.test(n),n=>SUP[n]??+n.slice(-1)],['Subscript',n=>/^uni208\d$/.test(n)],
      ['Numerators',n=>/\.numr$/.test(n)],['Denominators',n=>/\.dnom$/.test(n)],['Fractions',n=>/^(fraction|fraction\.afrc|onequarter|onehalf|threequarters)$/.test(n)],
      ['Ordinals',n=>/^(ordfeminine|ordmasculine|uni2116)$/.test(n)],['Standard Ligatures',n=>/^f_[il]$/.test(n)],
      ['Glyph Composition / Decomposition',n=>/^(fi|fl|dotlessi|uni0237|gravecomb|acutecomb|tildecomb|uni03[0-2][0-9A-F](\.alt)?)$/.test(n)],
      ['Case-Sensitive Forms',n=>/\.case$/.test(n)],['Localized Forms',n=>/\.locl|^uni(004A|006A)0301$/.test(n)],
      ...[1,2,3].map(i=>['Stylistic Set '+i,n=>n.endsWith('.ss0'+i)])].map(([t,test,key])=>[t,[],test,key]);
    const prio=[...FG.slice(-3),...FG.slice(0,-3)];   // le alternative .ss0N vanno nel loro set anche se sono numr/dnom/apici
    const up=[],lo=[],fig=[],pun=[],upA=[],loA=[],oth=[];
    for(const k of keys){ const f=prio.find(x=>x[2](nm(k))); if(f){ f[1].push(k); continue }
      if(!isChar(k)){ oth.push(k); continue }
      const cp=k.codePointAt(0); if(cp>=65&&cp<=90) up.push(k); else if(cp>=97&&cp<=122) lo.push(k); else if(cp>=48&&cp<=57) fig.push(k); else if(cp<128) pun.push(k);
      else if(/\p{Lu}/u.test(k)) upA.push(k); else if(/\p{Ll}/u.test(k)) loA.push(k); else oth.push(k) }
    for(const f of FG) if(f[3]) f[1].sort((a,b)=>f[3](nm(a))-f[3](nm(b)));
    return [['Uppercase',up],['Lowercase',lo],['Figures',fig],['Punctuation',pun],['Uppercase accents',upA],['Lowercase accents',loA],...FG.map(f=>[f[0],f[1]]),['Symbols',oth]].filter(g=>g[1].length) },
  // celle disegnate dai contorni veri (anche i glifi senza Unicode o che il browser non disegna da soli, es. 8260):
  // solo quelle visibili, e solo quando cambia il peso → la pagina resta fluida con tutti i glifi
  paint(){ if(this._raf) return; this._raf=requestAnimationFrame(()=>{ this._raf=0;
    for(const b of this.vis){ if(b._w===this.w) continue; const g=G.get(b.dataset.c,this.w); b._w=this.w;
      b.querySelector('path').setAttribute('d',g&&!g.empty?G.d(g,(640-g.adv)/2,900,1):'') } }) },
  init(){
    const gs=this.groups(), total=gs.reduce((a,g)=>a+g[1].length,0); this.total=total;
    const chars=Object.keys(GD.g).filter(cp=>cp>32&&cp!=0xA0&&cp!=0xAD).length;   // caratteri con Unicode (per Technical, come prima)
    // etichetta: numero Unicode, o il nome del glifo se non ce l'ha
    $('#pGlyphs').innerHTML=gs.map(([n,list])=>`<div class="gg"><h3>${esc(n)}</h3><div class="ggrid">`+
      list.map(c=>`<button data-c="${esc(c)}" aria-label="${esc(c)}"><i>${esc(isChar(c)?c.codePointAt(0):c)}</i><span><svg viewBox="0 0 640 1000" aria-hidden="true"><path/></svg></span></button>`).join('')+'</div></div>').join('');
    this.vis=new Set(); const io=new IntersectionObserver(es=>{ for(const e of es){ if(e.isIntersecting) this.vis.add(e.target); else this.vis.delete(e.target) } this.paint() },{rootMargin:'300px 0px'});
    $$('#pGlyphs button[data-c]').forEach(b=>io.observe(b));
    // clic/tocco = carattere fisso (arancio); mouse sopra un carattere = anteprima; spazio vuoto o fuori = torna al fisso
    const P=$('#pGlyphs'), at=e=>e.target.closest('button[data-c]');
    P.addEventListener('click',e=>{ const b=at(e); if(b) this.fix(b.dataset.c) });
    P.addEventListener('pointerover',e=>{ if(e.pointerType==='touch') return; const b=at(e); this.show(b?b.dataset.c:this.fixed) });
    P.addEventListener('pointerleave',()=>this.show(this.fixed));
    P.addEventListener('focusin',e=>{ const b=at(e); if(b) this.show(b.dataset.c) });
    // Features: prima / dopo
    $('#pFeatures').innerHTML=`<div class="frow fhead"><span>Feature</span><span>Off</span><span>On</span></div>`+FEATS.map(([f,n,s,part])=>{
      const on=part?esc(s).replace(/(\d)/g,`<span style="font-feature-settings:'${f}' 1">$1</span>`):esc(s);
      return `<div class="frow"><span class="fn">${f} · ${esc(n)}</span><span class="fs">${esc(s)}</span><span class="fs after" style="${part?'':`font-feature-settings:'${f}' 1`}">${on}</span></div>` }).join('');
    // Technical: dati letti dal file del font
    const T=[['Family','LL Autoscape'],['Style','Straight Var'],['Version','1.002'],['Glyphs','529'],['Characters',String(chars+1)],['Axis','wght 50 — 140 (instances 50, 100, 140)'],
      ['Units per em','1000'],['Advance','640, every glyph'],['Cap height','700'],['x-height','500'],['Ascender','1000'],['Descender','−200'],
      ['OpenType','aalt, case, ccmp, dnom, frac, liga, locl, numr, ordn, sinf, ss01, ss02, ss03, subs, sups · mark, mkmk'],
      ['Localised forms','Azerbaijani, Catalan, Crimean Tatar, Kazakh, Marathi, Moldavian, Dutch, Romanian, Tatar, Turkish'],
      ['Designers','Minjong Kim / Lineto (2024), after Cornel Windlin (1996)'],['Engineering','Alphabet, Berlin'],['Foundry','Lineto, Zurich — lineto.com']];
    $('#pTechnical').innerHTML=`<dl class="tech">${T.map(([a,b])=>`<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
    $$('#glyphs [role=tab]').forEach(b=>b.addEventListener('click',()=>{ $$('#glyphs [role=tab]').forEach(x=>x.setAttribute('aria-selected',x===b));
      for(const [k,id] of [['glyphs','pGlyphs'],['features','pFeatures'],['technical','pTechnical']]) $('#'+id).hidden=b.dataset.tab!==k;
      const top=$('#glyphs').getBoundingClientRect().top; if(top<0){ const y=scrollY+top; window.__lenis?window.__lenis.scrollTo(y,{duration:.6}):scrollTo({top:y}) } }));
    const wI=$('#gW'); wI.addEventListener('input',()=>{ this.w=+wI.value; this.apply() });
    this.sty=styleBar($('#glyphs .sty'),v=>{ this.w=v; wI.value=v; this.apply() });
    stepper($('#glyphs .stepper[data-k=gtr]'),d=>{ this.tr=clamp(this.tr+d,TRACK.min,TRACK.max); this.apply() },{values:TRV,fmt:fmtTr,get:()=>this.tr,set:v=>{ this.tr=v; this.apply() }});
    this.apply(); this.fix('a',true) },
  apply(){ $('#glyphs').style.setProperty('--gw',this.w); if(this.vis) this.paint(); $$('#pFeatures .fs').forEach(e=>e.style.letterSpacing=(this.tr/1000)+'em'); $('#gTr').textContent=fmtTr(this.tr); if(this.sty) this.sty(this.w); this.draw() },
  // fix = carattere cliccato (resta arancio nella griglia); show = carattere disegnato nel riquadro grande
  fix(c,force){ if(c!==this.fixed||force){ this.fixed=c; $$('#pGlyphs button.on').forEach(b=>b.classList.remove('on'));
      const b=$(`#pGlyphs button[data-c="${CSS.escape(c)}"]`); if(b) b.classList.add('on') } this.show(c,force) },
  show(c,force){ if(!c||(c===this.sel&&!force)) return; this.sel=c; this.draw() },
  layout(){ this.draw() },
  // estensione verticale e coppia più larga (al peso massimo), calcolate una volta: come Spec.extents del poster
  ext(){ if(this._ext) return this._ext; const PAIRS=[...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>c+c.toLowerCase()),'&@','?!','#%','$€','()','{}','01','§¶','©®','ßæ','Øø','¿¡'];
    let top=0,bottom=0,pair=0; for(const p of PAIRS){ const [a,b]=[...p].map(c=>G.has(c)?G.get(c,140):null); for(const g of [a,b]) if(g&&!g.empty){ top=Math.max(top,g.maxY); bottom=Math.min(bottom,g.minY) }
      if(a&&b&&!a.empty&&!b.empty) pair=Math.max(pair,a.adv+b.maxX-a.minX) }
    return this._ext={top,bottom,pair} },
  // larghezza d'inchiostro di una riga (dal bordo sinistro dell'inchiostro del primo carattere al destro dell'ultimo)
  ink(str,w,size){ const s=size/1000, ch=[...str], a=G.get(ch[0],w), z=G.get(ch[ch.length-1],w); return {left:a.minX*s,right:((ch.length-1)*640+z.maxX)*s} },
  /* riquadro dello specimen IDENTICO al poster (Spec.draw, riquadro 584 × 420 con margine interno 22):
     linee metriche misurate sulle lettere al peso attuale, nomi a sinistra e valori a destra sulla stessa riga,
     coppia centrata sull'inchiostro, linee verticali solo sui bordi dell'inchiostro di ogni lettera, nodi e maniglie arancio */
  draw(){ const svg=$('#gBig'); const W=svg.getBoundingClientRect().width; if(!W) return; const LW0=Math.max(1,2*W/540), z=(W-LW0)/540, H=376*z+LW0; svg.style.height=H+'px'; setVB(svg,W,H);
    const c=this.sel, u=isChar(c), up=c.toUpperCase(), lo=c.toLowerCase(), pair=u&&up!==lo&&G.has(up)&&G.has(lo)?[up,lo]:[c];   // coppia solo se maiuscola e minuscola sono diverse, altrimenti un glifo solo
    const LWp=LW0, PS=11*z, pad=LWp/2, x0=pad, y0=pad, IW=W-2*pad, IH=H-2*pad, w=this.w;   // cornice esattamente sui bordi della colonna
    const chM=9.8*z, fl=chM/.64, capM=fl*.7, wl=114, NAMES=['Ascender','Cap height','X-height','Baseline','Descender'];
    const MIN=G.has('−')?'−':'-', numW=this.ink(MIN+'000',wl,fl).right, labW=Math.max(...NAMES.map(n=>this.ink(n,wl,fl).right)), gx0=x0+PS+labW+PS, GW=x0+IW-PS-numW-PS-gx0;
    const E=this.ext(), top=Math.max(700*1.04,E.top), Hu=top-Math.min(-200,E.bottom), sc=Math.min(GW/(E.pair+TRACK.max),IH/Hu), base=y0+(IH-Hu*sc)/2+top*sc;
    const gl=pair.map(ch=>G.get(ch,w)), bb=ch=>G.has(ch)?G.get(ch,w):null;
    const cH=(bb('H')||{maxY:700}).maxY, xH=(bb('x')||{maxY:500}).maxY, asc=Math.max(...['h','l','d','b'].map(ch=>(bb(ch)||{maxY:0}).maxY)), dsc=Math.min(...['p','q','g'].map(ch=>(bb(ch)||{minY:0}).minY));
    const metrics=[...(asc-cH>12?[['Ascender',asc]]:[]),['Cap height',cH],['X-height',xH],['Baseline',0],['Descender',dsc]];
    const gz=gl[gl.length-1], ink0=gl[0].empty?0:gl[0].minX, ink1=gz.empty?640:gz.maxX, inkW=(gl.length-1)*(640+this.tr)+ink1-ink0;
    let ox=gx0+(GW-inkW*sc)/2-ink0*sc; const vx=[], glyphs=[];
    gl.forEach((g,i)=>{ if(!g.empty){ glyphs.push(`<path d="${G.d(g,ox,base,sc)}" fill="#000"/>`+marksSVG(g,ox,base,sc,{r:4.6*z,q:4*z,lw:f2(1.5*z),col:ORANGE})); vx.push(ox+g.minX*sc,ox+g.maxX*sc) } ox+=(640+(i===0?this.tr:0))*sc });
    const ln=(x1,y1,x2,y2)=>`<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke="${GRID}" stroke-width="${f2(LWp)}"/>`;
    const e=LWp/2; let grid=ln(x0-e,y0,x0+IW+e,y0)+ln(x0-e,y0+IH,x0+IW+e,y0+IH)+ln(x0,y0,x0,y0+IH)+ln(x0+IW,y0,x0+IW,y0+IH);
    { vx.sort((a,b)=>a-b); let last=-1e9; for(const x of vx){ if(x-last<4*z||x<x0+2||x>x0+IW-2) continue; grid+=ln(x,y0,x,y0+IH); last=x } }
    let prevY=-1e9, txt='';
    metrics.map(([n,v])=>[n,base-v*sc,v]).sort((a,b)=>a[1]-b[1]).forEach(([n,y,v])=>{ if(y<y0+1||y>y0+IH-1) return; grid+=ln(x0,y,x0+IW,y);
      const ik=this.ink(n,wl,fl), below=y-prevY<capM+8*z, ty=below?y+capM+5*z:y-5*z; txt+=`<path d="${rowPath(n,wl,x0+PS-ik.left,ty,fl)}"/>`;
      const k=Math.round(v), num=k<0?MIN+(-k):String(k), ir=this.ink(num,wl,fl); txt+=`<path d="${rowPath(num,wl,x0+IW-PS-ir.right,ty,fl)}"/>`; prevY=below?ty:y });
    svg.innerHTML=`<rect width="${f2(W)}" height="${f2(H)}" fill="#fff"/>`+grid+txt+glyphs.join('');
    // glifi senza Unicode: nome del glifo e "—" dove non c'è un valore
    const g=G.get(c,this.w), cp=u?c.codePointAt(0):0, hex=cp.toString(16).toUpperCase(), no='—';
    $('#gInfo').innerHTML=`<dt>Character name</dt><dd>${esc(g&&g.name||c)}</dd><dt>Unicode decimal</dt><dd>${u?cp:no}</dd><dt>Unicode hex</dt><dd>${u?hex.padStart(4,'0'):no}</dd><dt>HTML entity</dt><dd>${u?`&amp;#x${hex};`:no}</dd>`;
  },
};

/* ---------- crediti: il robot entra da destra e si ferma nel footer; cliccandolo si gira verso l'alto (vista dall'alto), accompagna in cima alla pagina ed esce a destra ---------- */
const FOOT_TURN=.6, FOOT_UP=Math.PI/2, FOOT_BACK=.04;   // durata di una girata (s); yaw con la forcella verso la cima (vista dall'alto); retro dietro l'asse (m)
export const Foot={
  st:'idle', t:0, onTop:null,
  init(){ const b=document.createElement('button'); b.className='footbot'; b.setAttribute('aria-label','Back to the top'); $('#credits').appendChild(b); this.btn=b;
    // clic: prima si gira sul posto verso l'alto (vista dall'alto, come una piantina), poi parte lo scorrimento verso la cima
    b.addEventListener('click',()=>{ if(this.st!=='park'&&this.st!=='in') return; const c=Comp.get('foot'); this.st='turn'; this.t=0; this.from={x:c.x,y:c.y,yaw:c.yaw} }) },
  /* gira sul posto (e intanto si sposta da from a x, y): la vista passa da tre quarti (TILT) a dall'alto (π/2) o al contrario;
     ruote in senso opposto, in proporzione alla rotazione (trazione differenziale) */
  spin(b,dt,x,y,yaw1,tilt0,tilt1,next){ this.t=Math.min(1,this.t+dt/FOOT_TURN); const e=easeIO(this.t), F=this.from, wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    const yaw=F.yaw+wrap(yaw1-F.yaw)*e, dth=yaw-b.yaw, nx=lerp(F.x,x,e), ds=(nx-b.x)/Comp.scale()*Math.cos(yaw), h=b.r.track/2;
    b.tilt.rotation.x=lerp(tilt0,tilt1,e); Comp.place(b,nx,lerp(F.y,y,e),yaw,{vis:true,rollAuto:false}); if(dth||ds) b.r.roll(ds-h*dth,ds+h*dth);
    if(this.t>=1){ this.t=0; next() } },
  update(dt){ const el=$('#credits'), r=el.getBoundingClientRect(), b=Comp.get('foot'), L=Comp.len(), M=isPhone()?14*U():28*U(), park=innerWidth-M-L*.75, out=innerWidth+L*1.5;
    if(this.btn&&this._bk!==L+'|'+M){ this._bk=L+'|'+M; Object.assign(this.btn.style,{width:L*1.5+'px',height:L*1.05+'px',right:M*.5+'px',bottom:M*.5+'px'}) }
    const vis=r.top<innerHeight*.9&&r.bottom>0, blink=()=>{ const on=Math.floor(now()*2.5)%2===0; b.r.setLed(on?0xF54128:0xffffff,on?2.2:1.2) };
    // vista dall'alto: il retro del robot sporge ~4 cm dietro l'asse delle ruote → si alza quel tanto che resta tutto nello schermo
    const yUp=innerHeight-M-FOOT_BACK*Comp.scale(), yOut=innerHeight-M;
    if(this.st==='turn'){ this.spin(b,dt,park,yUp,FOOT_UP,TILT,Math.PI/2,()=>{ this.st='escort'; this.lastY=scrollY;
        const done=()=>{ this.st='back'; this.t=0; this.from={x:b.x,y:b.y,yaw:b.yaw} }; if(this.onTop) this.onTop(done); else { scrollTo({top:0,behavior:'smooth'}); setTimeout(done,2500) } }); blink(); return }
    if(this.st==='escort'){ // visto dall'alto, forcella verso la cima: "risale" la pagina piatta, ruote in proporzione ai px scorsi
      const dy=this.lastY-scrollY; this.lastY=scrollY; b.tilt.rotation.x=Math.PI/2; Comp.place(b,park,yUp,FOOT_UP,{vis:true,rollAuto:false}); if(dy) b.r.roll(dy/Comp.scale(),dy/Comp.scale()); blink(); return }
    if(this.st==='back'){ this.spin(b,dt,park,yOut,YAW_R,Math.PI/2,TILT,()=>{ this.st='exit' }); blink(); return }   // in cima: torna di tre quarti, girato verso destra
    b.tilt.rotation.x=TILT;
    if(this.st==='exit'){ this.t=Math.min(1,this.t+dt/1.1); const e=this.t*this.t; Comp.place(b,lerp(park,out,e),yOut,YAW_R,{vis:this.t<1}); blink(); if(this.t>=1) this.st='gone'; return }
    if(!vis){ Comp.place(b,0,0,0,{vis:false}); if(this.st!=='gone') this.st='idle'; this.t=0; return }
    if(this.st==='idle'||this.st==='gone'){ this.st='in'; this.t=0 }
    if(this.st==='in'){ this.t=Math.min(1,this.t+dt/1.3); if(this.t>=1) this.st='park' }
    const x=lerp(out,park,easeIO(this.t)), y=r.bottom-M-L*.1; Comp.place(b,x,y,YAW_L,{vis:true}); blink() },
};
