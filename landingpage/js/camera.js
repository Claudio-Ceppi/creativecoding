/* =====================================================================
   camera.js — Cam: UN SOLO modulo per camera e mani in tutto il sito (prompt 16).
   - accende la camera una volta sola (un solo permesso): le sezioni che la vogliono la condividono;
   - MediaPipe Hand Landmarker 1.2.2 IN LOCALE (libs/mediapipe, copia identica di riferimento-poster/libs/mediapipe),
     GPU e, se non va, CPU — come il poster; niente CDN, funziona anche offline;
   - MediaPipe legge il quadrato centrale della camera (come il poster: con immagini non quadrate la 1.2.2 proietta male
     i punti), lo stesso quadrato che si vede nelle anteprime;
   - dà i 21 punti di ogni mano (Cam.hands: 0‥1 nel quadrato, specchiati come uno specchio) e i punti in metri (Cam.world);
   - elabora la camera SOLO mentre almeno una sezione che la vuole è visibile sullo schermo, al massimo ~20 volte/s
     (come il poster); fuori dalla sezione la camera resta accesa ma non costa niente;
   - se la camera manca o viene negata: Cam.msg = messaggio da mostrare, la pagina continua senza.
   Uso in una sezione:  const u=Cam.user(sezione, dt=>{ …disegna/legge Cam.hands… });  Cam.want(u,true|false)
   ===================================================================== */
const MP=new URL('../libs/mediapipe/',import.meta.url).href;
export const CAM={
  rate:45,      // ms minimi tra due letture di MediaPipe (~20 al secondo, come il poster)
  hands:2,      // mani da cercare
  conf:.5,      // confidenza minima (come il poster)
  stale:.4,     // s: una mano non più vista da tanto non si disegna (come il poster)
};
export const TIPS=[4,8,12,16,20];   // punte: pollice, indice, medio, anulare, mignolo
const MSG={
  insecure:'Camera needs https or 127.0.0.1',
  denied:'Camera blocked: allow it in the address bar',
  system:'Camera blocked by the system settings',
  nocam:'No camera found',
  busy:'Camera in use by another app',
  model:'Hand tracking failed to load',
};
const why=e=>e&&e.code?e.code
  :e&&(e.name==='NotAllowedError'||e.name==='SecurityError')?(/system/i.test(e.message||'')?'system':'denied')
  :e&&(e.name==='NotFoundError'||e.name==='OverconstrainedError'||e.name==='DevicesNotFoundError')?'nocam'
  :e&&(e.name==='NotReadableError'||e.name==='TrackStartError'||e.name==='AbortError')?'busy':'model';

