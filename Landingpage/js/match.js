/* =====================================================================
   match.js — una sola scena 3D per tutta la sezione "Play":
   1. corsa tra le lettere (scroll = avanti, mouse/dito = sterzo; una lettera davanti blocca finché non la si aggira);
      ogni lettera superata vola sulla facciata dello stadio e alla fine compone "Autoscape"
   2. tunnel dei giocatori: buio, strisce di luce, la luce in fondo, il boato che cresce
   3. si sbuca nello stadio di notte: la camera sale e mostra tutto; poi gira di lato (scroll orizzontale) fino al GOAL
   4. GOOOOOAL nella banda bianca (come nel poster); poi il campo gira e si rimpicciolisce fino al nostro 60 × 60
      con le sponde e i loghi, lo stadio sprofonda nel buio, arriva il robot B → si gioca (game.js)
   Lo scorrimento della pagina è bloccato solo durante 1–3 (sempre con Skip ed Esc).
   ===================================================================== */
import { THREE, S3, Robot, buildField, makeBall, FIELD, WALLS, PLAY_WALL, ORANGE_HEX, LAMP_IN, lampMask } from './stage3d.js';
import { buildStadium, ST, SC } from './stadium.js';
import { G, clamp, lerp } from './font.js';
import { Game, KICK } from './game.js';
import { Fx, Stage, Score, Band, drawBand, clockBar, now } from './poster.js';
import { PlayAudio } from './playaudio.js';
import { Replay } from './replay.js';

const $=s=>document.querySelector(s);
const sm=(a,b,x)=>{ const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t) };
const easeIO=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
// corsa
const WORD='Autoscape', CAP=.26, GS=CAP/700, SLAB=.014, Z0=13.1, LANES=[0,-.2,.22,-.1,.24,-.22,.06,.2,-.14];
const GZ=i=>12.45-i*.5, BODY={front:.08,rear:.037,half:.0396};
// prompt 39: sul telefono (sotto 960 px) il robot va dritto da solo e ogni lettera vola sulla facciata quando il muso è a RUN_MOB_LEAD m da lei (niente schivate né urti); computer invariato
const RUN_MOB_LEAD=.3, runMobile=()=>matchMedia('(max-width:959px)').matches;
// percorso automatico: tunnel (x = 0) → curva a destra (R = 1,8) → dritto verso la porta +x
const PZ0=8.0, S1=PZ0-2.1, RA=1.8, S2=S1+Math.PI/2*RA, PEND=S2+1.35, BALL0={x:2.06,z:.3};
const U_EXIT=PZ0-ST.inner;                                  // u all'uscita del tunnel
function pathAt(s){ if(s<=S1) return {x:0,z:PZ0-s,a:0}; if(s<=S2){ const th=(s-S1)/RA, cx=RA, cz=2.1; return {x:cx-RA*Math.cos(th),z:cz-RA*Math.sin(th),a:th} }
  return {x:RA+(s-S2),z:.3,a:Math.PI/2} }
// Play, camera TV (prompt 09 b): apertura verticale e angolo sopra l'orizzontale in gradi (come prima del prompt 09); distanza e altezza calcolate (gameCam/fitView)
const TVCAM={fov:36,tilt:40};
const GOALX=FIELD.lineR*SC+.01*FIELD.half*2*SC, MOUTH=FIELD.mouthB*SC;