export const Cam={
  state:'off', err:'', msg:'', video:null, stream:null, lm:null, dev:'', loading:null,
  hands:[], world:[], side:[], t:0, seq:0,
  users:new Set(), subs:new Set(), io:null, raf:0, last:0, lastRun:0,

  // stato: 'off' | 'loading' | 'on' | 'error' (err = codice, msg = testo da mostrare)
  listen(fn){ this.subs.add(fn); fn(this.state,this.msg) },
  set(s,err=''){ this.state=s; this.err=err; this.msg=MSG[err]||''; this.subs.forEach(f=>f(s,this.msg)) },
  now(){ return performance.now()/1000 },

  // una sezione che usa le mani: el = elemento che deve essere visibile, frame(dt) = chiamata a ogni fotogramma
  user(el,frame){ const u={el,frame,want:false,guest:false,vis:false}; this.users.add(u);
    if(!this.io) this.io=new IntersectionObserver(es=>{ for(const e of es) for(const x of this.users) if(x.el===e.target) x.vis=e.isIntersecting; this.wake() });
    this.io.observe(el); return u },
  // la sezione la vuole / non la vuole più: la camera si spegne quando nessuna sezione la vuole.
  // Se resta accesa si avvisa comunque chi ascolta, così ogni pulsante mostra il suo stato (prompt 16b)
  async want(u,on){ u.want=on; if(on) await this.start(); else if(!this.wanted()) this.stop(); if(this.state==='on') this.set('on'); this.wake() },
  // ospite (prompt 16b): usa la camera se è già accesa, ma non la tiene accesa
  guest(u,on){ u.guest=on; this.wake() },
  wanted(){ return [...this.users].some(x=>x.want) },
  active(){ return this.state==='on'&&[...this.users].some(x=>(x.want||x.guest)&&x.vis) },

  async start(){
    if(this.state==='on') return; if(this.state==='loading') return this.ready;
    this.set('loading');
    return this.ready=(async()=>{
      // camera e modello insieme: così si aspetta una volta sola
      const [s,m]=await Promise.allSettled([this.open(),this.load()]);
      if(s.status==='fulfilled'&&m.status==='fulfilled'){
        if(!this.wanted()){ this.stop(); return }                        // spento mentre caricava
        this.set('on'); this.wake(); return }
      const e=s.status==='rejected'?s.reason:m.reason; console.warn('[camera]',e);
      this.stop(true); this.set('error',why(e));
    })() },
  async open(){
    if(!window.isSecureContext||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('insecure context'),{code:'insecure'});
    const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
    if(this.stream) this.stream.getTracks().forEach(t=>t.stop());
    this.stream=st;
    const v=this.video||(this.video=document.createElement('video')); v.playsInline=true; v.muted=true; v.srcObject=st; await v.play();
    // camera staccata o presa da un'altra app mentre è accesa
    st.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>{ if(this.stream===st){ this.stop(true); this.set('error','nocam') } }));
  },
  load(){
    if(this.lm) return Promise.resolve();
    return this.loading||(this.loading=(async()=>{
      const {FilesetResolver,HandLandmarker}=await import(MP+'vision_bundle.mjs');
      const fs=await FilesetResolver.forVisionTasks(MP+'wasm');
      const opt=d=>({baseOptions:{modelAssetPath:MP+'hand_landmarker.task',delegate:d},runningMode:'VIDEO',numHands:CAM.hands,
        minHandDetectionConfidence:CAM.conf,minHandPresenceConfidence:CAM.conf,minTrackingConfidence:CAM.conf});
      try{ this.lm=await HandLandmarker.createFromOptions(fs,opt('GPU')); this.dev='GPU' }
      catch(e){ console.warn('[camera] GPU non disponibile, uso la CPU',e); this.lm=await HandLandmarker.createFromOptions(fs,opt('CPU')); this.dev='CPU' }
    })().catch(e=>{ this.loading=null; throw e })) },
  stop(silent){
    cancelAnimationFrame(this.raf); this.raf=0;
    if(this.stream){ this.stream.getTracks().forEach(t=>t.stop()); this.stream=null }
    if(this.video) this.video.srcObject=null;
    this.hands=[]; this.world=[]; this.side=[];
    if(!silent) this.set('off') },

  // ciclo: gira solo se la camera è accesa e una sezione che la vuole è visibile
  wake(){ if(this.active()&&!this.raf){ this.last=performance.now(); this.raf=requestAnimationFrame(t=>this.loop(t)) } },
  loop(){
    if(!this.active()){ this.raf=0; return }
    const tn=performance.now(), dt=Math.min(.1,(tn-this.last)/1000); this.last=tn;
    const v=this.video;
    if(tn-this.lastRun>=CAM.rate&&v&&v.readyState>=2&&v.videoWidth){ this.lastRun=tn;
      const q=this.square(), sq=this.sq||(this.sq=document.createElement('canvas')), m=Math.min(480,q.s);
      if(sq.width!==m){ sq.width=sq.height=m; this.sqx=sq.getContext('2d',{willReadFrequently:false}) }
      this.sqx.drawImage(v,q.x,q.y,q.s,q.s,0,0,m,m);
      try{ const r=this.lm.detectForVideo(sq,tn);
        this.hands=(r.landmarks||[]).map(h=>h.map(p=>({x:1-p.x,y:p.y,z:p.z})));            // specchiata: destra = destra
        this.world=(r.worldLandmarks||[]).map(h=>h.map(p=>({x:-p.x,y:p.y,z:p.z})));         // metri, origine al centro della mano
        this.side=(r.handedness||r.handednesses||[]).map(c=>c&&c[0]?c[0].categoryName:'');
        if(this.hands.length) this.t=this.now(); this.seq++;
      }catch(e){ console.warn('[camera]',e) } }
    for(const u of this.users) if((u.want||u.guest)&&u.vis) u.frame(dt);
    this.raf=requestAnimationFrame(t=>this.loop(t)) },

  // quadrato centrale della camera (come il poster: si analizza e si mostra il quadrato) in pixel del video
  square(){ const v=this.video, w=v&&v.videoWidth||1, h=v&&v.videoHeight||1, s=Math.min(w,h); return {x:(w-s)/2,y:(h-s)/2,s,w,h} },
  fresh(){ return this.hands.length&&this.now()-this.t<CAM.stale },

  /* disegno come il poster (CamView + Hands.draw): il quadrato della camera a colori, senza velo, e pallini pieni
     arancio senza contorno sulle cinque punte (raggio = lato/180, almeno 3 px); in più (prompt 16) la linea arancio
     tra pollice e indice. Immagine specchiata come uno specchio. Ritorna il lato in pixel.
     opt.tint = colore del filtro (prompt 16 d): immagine a due toni, dal nero (ombre) a quel colore (luci);
     opt.mark = colore di pallini e linea (predefinito arancio, come il poster). */
  draw(cv,opt={}){
    const dpr=window.devicePixelRatio||1, n=Math.max(1,Math.round(cv.clientWidth*dpr));
    if(cv.width!==n||cv.height!==n){ cv.width=cv.height=n }
    const c=cv.getContext('2d'), v=this.video;
    c.setTransform(1,0,0,1,0,0); c.fillStyle='#000'; c.fillRect(0,0,n,n);
    if(!v||v.readyState<2||!v.videoWidth) return n;
    const q=this.square(); c.save(); c.imageSmoothingEnabled=true; c.imageSmoothingQuality='high';
    c.translate(n,0); c.scale(-1,1); c.drawImage(v,q.x,q.y,q.s,q.s,0,0,n,n); c.restore();
    if(opt.tint){ c.save();   // due toni senza ctx.filter (va anche in Safari): toglie il colore, poi moltiplica per la tinta
      c.globalCompositeOperation='saturation'; c.fillStyle='#808080'; c.fillRect(0,0,n,n);
      c.globalCompositeOperation='multiply'; c.fillStyle=opt.tint; c.fillRect(0,0,n,n); c.restore() }
    if(!this.fresh()) return n;
    const R=Math.max(3*dpr,n/180), P=p=>[p.x*n,p.y*n];
    c.fillStyle=c.strokeStyle=opt.mark||'#F54128'; c.lineWidth=Math.max(1.5*dpr,R*.6); c.lineCap='round';
    const hs=opt.only!=null?this.hands.slice(opt.only,opt.only+1):this.hands;
    for(const h of hs){
      if(opt.line){ const [a,b]=opt.line; c.beginPath(); c.moveTo(...P(h[a])); c.lineTo(...P(h[b])); c.stroke() }
      for(const i of TIPS){ const [x,y]=P(h[i]); c.beginPath(); c.arc(x,y,R,0,Math.PI*2); c.fill() } }
    return n },
};