export const Match={
  ready:false, phase:'run', locked:false, bypass:false, acc:0, ip:0, tx:0, u:-(Z0-PZ0), s:0, quality:1, excite:.2,
  async init(lenis){
    this.el=$('#match'); this.lenis=lenis; this.hint=$('#runHint');

    this.bindInput();
    Score.init($('#score')); Band.init(this.el,$('#band'));
    if(!S3.ok){ this.el.classList.add('no3d'); this.toGame(true); return }
    const phone=innerWidth<960||/Android|iPhone|iPad/.test(navigator.userAgent); this.quality=phone?.45:1;
    const sc=this.scene=new THREE.Scene(); sc.fog=this.fog0=new THREE.Fog(0x3a1a12,4,16);
    this.cam=new THREE.PerspectiveCamera(50,1,.012,140);
    // ---- abbagliamento del tunnel
    //  · l'uscita è un pannello di luce bianca piena (il campo non si vede): un piccolo bagliore in fondo
    //  · sopra la scena, in fusione "screen": alone attorno all'uscita (cresce avvicinandosi), velo bianco che diventa totale sulla soglia,
    //    poi si dissolve (occhio che si adatta) con la scena ancora sovraesposta e la grana da ISO alto
    this.glareK={g:0,k:0};
    this.portal=new THREE.Mesh(new THREE.PlaneGeometry(ST.tunnelW,ST.tunnelH),new THREE.MeshBasicMaterial({color:0xfffaf2,toneMapped:false,fog:false,transparent:true,depthWrite:false}));
    this.portal.position.set(0,ST.tunnelH/2,ST.inner+.003); sc.add(this.portal);              // guarda verso +z (dentro il tunnel); dallo stadio è di schiena → invisibile
    this.portalL=new THREE.SpotLight(0xfff4e4,0,3.2,1.2,1,1.4); this.portalL.position.set(0,ST.tunnelH*.6,ST.inner+.02); this.portalL.target.position.set(0,0,ST.inner+1.6); sc.add(this.portalL); sc.add(this.portalL.target);
    this.glareCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1); this.glareScene=new THREE.Scene();
    this.glareU={uG:{value:0},uV:{value:0},uR:{value:.05},uN:{value:0},uC:{value:new THREE.Vector2(.5,.55)},uAsp:{value:1},uRes:{value:new THREE.Vector2(1,1)},uT:{value:0}};
    { const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:this.glareU,depthTest:false,depthWrite:false,toneMapped:false,transparent:true,
      blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcColorFactor,
      vertexShader:`varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader:`varying vec2 vUv; uniform float uG,uV,uR,uN,uAsp,uT; uniform vec2 uC,uRes;
        float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        void main(){ vec2 d=(vUv-uC)*vec2(uAsp,1.); float r=length(d)/max(uR,.002);       // r in "raggi dell'uscita"
          float halo=clamp(uG*(exp(-r*r*.3)*.6+exp(-r*.8)*.3),0.,1.);
          float w=1.-(1.-halo)*(1.-uV);
          float n=h(floor(vUv*uRes*.5)+fract(uT*7.3)*91.7);
          gl_FragColor=vec4(clamp(vec3(1.,.98,.95)*w+vec3(n*n)*uN,0.,1.),1.); }`}));
      q.frustumCulled=false; this.glareScene.add(q) }
    this.std=await buildStadium(sc,{quality:this.quality}); lampMask(this.std.pitchMat.material);   // luce dei fari solo dentro le sponde (in partita)
    // luce che segue il robot (ombre nitide vicino): calda fuori, fredda nello stadio
    const d=this.sun=new THREE.DirectionalLight(0xffd2b0,1.4); d.castShadow=true; d.shadow.mapSize.set(1024,1024); const c=d.shadow.camera; c.left=c.bottom=-.7; c.right=c.top=.7; c.near=.05; c.far=6; d.shadow.bias=-.0004; d.shadow.normalBias=.002; sc.add(d); sc.add(d.target);
    this.amb=new THREE.HemisphereLight(0xffc8a8,0x1a0f0a,.55); sc.add(this.amb);
    this.spot=new THREE.SpotLight(0xfff6ea,0,12,.5,.6,1); this.spot.position.set(0,4.6,0); this.spot.target.position.set(0,0,0); sc.add(this.spot); sc.add(this.spot.target); sc.environment=S3.env; sc.environmentIntensity=.35;
    // facciata: il riquadro della scritta e la luce
    // robot, palla
    this.robot=new Robot('A',{shadow:true,display:true,lamps:true}); sc.add(this.robot.root);
    this.robotB=new Robot('B',{shadow:true,display:true,lamps:true}); this.robotB.root.visible=false; sc.add(this.robotB.root);
    this.ball=makeBall(); sc.add(this.ball); this.ballP={x:BALL0.x,z:BALL0.z,v:0};
    // le due palline in più del minuto extra (game.js Game.balls[1..2]): visibili solo quando sono in gioco
    this.balls=[this.ball,makeBall(),makeBall()]; for(const m of this.balls.slice(1)){ m.visible=false; sc.add(m) }
    // sponde 60 × 60 con i loghi (dentro il gruppo del campo: si alzano alla fine della trasformazione)
    this.boards=await buildField({mat:false}); this.boards.scale.y=.001; this.boards.visible=false; this.std.pitch.add(this.boards);
    // lettere
    this.mat=[new THREE.MeshStandardMaterial({color:0xffffff,roughness:.5}),new THREE.MeshStandardMaterial({color:0xd8d8d8,roughness:.7})];
    this.geoCache=new Map(); this.occCache=new Map();
    this.glyphs=[...WORD].map((ch,i)=>{ const grp=new THREE.Group(); sc.add(grp); return {c:ch,i,grp,z:GZ(i),x:LANES[i]-320*GS,w:-1,mesh:null,fly:-1} });
    this.signScale=2.4/(9*640*GS);                          // larghezza della scritta sulla facciata: 2,4 m
    // luce bassa sulla facciata
    this.reset(); this.ready=true; window.__match=this; window.__fx=Fx; window.__stage=Stage;
  },
  reset(){ this.phase='run'; this.ip=0; this.acc=0; this.tx=0; this.R={x:0,z:Z0,a:0}; this.u=-(Z0-PZ0); this.s=0; this.path=false; this.goalT=0; this.morphT=0; this.excite=.2;
    this.ballP={x:BALL0.x,z:BALL0.z,v:0}; this.camS=null; Fx.stop(); Stage.hide();
    if(!this.ready&&!this.glyphs) return;
    for(const g of this.glyphs){ g.fly=-1; g.w=-1; g.grp.position.set(g.x,0,g.z); g.grp.scale.setScalar(1) }
    const S=this.std; if(S){ S.root.visible=true; S.root.position.y=0; S.sky.visible=true; S.sky.material.uniforms.uDim.value=1; S.pitch.scale.setScalar(SC); S.pitch.rotation.y=0; S.setLights(1); for(const f of S.furn||[]){ f.scale.y=1; f.visible=true } }
    if(this.boards){ this.boards.visible=false; this.boards.scale.y=.001 } if(this.robotB) this.robotB.root.visible=false; if(this.balls){ this.ball.visible=true; for(const m of this.balls.slice(1)) m.visible=false }
    this.gameLights(false);
    if(this.scene){ this.scene.background=null; this.scene.fog=this.fog0 } Game.leave(); this.el.classList.remove('is-game'); this.el.classList.add('is-run'); this.pose() },

  /* ---------- lettere: geometria estrusa e impronta a terra (passi di 5 di peso) ---------- */
  geo(c,w){ const k=c+'|'+w; let g=this.geoCache.get(k); if(g) return g; const gl=G.get(c,w), sp=new THREE.ShapePath();
    for(const cont of gl.C){ const ss=G.segs(cont); if(!ss.length) continue; sp.moveTo(ss[0].p0.x,ss[0].p0.y); for(const s of ss){ if(s.q) sp.quadraticCurveTo(s.q.x,s.q.y,s.p1.x,s.p1.y); else sp.lineTo(s.p1.x,s.p1.y) } }
    g=new THREE.ExtrudeGeometry(sp.toShapes(false),{depth:SLAB/GS,bevelEnabled:false,curveSegments:5}); g.scale(GS,GS,GS); g.translate(0,0,-SLAB/2); g.computeVertexNormals(); this.geoCache.set(k,g); return g },
  occ(c,w){ const k=c+'|'+w; let o=this.occCache.get(k); if(o) return o; const gl=G.get(c,w), ctx=this._ctx||(this._ctx=document.createElement('canvas').getContext('2d')), P=new Path2D(G.d(gl,0,0,1)); o=new Uint8Array(65);
    const ymax=.075/GS; for(let i=0;i<=64;i++){ const x=i*10; for(let y=2;y<=ymax;y+=12) if(ctx.isPointInPath(P,x,-y)){ o[i]=1; break } } this.occCache.set(k,o); return o },
  hit(px,pz){ for(const g of this.glyphs){ if(g.fly>=0||Math.abs(pz-g.z)>SLAB/2+.002) continue; const lx=(px-g.x)/GS; if(lx<0||lx>640) continue; if(this.occ(g.c,g.w<0?50:g.w)[Math.round(lx/10)]) return g } return null },
  collides(x,z,a){ const s=Math.sin(a), c=Math.cos(a); for(const f of [BODY.front,.02,-BODY.rear]) for(const l of [-BODY.half,0,BODY.half]){ const g=this.hit(x+s*f+c*l,z-c*f+s*l); if(g) return g } return null },

  /* ---------- scorrimento bloccato ---------- */
  bindInput(){
    addEventListener('wheel',e=>{ if(!this.locked) return; e.preventDefault(); const dy=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?innerHeight:1); this.acc+=clamp(dy,-400,400) },{passive:false});
    let ty=null;
    addEventListener('touchstart',e=>{ if(!this.locked) return; ty=e.touches[0].clientY },{passive:true});
    addEventListener('touchmove',e=>{ if(!this.locked) return; e.preventDefault(); const t=e.touches[0]; if(ty!=null) this.acc+=(ty-t.clientY)*1.3; ty=t.clientY; this.tx=clamp((t.clientX/innerWidth-.5)*1.4,-.6,.6) },{passive:false});
    addEventListener('touchend',()=>{ ty=null });
    addEventListener('pointermove',e=>{ if(!this.locked||e.pointerType==='touch') return; this.tx=clamp((e.clientX/innerWidth-.5)*1.3,-.6,.6) });
    addEventListener('keydown',e=>{ if(!this.locked) return; const k=e.key;
      if(['ArrowDown','PageDown',' ','Spacebar'].includes(k)){ e.preventDefault(); this.acc+=k==='ArrowDown'?120:420 }
      else if(['ArrowUp','PageUp'].includes(k)){ e.preventDefault(); this.acc-=k==='ArrowUp'?120:420 }
      else if(k==='ArrowLeft'){ e.preventDefault(); this.tx=clamp(this.tx-.06,-.6,.6) } else if(k==='ArrowRight'){ e.preventDefault(); this.tx=clamp(this.tx+.06,-.6,.6) }
      else if(k==='Escape') this.skip() });
  },
  top(){ return this.el.getBoundingClientRect().top+scrollY },
  lock(){ if(this.locked) return; this.locked=true; this.acc=0; const y=this.top(); this.lenis?this.lenis.scrollTo(y,{immediate:true,force:true}):scrollTo(0,y); this.lockY=y;
    this.lenis&&this.lenis.stop(); document.documentElement.classList.add('locked'); this.lastTop=0 },
  unlock(){ if(!this.locked) return; this.locked=false; this.acc=0; this.lenis&&this.lenis.start(); document.documentElement.classList.remove('locked') },
  skip(){ this.unlock(); if(this.phase!=='game') this.toGame(true); const y=this.top(); this.lenis?this.lenis.scrollTo(y,{duration:.9,force:true}):scrollTo({top:y,behavior:'smooth'}) },
  watch(){ const r=this.el.getBoundingClientRect(), top=r.top, prev=this.lastTop==null?top:this.lastTop; this.lastTop=top;
    if(this.locked){ // sicurezza: se la pagina si è spostata comunque (barra di scorrimento, salto), si sblocca
      if(Math.abs(top)>4||!this.ready) this.unlock(); return }
    if(!this.bypass&&top>innerHeight*1.6&&(this.phase!=='run'||this.ip>0||this.R.z<Z0-.01)) this.reset();
    if(this.bypass||this.phase!=='run'||!this.ready) return;
    if(prev>1.5&&top<=1.5&&top>-innerHeight*.6) this.lock() },

  /* ---------- passo ---------- */
  update(dt){
    this._dt=dt; this.watch(); const r=this.el.getBoundingClientRect(), vis=r.bottom>0&&r.top<innerHeight; Game.visible=vis&&this.phase==='game';
    this.onScreen=r.top<innerHeight*.5&&r.bottom>innerHeight*.5;   // audio della Run: si spegne quando la sezione è uscita per metà
    if(!this.ready){ if(this.phase==='game') Game.update(dt); return }
    if(this.phase==='run') this.run(dt);
    else if(this.phase==='goal'){ this.ballRoll(dt); if(!Fx.mode&&now()-this.goalT>1) this.startMorph() }
    else if(this.phase==='morph') this.morph(dt);
    else if(this.phase==='game'){ Game.update(dt); Replay.record(dt,Game); this.poseGame(dt) }
    if(this.phase!=='game') this.pose();
    if(this.phase!=='game'||vis) this.std.update(now(),dt,this.phase==='game'?.2:this.excite);
    // HUD
    if(this.phase==='game'){ Score.render(Game); const c=clockBar(Game.elapsed,Game.duration); if(c!==this._clk){ this._clk=c; $('#clock span').textContent=c } }
    drawBand();
  },
  run(dt){
    if(!this.locked){ this.acc=0 }
    const take=this.acc*Math.min(1,dt*7); this.acc-=take; let ds=take;
    // entrata: vista dall'alto → dietro al robot
    if(this.locked){ if(this.ip<1&&ds>0){ const k=Math.min(ds*.0016/.6,1-this.ip); this.ip+=k; ds-=k*.6/.0016 }
      if(ds<0&&!this.path&&this.R.z>=Z0-.001&&this.ip>0){ const k=Math.max(ds*.0016/.6,-this.ip); this.ip+=k; ds-=k*.6/.0016 }
      if(this.ip<=0&&this.acc<-30&&this.R.z>=Z0-.001){ this.unlock(); const y=this.top()-innerHeight*.35; this.lenis?this.lenis.scrollTo(y,{duration:.8,force:true}):scrollTo(0,y) } }
    else ds=0;
    const R=this.R, mob=runMobile(); let blocked=null; const x0=R.x, z0=R.z, a0=R.a;
    if(!this.path){
      // corsa libera: sterzo verso la x del mouse; vicino alla facciata il pilota automatico allinea al tunnel
      const auto=sm(0,1,(9.1-R.z)/(9.1-PZ0));
      const tA=clamp(Math.atan2((mob?0:this.tx)-R.x,.32),-1.05,1.05)*(1-auto)+(-R.x*3)*auto, turn=clamp(tA-R.a,-3.2*dt,3.2*dt);
      if(mob||!this.collides(R.x,R.z,R.a+turn)) R.a+=turn;
      let d=clamp(ds*.0019,-1.8*dt,1.8*dt);
      if(Math.abs(d)>1e-6){ let nx=R.x+Math.sin(R.a)*d, nz=Math.min(Z0,R.z-Math.cos(R.a)*d); nx=clamp(nx,-.6,.6); if(auto>.5) nx=lerp(nx,0,(auto-.5)*.5);
        const g=mob?null:this.collides(nx,nz,R.a);
        if(!g){ R.x=nx; R.z=nz } else { blocked=g; if(!this.collides(nx,R.z,R.a)&&Math.abs(nx-R.x)>1e-5) R.x=nx } }
      this.u=PZ0-R.z;
      const signDone=this.glyphs.every(g=>g.fly>=1); if(!signDone&&R.z<PZ0+.02) R.z=PZ0+.02;
      if(R.z<=PZ0&&signDone){ this.path=true; this.s=0; this.px0={x:R.x,a:R.a} }
    } else {
      let d=clamp(ds*.0034,-2.6*dt,2.6*dt);
      if(this.s<=0&&d<0){ this.path=false; R.z=PZ0+.001 }
      else { this.s=clamp(this.s+d,0,PEND); if(this.goalHit) this.s=Math.min(this.s,this.goalS);
        const P=pathAt(this.s), k=sm(0,.6,this.s); R.x=lerp(this.px0.x,P.x,k); R.z=P.z; R.a=lerp(this.px0.a,0,k)+P.a;
        this.u=this.s; }
      // palla: la forcella la spinge lungo +x
      const fxn=R.x+Math.sin(R.a)*BODY.front, fzn=R.z-Math.cos(R.a)*BODY.front, B=this.ballP;
      if(R.a>1.3&&fxn+FIELD.ballR>B.x-.002&&Math.abs(fzn-B.z)<.06&&d>0){ B.x=fxn+FIELD.ballR*.98; B.v=Math.max(B.v,d/Math.max(dt,1e-3)*.9) }
    }
    // ruote: spostamento vero del robot in questo fotogramma (fermo = ruote ferme, anche contro una lettera o a fine percorso),
    // proiettato sulla direzione di marcia; in curva la ruota esterna fa più strada (yaw = π/2 − a)
    this.wheels(R.x-x0,R.z-z0,-(R.a-a0),Math.sin(R.a),-Math.cos(R.a));
    this.ballRoll(dt);
    // gol
    if(!this.goalHit&&this.ballP.x>GOALX&&Math.abs(this.ballP.z)<MOUTH){ this.goalHit=true; this.goalS=this.s; this.phase='goal'; this.goalT=now(); this.excite=1;
      PlayAudio.goal(false); Fx.goal(null,'A',{x:Band.W*.5-Band.W*.15,y:Band.top+Band.H*.05,w:Band.W*.3,h:Band.H*.1}) }
    // lettere: peso che cresce avvicinandosi; superate → volano sulla facciata
    for(const g of this.glyphs){ const dz=R.z-g.z, k=sm(1.6,.15,dz), w=Math.round(lerp(50,140,k)/5)*5;
      if(g.fly<0&&(this.path||R.z<g.z-.03||mob&&R.z-BODY.front-g.z<RUN_MOB_LEAD)) g.fly=0;
      if(g.fly>=0){ g.fly=Math.min(1,g.fly+dt/.55) } const ww=g.fly>=0?140:w;
      if(ww!==g.w){ g.w=ww; if(g.mesh) g.grp.remove(g.mesh); g.mesh=new THREE.Mesh(this.geo(g.c,ww),this.mat); g.grp.add(g.mesh) }
      g.mesh.castShadow=g.fly<1;   // lettera arrivata nella scritta "Autoscape" sulla facciata: niente ombra (a terra e in volo sì)
      if(g.fly>=0){ const e=easeIO(g.fly), sx=-1.2+g.i*(2.4/9), tx=sx, tz=ST.outer+.05, ty=this.std.signY, s=lerp(1,this.signScale,e);
        g.grp.position.set(lerp(g.x,tx,e),lerp(0,ty,e)+Math.sin(Math.PI*e)*.9,lerp(g.z,tz,e)); g.grp.scale.setScalar(s); g.grp.rotation.y=Math.sin(Math.PI*e)*.6 }
      else { g.grp.position.set(g.x,0,g.z); g.grp.scale.setScalar(1); g.grp.rotation.y=0 } }
    this.excite=this.phase==='goal'?1:lerp(.12,.45,sm(U_EXIT-.5,U_EXIT+2,this.u));
    // suggerimento iniziale
    const showHint=this.locked&&this.ip<.05; if(showHint!==this._hint){ this._hint=showHint; this.hint.classList.toggle('on',showHint) }
    if(blocked&&!this._blk){ this._blk=true; this.el.classList.add('blocked') } else if(!blocked&&this._blk){ this._blk=false; this.el.classList.remove('blocked') }
  },
  wheels(dx,dz,dyaw,fx,fz){ const ds=dx*fx+dz*fz, h=this.robot.track/2; if(Math.abs(ds)>1e-7||Math.abs(dyaw)>1e-7) this.robot.roll(ds-h*dyaw,ds+h*dyaw) },
  ballRoll(dt){ const B=this.ballP; if(B.v>1e-4){ const lim=FIELD.backR*SC-FIELD.ballR-.01; B.x=Math.min(lim,B.x+B.v*dt); B.v*=Math.pow(.25,dt); if(B.x>=lim) B.v=0; this.ball.rotation.z-=B.v*dt/FIELD.ballR } },
  startMorph(){ this.phase='morph'; this.morphT=now(); this.mFrom={x:this.R.x,z:this.R.z,a:Math.PI/2-this.R.a,bx:this.ballP.x,bz:this.ballP.z,cp:this.cam.position.clone(),cl:this.camS.l.clone(),fov:this.cam.fov}; this.boards.visible=false; this.robotB.root.visible=true },
  morph(dt){ const t=this.freezeT!=null?this.freezeT:clamp((now()-this.morphT)/4.2,0,1), e=easeIO(t), S=this.std, F=this.mFrom;
    // si spengono le luci dello stadio; resta un solo occhio di bue sul campo che gira e si rimpicciolisce
    const ps=easeIO(sm(.3,.92,t)), dark=sm(.12,.5,t); S.setLights(1-dark); S.sky.material.uniforms.uDim.value=1-dark; this.amb.intensity=lerp(.4,.06,dark)+sm(.85,1,t)*.84;
    const sp=this.spot; const half=lerp(3.3,.42,ps); sp.angle=Math.atan(half/4.6); sp.intensity=lerp(0,90,sm(.05,.3,t))*(1-sm(.9,1,t)); this.sun.intensity=lerp(0,1.6,sm(.8,1,t));
    S.pitch.scale.setScalar(lerp(SC,1,ps)); S.pitch.rotation.y=ps*Math.PI*2; const fk=1-sm(.14,.36,t); for(const f of S.furn||[]){ f.scale.y=Math.max(.001,fk); f.visible=fk>.002 } 
    // sponde del campo di Play: nascoste finché il campo non è alla sua misura e ha finito di girare (ps = 1 a t .92), poi salgono dal pavimento
    this.boards.visible=t>.92; this.boards.scale.y=Math.max(.001,sm(.92,1,t));
    // robot A e palla al loro posto, robot B entra
    const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)), rp=this.robot.root.position, px=rp.x, pz=rp.z, py=this.robot.yaw.rotation.y;
    this.robot.root.position.set(lerp(F.x,KICK.A.x,e),0,lerp(F.z,KICK.A.z,e)); this.robot.yaw.rotation.y=F.a+wrap(0-F.a)*e;
    { const y=this.robot.yaw.rotation.y; this.wheels(rp.x-px,rp.z-pz,y-py,Math.cos(y),-Math.sin(y)) }   // ruote mentre va al calcio d'inizio
    this.ball.position.set(lerp(F.bx,0,e),FIELD.ballR+Math.sin(Math.PI*e)*.05,lerp(F.bz,0,e));
    const b=sm(.6,1,t); this.robotB.root.position.set(KICK.B.x,0,KICK.B.z); this.robotB.yaw.rotation.y=-KICK.B.a; this.robotB.root.scale.setScalar(Math.max(.001,b));
    // camera verso la vista di gioco
    const T=this.gameCam(), hi={p:V(0,7.5,6.2),l:V(0,0,0)}, a1=easeIO(sm(0,.42,t)), a2=easeIO(sm(.45,1,t)); this.offK=a2;
    const p=F.cp.clone().lerp(hi.p,a1).lerp(T.p,a2), l=F.cl.clone().lerp(hi.l,a1).lerp(T.l,a2);
    this.cam.position.copy(p); this.cam.up.set(0,1,0).lerp(T.up,a2).normalize(); this.cam.lookAt(l); this.cam.fov=lerp(lerp(F.fov,48,a1),T.f,a2); this.cam.updateProjectionMatrix();
    this.sun.position.set(.6,2,.9); this.sun.target.position.set(0,0,0); this.sun.color.set(0xffffff);
    if(t>=1&&this.freezeT==null) this.toGame(false) },
  toGame(instant){ this.phase='game'; this.goalHit=false; const S=this.std;
    if(S){ S.root.visible=false; S.sky.visible=false; S.pitch.scale.setScalar(1); S.pitch.rotation.y=0; this.boards.visible=true; this.boards.scale.y=1; this.robotB.root.visible=true; this.robotB.root.scale.setScalar(1);
      this.spot.intensity=0; S.setLights(0); this.scene.background=new THREE.Color(0x000000); this.scene.fog=null; this.amb.intensity=.9; this.amb.color.set(0xffffff); this.amb.groundColor.set(0x222222); this.sun.color.set(0xffffff); this.sun.intensity=1.6;
      for(const g of this.glyphs) g.grp.visible=false; this.gameLights(true) }
    Fx.stop(); Stage.hide(); this.unlock(); Game.enter(); this.camS=null; this.el.classList.remove('is-run'); this.el.classList.add('is-game'); Score.layout(); Score.dirty=true; Band.layout() },
  /* partita: le luci dello stadio (spente) escono dalla scena — anche a intensità zero ogni luce costa su ogni pixel;
     l'ombra del sole si stringe sul campo 60 × 60 (più nitida). Nella corsa tutto torna come prima. */
  gameLights(on){ const S=this.std; if(!S||!this.sun) return; LAMP_IN.value=on?1:0; if(S.lights) S.lights.visible=!on; this.spot.visible=!on; this.portalL.visible=!on; this.portal.visible=this.portal.visible&&!on;
    const c=this.sun.shadow.camera, h=on?.42:.7; c.left=c.bottom=-h; c.right=c.top=h; c.updateProjectionMatrix();
    const ms=on?2048:1024; if(this.sun.shadow.mapSize.x!==ms){ this.sun.shadow.mapSize.set(ms,ms); if(this.sun.shadow.map){ this.sun.shadow.map.dispose(); this.sun.shadow.map=null } } },
  // area libera tra il risultato (orologio) in alto e i comandi in basso: il campo si inquadra lì.
  // Margine sopra e sotto = intervallo tra i pulsanti (column-gap di .pctl); ai lati i margini della griglia (padding di .pctl).
  freeArea(){ const r=this.el.getBoundingClientRect(), pc=$('#match .pctl'), c=$('#clock').getBoundingClientRect(), p=pc.getBoundingClientRect(), on=this.el.classList.contains('is-game')||this.phase==='morph',
      cs=getComputedStyle(pc), gap=parseFloat(cs.columnGap)||16, side=parseFloat(cs.paddingLeft)||0;
    let top=on&&c.height?c.bottom-r.top+gap:0, bot=on&&p.height?Math.min(p.top-r.top-gap,r.height-side):r.height;   // min: a schermo intero i pulsanti scendono fuori (prompt 09c) → fino al margine in basso
    const minH=r.height*.2; if(bot-top<minH){ const m=(top+bot)/2; top=m-minH/2; bot=m+minH/2 }   // finestre bassissime: almeno un quinto dell'altezza
    return {top,bot,H:r.height,W:r.width,side} },
  // punti che devono restare dentro l'area: tappeto 60 × 60, sponde con porte (lato esterno, a terra e in cima), altezza dei robot su tutto il bordo interno
  fieldPts(){ if(this._fpts) return this._fpts;
    const ring=WALLS.map(w=>[w.x1,w.z1]), n=ring.length, T=PLAY_WALL.T, H=PLAY_WALL.H,
      nrm=i=>{ const [x1,z1]=ring[i%n], [x2,z2]=ring[(i+1)%n], L=Math.hypot(x2-x1,z2-z1); return [(z2-z1)/L,-(x2-x1)/L] };
    let rh=.07; if(this.robot){ const b=new THREE.Box3().setFromObject(this.robot.model); if(isFinite(b.max.y)&&b.max.y>.02) rh=b.max.y-this.robot.root.position.y }
    const P=[]; for(const x of [-.3,.3]) for(const z of [-.3,.3]) P.push(V(x,0,z));
    ring.forEach((q,i)=>{ const n0=nrm((i-1+n)%n), n1=nrm(i); let mx=n0[0]+n1[0], mz=n0[1]+n1[1]; const ml=Math.hypot(mx,mz)||1; mx/=ml; mz/=ml;
      const k=T/Math.max(.25,mx*n0[0]+mz*n0[1]), ox=q[0]+mx*k, oz=q[1]+mz*k; P.push(V(ox,0,oz),V(ox,H,oz),V(q[0],Math.max(H,rh),q[1])) });
    return this._fpts=P },
  // camera che guarda lungo f: la più vicina possibile con tutti i punti dentro l'area (Th = mezza larghezza, Tv = mezza altezza, in tangenti);
  // il centro dell'area è il centro della vista (viewOff). Restituisce posizione per una spostamento laterale s, e il margine di spostamento
  fitView(f,upH,Th,Tv){ const rt=V(0,0,0).crossVectors(f,upH).normalize(), u=V(0,0,0).crossVectors(rt,f), Q=this.fieldPts().map(p=>[p.dot(rt),p.dot(u),p.dot(f)]);
    let a1=-1e9,a2=1e9,b1=-1e9,b2=1e9; for(const [x,y,z] of Q){ a1=Math.max(a1,x-Th*z); a2=Math.min(a2,x+Th*z); b1=Math.max(b1,y-Tv*z); b2=Math.min(b2,y+Tv*z) }
    const c=Math.min((a2-a1)/(2*Th),(b2-b1)/(2*Tv));
    // centra l'immagine del campo (estremi proiettati alla stessa distanza dai bordi)
    const cen=k=>{ let lo=-9,hi=9; for(let i=0;i<40;i++){ const m=(lo+hi)/2; let mn=1e9,mx=-1e9; for(const q of Q){ const v=(q[k]-m)/(q[2]-c); if(v<mn) mn=v; if(v>mx) mx=v } if(mn+mx>0) lo=m; else hi=m } return (lo+hi)/2 };
    const a=cen(0), b=cen(1), C=rt.clone().multiplyScalar(a).addScaledVector(u,b).addScaledVector(f,c);
    // grandezza: area proiettata del campo interno (per scegliere l'angolo)
    const pr=p=>{ const d=p.clone().sub(C), z=d.dot(f); return [d.dot(rt)/z,d.dot(u)/z] }, h=FIELD.half, sq=[[-h,-h],[h,-h],[h,h],[-h,h]].map(([x,z])=>pr(V(x,0,z)));
    let ar=0; for(let i=0;i<4;i++){ const [x1,y1]=sq[i], [x2,y2]=sq[(i+1)%4]; ar+=x1*y2-x2*y1 }
    return {C,rt,f,up:upH.clone(),size:Math.abs(ar)/2,lo:a1+Th*c-a,hi:a2-Th*c-a} },
  gameCam(){ const r=this.el.getBoundingClientRect(), A=this.freeArea(), H=Math.max(1,A.H), aW=Math.max(1,A.W-2*A.side), aH=A.bot-A.top, asp=r.width/H, top=Game.view==='top';
    this.viewOff=-((A.top+A.bot)/2-A.H/2);
    const fov=top?36:TVCAM.fov, tanV=Math.tan(fov*Math.PI/360), Th=tanV*aW/H, Tv=tanV*aH/H, key=[Game.view,aW|0,aH|0,H|0,asp<.85].join();
    if(this._fit?.key!==key){ let F;
      if(top){ const portrait=asp<.85; F=this.fitView(V(0,-1,0),portrait?V(1,0,0):V(0,0,-1),Th,Tv) }
      else { const th=TVCAM.tilt*Math.PI/180; F=this.fitView(V(0,-Math.sin(th),-Math.cos(th)),V(0,1,0),Th,Tv) }
      this._fit={key,F} }
    // TV: la camera segue un poco la palla di lato (come prima, .12 di b.x) ma solo finché il campo resta tutto nell'area
    const F=this._fit.F, bx=Replay.playing&&this._rp?this._rp.b[0][0]:Game.ball.x, s=top?0:clamp(bx*.12,F.lo,F.hi), p=F.C.clone().addScaledVector(F.rt,s), l=p.clone().addScaledVector(F.f,-p.y/F.f.y);
    return {p,l,up:F.up,f:fov} },
  poseGame(dt){
    if(Replay.playing) this.poseReplay(Replay.frame());
    else { this._rp=null;
      for(const [R,M] of [[Game.A,this.robot],[Game.B,this.robotB]]){ M.root.position.set(R.x,0,R.z); M.yaw.rotation.y=-R.a; if(R.dl||R.dr){ M.roll(R.dl,R.dr); R.dl=R.dr=0 } }
      Game.balls.forEach((b,i)=>{ const m=this.balls[i]; m.visible=!!b.on; if(!m.visible) return;
        m.position.set(b.x,FIELD.ballR+(b.lift||0),b.z); const sp=Math.hypot(b.vx,b.vz); if(sp>1e-4){ m.rotateOnWorldAxis(V(b.vz,0,-b.vx).normalize(),sp*dt/FIELD.ballR) } }) }
    const T=this.gameCam(); if(!this.camS) this.camS={p:T.p.clone(),l:T.l.clone(),up:T.up.clone(),f:T.f};
    const k=Math.min(1,dt*4); this.camS.p.lerp(T.p,k); this.camS.l.lerp(T.l,k); this.camS.up.lerp(T.up,k).normalize(); this.camS.f=lerp(this.camS.f??T.f,T.f,k);
    this.cam.position.copy(this.camS.p); this.cam.up.copy(this.camS.up); this.cam.lookAt(this.camS.l); this.cam.fov=this.camS.f; this.cam.updateProjectionMatrix();
    this.sun.position.set(-.25,1.4,.5); this.sun.target.position.set(0,0,0) },
  // replay dei gol: robot, ruote e palline seguono i dati registrati (replay.js), non la partita
  poseReplay(f){ const P=this._rp&&this._rp.clip===f.clip?this._rp:null;
    [this.robot,this.robotB].forEach((M,i)=>{ const [x,z,a,l,r]=f.R[i]; M.root.position.set(x,0,z); M.yaw.rotation.y=-a; if(P) M.roll(l-P.R[i][3],r-P.R[i][4]) });
    f.b.forEach(([x,z,on,lift],i)=>{ const m=this.balls[i]; m.visible=!!on; if(!on) return;
      if(P){ const dx=x-P.b[i][0], dz=z-P.b[i][1], d=Math.hypot(dx,dz); if(d>1e-6&&d<.05) m.rotateOnWorldAxis(V(dz,0,-dx).normalize(),d/FIELD.ballR) }
      m.position.set(x,FIELD.ballR+lift,z) });
    this._rp=f; for(const R of [Game.A,Game.B]) R.dl=R.dr=0 },
  // contorno della scritta "Autoscape" finita sulla facciata (8 angoli; stesse posizioni, scala e peso 140 del volo delle lettere in run())
  signBox(){ const s=this.signScale, y0=this.std.signY, z0=ST.outer+.05, b=new THREE.Box3();
    for(const g of this.glyphs){ const gm=this.geo(g.c,140); if(!gm.boundingBox) gm.computeBoundingBox(); const m=gm.boundingBox, sx=-1.2+g.i*(2.4/9);
      b.expandByPoint(V(sx+m.min.x*s,y0+m.min.y*s,z0+m.min.z*s)); b.expandByPoint(V(sx+m.max.x*s,y0+m.max.y*s,z0+m.max.z*s)) }
    const P=[]; for(const x of [b.min.x,b.max.x]) for(const y of [b.min.y,b.max.y]) for(const z of [b.min.z,b.max.z]) P.push(V(x,y,z)); return P },
  // arretra la camera lungo il suo asse (stessa direzione di sguardo) quanto basta perché la scritta stia tutta nell'inquadratura:
  // sopra, sotto il menu + un piccolo margine; ai lati e sotto un piccolo margine. Se ci sta già, la camera non si muove.
  fitSign(c){ const r=this.el.getBoundingClientRect(), W=Math.max(1,r.width), H=Math.max(1,r.height), head=this._head||(this._head=$('#head')),
      hb=head?head.getBoundingClientRect().bottom-r.top:0, mT=clamp(hb,0,H*.4)+Math.max(10,H*.025), mB=Math.max(10,H*.025), mX=Math.max(16,W*.03),
      tanV=Math.tan(c.f*Math.PI/360), Tt=tanV*(1-2*mT/H), Tb=tanV*(1-2*mB/H), Th=tanV*W/H*(1-2*mX/W),
      f=c.l.clone().sub(c.p).normalize(), rt=V(0,0,0).crossVectors(f,V(0,1,0)).normalize(), up=V(0,0,0).crossVectors(rt,f);
    let d=0; for(const Q of this._sign||(this._sign=this.signBox())){ const q=Q.clone().sub(c.p), x=q.dot(rt), y=q.dot(up), z=q.dot(f);
      d=Math.max(d,Math.abs(x)/Th-z,y>0?y/Tt-z:-y/Tb-z) }
    if(d>0){ c.p.addScaledVector(f,-d); c.l.addScaledVector(f,-d) } return c },
  // posa del robot, della palla, della camera e delle luci durante la corsa
  pose(){ if(!this.robot) return; const R=this.R; if(this.phase==='run'||this.phase==='goal'){ this.robot.root.position.set(R.x,0,R.z); this.robot.yaw.rotation.y=Math.PI/2-R.a;
      this.ball.position.set(this.ballP.x,FIELD.ballR,this.ballP.z); this.camera() } },
  camera(){ const R=this.R, u=this.u, cam=this.cam, fwd=V(Math.sin(R.a),0,-Math.cos(R.a)), P=V(R.x,0,R.z), ip=easeIO(clamp(this.ip,0,1));
    const rigs=[];
    // corsa: dietro al robot; avvicinandosi la camera arretra lungo il suo asse e si allarga (50° → 60°) quanto basta
    // perché la scritta "Autoscape" sulla facciata resti intera sotto il menu (fitSign), in modo continuo
    const kF=sm(11.8,PZ0+.4,R.z), chase=this.fitSign({p:V(R.x*.6,.27,R.z+.5),l:V(R.x*.85,.03,R.z-.75),f:lerp(50,60,kF)});
    const tun={p:P.clone().addScaledVector(fwd,-.36).add(V(0,.15,0)),l:P.clone().addScaledVector(fwd,.7).add(V(0,.06,0)),f:58};
    const rev={p:V(-.55,1.3,3.0),l:V(1.05,.05,.15),f:52};
    const side={p:V(R.x-.04,.48,2.95),l:V(R.x+.36,.03,.3),f:30};
    const wT=sm(-.2,.45,u), wR=sm(U_EXIT+.42,U_EXIT+1.55,u), wS=sm(S1+1.25,S2+.2,u);
    const mix=(a,b,w)=>({p:a.p.clone().lerp(b.p,w),l:a.l.clone().lerp(b.l,w),f:lerp(a.f,b.f,w)});
    let c=mix(chase,tun,wT); c=mix(c,rev,wR); c=mix(c,side,wS);
    // vista dall'alto all'inizio
    const top={p:V(R.x,.85,R.z+.001),l:V(R.x,0,R.z),f:50}; c=mix(top,c,ip);
    if(!this.camS) this.camS={p:c.p.clone(),l:c.l.clone(),f:c.f};
    const k=Math.min(1,(this._dt||.016)*6); this.camS.p.lerp(c.p,k); this.camS.l.lerp(c.l,k); this.camS.f=lerp(this.camS.f,c.f,k);
    // la camera non attraversa mai il soffitto del tunnel né il podio: dentro il tunnel resta sotto il soffitto
    { const P=this.camS.p; if(P.z>ST.inner-.04&&P.z<ST.outer+.06&&Math.abs(P.x)<ST.tunnelW/2+.05) P.y=Math.min(P.y,ST.tunnelH-.05) }
    cam.position.copy(this.camS.p); cam.up.set(0,1,0); cam.lookAt(this.camS.l); cam.fov=this.camS.f; cam.updateProjectionMatrix();
    // luce: calda fuori, fredda dentro; ombre attorno al robot
    const night=sm(-.6,U_EXIT+.4,u), S=this.std; S.sky.material.uniforms.uNight.value=night;
    this.sun.color.setRGB(lerp(1,.85,night),lerp(.82,.9,night),lerp(.69,1,night)); this.sun.intensity=lerp(1.3,1.1,night);
    this.sun.position.set(R.x+lerp(-1.2,.5,night),lerp(.9,2.4,night),R.z+lerp(-1.4,.6,night)); this.sun.target.position.set(R.x,0,R.z);
    this.amb.intensity=lerp(.55,.25,night); this.scene.fog.color.setRGB(lerp(.23,.03,night),lerp(.1,.035,night),lerp(.07,.06,night)); this.scene.fog.near=lerp(3,25,night); this.scene.fog.far=lerp(15,70,night);
    // tunnel: luce in fondo
    if(S.glow) S.glow.material.opacity=0;
    // abbagliamento: dipende da dove sta la CAMERA rispetto alla soglia (fronte del podio, z = ST.inner)
    { const run=this.phase==='run', dt=this._dt||.016, cp=cam.position, dz=cp.z-ST.inner, onAxis=Math.abs(cp.x)<ST.tunnelW/2+.4;
      const inT=run&&dz>0&&onAxis;                                            // la camera guarda l'uscita da dentro (o dalla bocca del tunnel)
      // profilo lungo il tunnel (dz = distanza camera–uscita; il robot è ~0,45 più avanti):
      //  bagliore piccolo all'ingresso → massimo a ~2 m dall'uscita → si spegne fra 1,7 e 0,5 m: il campo riappare nell'apertura
      //  e quando il robot esce dal tunnel la scena è già del tutto normale
      const A=inT?sm(4.4,2.1,dz)*(1-sm(1.7,.5,dz)):0;                        // intensità dell'abbagliamento
      const P=inT?1-sm(1.6,.55,dz):0;                                         // pannello di luce bianca nell'apertura (poi trasparente)
      this.portal.visible=P>.003; this.portal.material.opacity=P; this.portalL.intensity=5*P;
      const veil=.5*A, k=A;
      const g=P*(.45+.5*A)*sm(ST.outer+1.4,ST.outer-.1,cp.z);                 // alone attorno all'uscita, finché il pannello è bianco
      const tanV=Math.tan(cam.fov*Math.PI/360), U=this.glareU;
      U.uG.value=g; U.uV.value=veil; U.uN.value=.12*A; U.uR.value=.3/(2*Math.max(dz,.02)*tanV);
      this.glareK.g=Math.max(g,veil); this.glareK.k=k;
      cam.updateMatrixWorld(); const ex=V(0,ST.tunnelH*.5,ST.inner).project(cam);
      if(inT&&ex.z<1) U.uC.value.set(ex.x*.5+.5,ex.y*.5+.5) } },
  render(){ if(!this.ready) return; const r=this.el.getBoundingClientRect(); if(r.bottom<=0||r.top>=innerHeight) return;
    this.cam.aspect=r.width/r.height; const off=this.phase==='game'?(this.viewOff||0):this.phase==='morph'?(this.viewOff||0)*(this.offK||0):0;
    if(Math.abs(off)>.5) this.cam.setViewOffset(r.width,r.height,0,off,r.width,r.height); else this.cam.clearViewOffset(); this.cam.updateProjectionMatrix();
    const run=this.phase==='run', g=run?this.glareK.g:0, k=run?this.glareK.k:0, R3=S3.renderer, ex0=R3.toneMappingExposure;
    if(k>.002) R3.toneMappingExposure=ex0*(1+k*2.4);               // sovraesposizione: le alte luci bruciano verso il bianco
    const drawn=S3.pass(this.scene,this.cam,r,this.phase==='game'?0x000000:null); R3.toneMappingExposure=ex0;
    if(drawn&&g>.002){ const U=this.glareU; U.uAsp.value=r.width/r.height; U.uRes.value.set(r.width,r.height); U.uT.value=now();
      const H=S3.H, y=Math.max(0,r.top), y2=Math.min(H,r.bottom), x=Math.max(0,r.left), x2=Math.min(S3.W,r.right);
      R3.setViewport(r.left,H-r.bottom,r.width,r.height); R3.setScissor(x,H-y2,x2-x,y2-y); R3.setScissorTest(true);
      R3.render(this.glareScene,this.glareCam); R3.setScissorTest(false) } },
};
