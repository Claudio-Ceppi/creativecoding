/* =====================================================================
   stage3d.js — una sola tela WebGL fissa sopra la pagina.
   · i robot veri (assets/nuovi_robot/robot-a.glb e robot-b.glb, metri, avanti = +X, su = +Y, sinistra = −Z): mesh unite
     per materiale, ruote su perni propri (girano davvero), LED colorabili; ognuno col suo AprilTag (A = ID 6, B = ID 7).
     Robot B solo in Play; tutti gli altri robot (passaggi, Run, crediti) sono A
   · il campo vero da campo.svg (60 × 60 cm): tappeto, linee, sponde nere con i loghi degli sponsor, porte
   · "passi" di disegno: scene 3D dentro il rettangolo di una sezione (viewport + scissor) e i robot compagni
     in pixel CSS sopra tutta la pagina (camera ortografica)
   ===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from '../libs/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../libs/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from '../libs/jsm/utils/BufferGeometryUtils.js';

export { THREE };
export const ORANGE_HEX=0xF54128;

/* ---------------- misure del campo (campo.svg: 1700,79 unità = 60 cm) ---------------- */
const SVG=1700.79, K=0.6/SVG, C0=850.39;
export const sv=(x,y)=>[(x-C0)*K,(y-C0)*K];                  // unità del disegno → metri (x, z), origine al centro
export const FIELD={
  K, half:(1573.63-127.16)/2*K,                               // metà distanza tra le linee di fondo (0,2551 m)
  lineL:(127.16-C0)*K, lineR:(1573.63-C0)*K,                  // linee di porta (x)
  top:(127.16-C0)*K, bottom:(1573.64-C0)*K,                   // linee laterali (z)
  mouthT:(652.97-C0)*K, mouthB:(1047.81-C0)*K,                // bocca della porta (z)
  backL:(36.44-C0)*K, backR:(1664.35-C0)*K,                   // fondo delle porte (x)
  wallH:.05, wallT:.006, ballR:.011,   // palla: circa metà di prima (era .02)
};
// perimetro interno delle sponde (in senso orario), con le tasche delle porte
const RING=[[293.82,127.16],[1406.97,127.16],[1573.63,293.81],[1573.63,652.97],[1664.35,652.97],[1664.35,1047.81],[1573.63,1047.81],
  [1573.63,1406.99],[1406.97,1573.64],[293.82,1573.64],[127.16,1406.99],[127.16,1047.81],[36.44,1047.81],[36.44,652.97],[127.16,652.97],[127.16,293.81]];
export const WALLS=RING.map((p,i)=>{ const q=RING[(i+1)%RING.length]; const [x1,z1]=sv(...p), [x2,z2]=sv(...q); return {x1,z1,x2,z2} });

/* ---------------- renderer ---------------- */
export const S3={
  ok:false, renderer:null, canvas:null, W:0, H:0, dpr:1, env:null, aniso:8, maxTex:4096,
  // risoluzione a cui puntare: la densità reale dello schermo (fino a 2×); sugli schermi 1× si disegna a 1,5× e il browser
  // riduce → bordi più puliti. Il controllo adattivo degli fps (main.js) scende sotto solo se serve e poi risale.
  get dprTarget(){ const d=devicePixelRatio||1; return Math.min(2,Math.max(d,this.W<960?d:1.5)) },
  init(canvas){
    this.canvas=canvas;
    try{
      const r=this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:/[?&]shot/.test(location.search),powerPreference:'high-performance'});
      r.setClearColor(0x000000,0); r.autoClear=false; r.outputColorSpace=THREE.SRGBColorSpace;
      r.toneMapping=THREE.NeutralToneMapping; r.toneMappingExposure=1.05;
      r.shadowMap.enabled=true; r.shadowMap.type=THREE.PCFSoftShadowMap;
      this.aniso=r.capabilities.getMaxAnisotropy()||8; this.maxTex=r.capabilities.maxTextureSize||4096;
      const pm=new THREE.PMREMGenerator(r); this.env=pm.fromScene(new RoomEnvironment(),.04).texture; pm.dispose();
      this.ok=true; this.resize();
    }catch(e){ console.warn('[3D] WebGL non disponibile',e); this.ok=false; canvas.style.display='none' }
    return this.ok;
  },
  resize(){ if(!this.ok) return; this.W=innerWidth; this.H=innerHeight; this.dpr=Math.min(this.dprTarget,this.dprMax||9);
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.W,this.H,false) },
  // la tela si pulisce solo quando in questo fotogramma si disegna davvero qualcosa (o una volta, per togliere l'ultimo disegno):
  // se non c'è niente di 3D sullo schermo la tela resta ferma e il browser non la ricompone a ogni fotogramma
  begin(){ this.drew=false },
  prep(){ if(this.drew) return; this.drew=true; const r=this.renderer; r.setScissorTest(false); r.setViewport(0,0,this.W,this.H); r.setClearColor(0,0); r.clear(true,true,true) },
  end(){ if(this.drew){ this.shown=true; return } if(this.shown){ this.prep(); this.drew=false; this.shown=false } },
  // scena dentro un rettangolo della pagina (coordinate CSS dal bordo in alto a sinistra)
  pass(scene,camera,rect,bg){
    const r=this.renderer, H=this.H, x=Math.max(0,rect.left), y=Math.max(0,rect.top), x2=Math.min(this.W,rect.right), y2=Math.min(H,rect.bottom);
    if(x2<=x||y2<=y) return false;
    this.prep();
    // viewport = rettangolo intero (anche fuori schermo) → la prospettiva non si deforma mentre la sezione entra
    r.setViewport(rect.left,H-rect.bottom,rect.width,rect.height);
    r.setScissor(x,H-y2,x2-x,y2-y); r.setScissorTest(true);
    if(bg!=null){ r.setClearColor(bg,1); r.clear(true,true,false) } else r.clear(false,true,false);
    r.render(scene,camera); r.setScissorTest(false); return true;
  },
};

/* ---------------- robot ---------------- */
const TEMPLATES={};
const loader=new GLTFLoader();
// un modello per squadra (stessa struttura, cambia solo l'AprilTag); i vecchi assets/robot.glb, robot.json e tagB_H.png non si usano più
export function loadRobot(urls={A:'assets/nuovi_robot/robot-a.glb',B:'assets/nuovi_robot/robot-b.glb'}){
  return Promise.all(Object.entries(urls).map(([team,url])=>loadModel(url).then(T=>{ TEMPLATES[team]=T })));
}
function loadModel(url){
  return new Promise((res,rej)=>{
    const onLoad=gl=>{
      const root=gl.scene; root.updateMatrixWorld(true);
      const parts={body:new Map(),wl:new Map(),wr:new Map()}, ledG=[];
      const partOf=o=>{ for(let p=o;p;p=p.parent){ const n=p.name||''; if(/Wheel_left/i.test(n)) return 'wl'; if(/Wheel_right/i.test(n)) return 'wr'; if(/RGB_LEDs/i.test(n)) return 'ledgrp' } return 'body' };
      root.traverse(o=>{ if(!o.isMesh) return;
        let part=partOf(o); const m=o.material;
        for(const k of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','aoMap']) if(m[k]){ m[k].anisotropy=S3.aniso; m[k].needsUpdate=true }
        if(part==='ledgrp') part=(m.transparent||m.opacity<1)?'led':'body';
        const g=o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
        if(part==='led'){ ledG.push(g); return }
        const M=parts[part]; if(!M.has(m)) M.set(m,[]); M.get(m).push(g) });
      const merge=list=>{
        if(list.length===1) return list[0];
        const names=list.map(g=>Object.keys(g.attributes).sort().join()); const common=Object.keys(list[0].attributes).filter(a=>list.every(g=>g.attributes[a]));
        let L=list.map(g=>{ for(const a of Object.keys(g.attributes)) if(!common.includes(a)) g.deleteAttribute(a); return g });
        if(L.some(g=>g.index)&&L.some(g=>!g.index)) L=L.map(g=>g.index?g.toNonIndexed():g);
        try{ return mergeGeometries(L,false)||null }catch(e){ return null }
      };
      const T={body:[],wl:[],wr:[],led:[],pivots:{}};
      for(const k of ['body','wl','wr']) for(const [m,list] of parts[k]){
        const g=merge(list); if(g){ T[k].push({g,m}) } else for(const gg of list) T[k].push({g:gg,m}) }
      for(const k of ['wl','wr']){ const b=new THREE.Box3(); for(const {g} of T[k]){ g.computeBoundingBox(); b.union(g.boundingBox) }
        const c=b.getCenter(new THREE.Vector3()); T.pivots[k]=c; for(const {g} of T[k]) g.translate(-c.x,-c.y,-c.z); T.wheelR=(b.max.y-b.min.y)/2 }
      // fari (prompt 21a): sinistro e destro separati, dal lato della ruota sinistra / destra (visti da chi guida, come il firmware)
      { const ax=T.pivots.wl.clone().sub(T.pivots.wr), mid=T.pivots.wl.clone().add(T.pivots.wr).multiplyScalar(.5), side={L:[],R:[]};
        for(const g of ledG){ g.computeBoundingBox(); const c=g.boundingBox.getCenter(new THREE.Vector3()).sub(mid); side[c.dot(ax)>0?'L':'R'].push(g) }
        for(const s of ['L','R']) if(side[s].length){ const g=merge(side[s]); if(g) T.led.push({g,side:s}); else for(const gg of side[s]) T.led.push({g:gg,side:s}) }
        // punta di ogni faro (cupola del LED: x massima, centro in y e z) = da dove parte la sua luce (lampade, prompt 41)
        T.lamp={}; for(const s of ['L','R']) if(side[s].length){ const b=new THREE.Box3(); for(const g of side[s]) b.union(g.boundingBox);
          const c=b.getCenter(new THREE.Vector3()); T.lamp[s]=new THREE.Vector3(b.max.x,c.y,c.z) } }
      for(const k of ['body','wl','wr']) for(const {m} of T[k]){ m.envMapIntensity=.9 }
      res(T);
    };
    loader.load(url,onLoad,undefined,rej);
  });
}

/* display 5×5 della micro:bit (prompt 21b): nel modello i 25 LED sono solo disegnati nell'immagine della faccia davanti
   → 25 LED rossi luminosi appoggiati esattamente sopra. Nuovi robot: immagine 1024 × 840 px su 51,8 × 41,8 mm,
   LED disegnati 15 × 28 px, centri a x 350,5‥673,5 (passo 80,75 px = 4,085 mm) e y 258‥586 (passo 82 px = 4,081 mm),
   centro della griglia a x 512 (z 0) e y 422 (41,10 mm da terra). Punto acceso e alone nelle stesse proporzioni di prima
   (punto = 1,2 × il LED disegnato, alone = 1,05 × il passo).
   Misure in metri nel sistema del modello: faccia a x 31,63 mm (normale +X), colonna 0 dal lato del tasto A,
   riga 0 in alto (verso la presa USB). Due InstancedMesh per robot: punto acceso + alone. */
const MB={x:.03173, y:.0411, dz:.004085, dy:.004081, w:.00092, h:.00171, halo:.0043};
let MBG=null;
function mbGeo(){
  if(MBG) return MBG;
  const cv=document.createElement('canvas'); cv.width=cv.height=64; const x=cv.getContext('2d'), g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,60,40,1)'); g.addColorStop(.35,'rgba(255,40,25,.45)'); g.addColorStop(1,'rgba(255,30,20,0)'); x.fillStyle=g; x.fillRect(0,0,64,64);
  const tex=new THREE.CanvasTexture(cv); tex.colorSpace=THREE.SRGBColorSpace;
  const core=new THREE.PlaneGeometry(MB.w,MB.h), halo=new THREE.PlaneGeometry(MB.halo,MB.halo);
  for(const g of [core,halo]) g.rotateY(Math.PI/2);                 // piano rivolto verso +X, come la faccia della scheda
  MBG={core,halo,coreM:new THREE.MeshBasicMaterial({color:0xff2a18,toneMapped:false}),
    haloM:new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:.6,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false})};
  return MBG }

/* fari dei robot (prompt 41): più luminosi (alone tolto nel 41 c: sembrava un puntino davanti al LED) e (solo nella scena di Run e Play, opzione lamps) una luce vera
   per faro: cono dalla punta del LED in avanti, del colore del faro, che si spegne col quadrato della distanza (fisica di three.js)
   → illumina leggermente pavimento, sponde, lettere e l'altro robot davanti. Niente ombre dei fari (costano troppo).
   I pannelli sponsor di Play ricevono solo questa luce (playWallGeometry, panelMaterial): per il resto restano come prima. */
export const LAMP={
  glow:.5,              // luminosità del LED (× l'intensità di setLed; dal telefono 2 → 1 = colore pieno). Il LED non passa dalla
                        // tone mapping: prima l'arancio acceso diventava rosa chiaro, ora resta il colore vero, saturo
  power:.006,           // luce vera: intensità (candele; a 10 cm ≈ 0,6 sulle superfici di fronte, il sole di Play è 1,6)
  angle:.95,            // luce vera: metà apertura del cono (rad, ≈ 54°: LED diffuso)
  soft:1,               // luce vera: bordo del cono (0 = netto, 1 = sfumato)
  tilt:.12,             // luce vera: inclinazione verso il basso (rad)
  dist:.3,              // luce vera: distanza (m) a cui finisce del tutto (prima .6; il campo è 60 cm)
};
// luce vera di un faro: intensità e distanza seguono la grandezza del robot (robot B che cresce nel passaggio al campo)
function lampLight(){
  const L=new THREE.SpotLight(0xffffff,0,LAMP.dist,LAMP.angle,LAMP.soft,2); L.userData.base=0;
  L.updateMatrixWorld=function(f){ THREE.SpotLight.prototype.updateMatrixWorld.call(this,f);
    const e=this.matrixWorld.elements, s2=e[0]*e[0]+e[1]*e[1]+e[2]*e[2]; this.intensity=this.userData.base*s2; this.distance=LAMP.dist*Math.sqrt(s2) };
  return L }

export class Robot{
  /* root (posizione a terra = centro dell'asse ruote) → yaw (rotazione su Y) → model */
  constructor(team='A',{shadow=false,led,display=false,lamps=false}={}){
    const T=TEMPLATES[team]||TEMPLATES.A; this.team=team; this.R=T.wheelR||.0162; this.track=.07;
    this.root=new THREE.Group(); this.yaw=new THREE.Group(); this.model=new THREE.Group(); this.root.add(this.yaw); this.yaw.add(this.model);
    const add=(list,parent)=>{ for(const {g,m} of list){
        const me=new THREE.Mesh(g,m); me.castShadow=shadow; me.receiveShadow=false; parent.add(me) } };
    add(T.body,this.model);
    this.wl=new THREE.Group(); this.wl.position.copy(T.pivots.wl); add(T.wl,this.wl); this.model.add(this.wl);
    this.wr=new THREE.Group(); this.wr.position.copy(T.pivots.wr); add(T.wr,this.wr); this.model.add(this.wr);
    this.ledMats=[];
    for(const {g,side} of T.led){ const mat=new THREE.MeshStandardMaterial({color:0xffffff,emissive:0x000000,roughness:.25,metalness:0,transparent:true,opacity:.92,toneMapped:false});
      mat.userData.side=side; this.ledMats.push(mat); this.model.add(new THREE.Mesh(g,mat)) }
    // luce vera di ogni faro (solo con lamps)
    this.lamps=[];
    if(lamps) for(const side of ['L','R']){ const p=T.lamp&&T.lamp[side]; if(!p) continue;
      const light=lampLight(); light.position.set(p.x,p.y,p.z); light.target.position.set(p.x+1,p.y-Math.tan(LAMP.tilt),p.z); this.model.add(light); this.model.add(light.target);
      this.lamps.push({side,light}) }
    this.setLed(led!=null?led:ORANGE_HEX,1.6);
    if(display){ const G=mbGeo(); this.disp=[new THREE.InstancedMesh(G.core,G.coreM,25),new THREE.InstancedMesh(G.halo,G.haloM,25)];
      for(const m of this.disp){ m.count=0; m.frustumCulled=false; m.renderOrder=2; this.model.add(m) } this.dispMask=0 }
  }
  // display 5×5 (display.js): mask = 25 bit riga per riga, bit i → colonna i%5, riga i/5 (come disegnaMaschera del firmware)
  setDisplay(mask){
    if(!this.disp||mask===this.dispMask) return; this.dispMask=mask; const M=new THREE.Matrix4(); let n=0;
    for(let i=0;i<25;i++) if((mask>>i)&1){ M.makeTranslation(MB.x,MB.y+(2-Math.floor(i/5))*MB.dy,-(i%5-2)*MB.dz);
      for(const m of this.disp) m.setMatrixAt(n,M); n++ }
    for(const m of this.disp){ m.count=n; m.instanceMatrix.needsUpdate=true } }
  // side: 'L' / 'R' = solo il faro sinistro / destro (visti da chi guida), niente = tutti e due; k = luminosità 0‥1 (fari del telefono, lights.js)
  setLed(col,int=1.6,side,k=1){ for(const m of this.ledMats){ if(side&&m.userData.side!==side) continue; m.emissive.set(col); m.emissiveIntensity=int*k*LAMP.glow; m.color.set(col); if(k!==1) m.color.multiplyScalar(k) }
    for(const l of this.lamps){ if(side&&l.side!==side) continue; l.light.color.set(col); l.light.userData.base=LAMP.power*Math.max(0,Math.min(1,k)) } }
  // distanze percorse da ruota sinistra / destra (metri): le ruote girano attorno al loro asse (Z)
  roll(dl,dr=dl){ this.wl.rotation.z-=dl/this.R; this.wr.rotation.z-=dr/this.R; this.odo=(this.odo||0)+(Math.abs(dl)+Math.abs(dr))/2 }   // odo: strada delle ruote, per il motore
}

/* ---------------- ombra a macchia (per i compagni) ---------------- */
let BLOB=null;
export function blobTexture(){
  if(BLOB) return BLOB; const c=document.createElement('canvas'); c.width=c.height=128; const x=c.getContext('2d');
  const g=x.createRadialGradient(64,64,4,64,64,64); g.addColorStop(0,'rgba(0,0,0,.55)'); g.addColorStop(.55,'rgba(0,0,0,.22)'); g.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=g; x.fillRect(0,0,128,128); BLOB=new THREE.CanvasTexture(c); return BLOB;
}

/* ---------------- campo ---------------- */
function img(url){ return new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url }) }
/* SVG → bitmap ALLA MISURA FINALE: si scrivono width/height nel file prima di caricarlo, così il browser disegna i vettori
   direttamente a quella risoluzione (senza, alcuni browser rasterizzano alla misura intrinseca e poi ingrandiscono = sfocato). */
const SVG_TXT=new Map();
const svgText=url=>{ if(!SVG_TXT.has(url)) SVG_TXT.set(url,fetch(url).then(r=>{ if(!r.ok) throw new Error(r.status); return r.text() })); return SVG_TXT.get(url) };
const svgAttr=(attrs,n)=>{ const m=new RegExp(`\\s${n}\\s*=\\s*["']([^"']*)["']`).exec(attrs); return m?m[1]:null };
const svgRatio=txt=>{ const attrs=(/<svg\b([^>]*)>/.exec(txt)||[])[1]||'', vb=svgAttr(attrs,'viewBox');
  if(vb){ const v=vb.trim().split(/[\s,]+/).map(Number); if(v[3]>0) return v[2]/v[3] }
  const w=parseFloat(svgAttr(attrs,'width')), h=parseFloat(svgAttr(attrs,'height')); return w>0&&h>0?w/h:0 };
async function svgImage(url,w,h){
  w=Math.max(1,Math.round(w)); h=Math.max(1,Math.round(h));
  try{ const txt=await svgText(url);
    const sized=txt.replace(/<svg\b([^>]*)>/,(a,attrs)=>{
      // senza viewBox (es. micro:bit) lo si ricava dalle misure originali, altrimenti il disegno non si scalerebbe
      let vb=''; if(!svgAttr(attrs,'viewBox')){ const ow=parseFloat(svgAttr(attrs,'width')), oh=parseFloat(svgAttr(attrs,'height')); if(ow>0&&oh>0) vb=` viewBox="0 0 ${ow} ${oh}"` }
      return `<svg${attrs.replace(/\s(width|height|preserveAspectRatio)\s*=\s*("[^"]*"|'[^']*')/g,'')}${vb} width="${w}" height="${h}" preserveAspectRatio="none">` });
    const u=URL.createObjectURL(new Blob([sized],{type:'image/svg+xml'}));
    try{ return await img(u) }finally{ URL.revokeObjectURL(u) }
  }catch(e){ return img(url) }   // file:// o fetch non disponibile: caricamento diretto
}
const tex=(c,{repeat=false}={})=>{ const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=S3.aniso; if(repeat) t.wrapS=THREE.RepeatWrapping; return t };
export async function fieldTexture(px){
  px=px||Math.min(4096,S3.maxTex);   // 4096 px per 60 cm: le linee sottili del disegno restano nitide anche da vicino
  const c=document.createElement('canvas'); c.width=c.height=px; const x=c.getContext('2d');
  try{ const i=await svgImage('assets/campo.svg',px,px); x.drawImage(i,0,0,px,px) }catch(e){ x.fillStyle='#2b2b2b'; x.fillRect(0,0,px,px) }
  return tex(c);
}
const SPONSORS=['anthropic','bbc','keyestudio','micro-bit','supsi','unstated'];
const sponsorUrl=n=>`assets/sponsor/${n}.svg`;
async function sponsorRatio(n){ try{ const r=svgRatio(await svgText(sponsorUrl(n))); if(r) return r }catch(e){}
  try{ const i=await img(sponsorUrl(n)); return (i.naturalWidth||i.width)/(i.naturalHeight||i.height)||3 }catch(e){ return 0 } }
let LOGOS=null;
export async function logoTextures(h=256){
  if(LOGOS) return LOGOS;
  LOGOS=await Promise.all(SPONSORS.map(async n=>{
    try{ const ar=await sponsorRatio(n); if(!ar) return null; const p=Math.round(h*.0625), w=Math.round(h*ar);
      const c=document.createElement('canvas'); c.width=Math.min(S3.maxTex,w+2*p); c.height=h+2*p;
      const x=c.getContext('2d'); x.drawImage(await svgImage(sponsorUrl(n),c.width-2*p,h),p,p);
      return {t:tex(c),ar:c.width/c.height,n} }catch(e){ return null } }));
  LOGOS=LOGOS.filter(Boolean); return LOGOS;
}
/* ---------------- fascia continua (sponde e cartelloni): un solo pezzo con angoli vivi (giunti a mitra) ----------------
   pts = poligono [x,z] in senso orario visto dall'alto (esterno = sinistra della direzione, come WALLS); closed=false → con le testate.
   Gruppi: 0 = faccia interna (verso il campo), 1 = faccia esterna, 2 = bordo superiore, 3 = testate. UV.x in metri lungo la fascia. */
export function bandGeometry(pts,{T=.006,H=.05,closed=true}={}){
  const n=pts.length, E=closed?n:n-1, nrm=i=>{ const [x1,z1]=pts[i%n], [x2,z2]=pts[(i+1)%n], L=Math.hypot(x2-x1,z2-z1); return [(z2-z1)/L,-(x2-x1)/L] };
  const off=pts.map((p,i)=>{ const hasPrev=closed||i>0, hasNext=closed||i<n-1; const n0=hasPrev?nrm((i-1+n)%n):nrm(i), n1=hasNext?nrm(i):n0;
    let mx=n0[0]+n1[0], mz=n0[1]+n1[1]; const ml=Math.hypot(mx,mz)||1; mx/=ml; mz/=ml; const k=T/Math.max(.25,mx*n0[0]+mz*n0[1]); return [p[0]+mx*k,p[1]+mz*k] });
  const P=[],N=[],UV=[],g=new THREE.BufferGeometry(), groups=[[],[],[],[]];
  const quad=(gi,a,b,c,d,nx,ny,nz,ua,ub,va=0,vb=1)=>groups[gi].push([a,b,c,d,nx,ny,nz,ua,ub,va,vb]);
  let du=0, duo=0; const totO=(()=>{ let t=0; for(let i=0;i<E;i++){ const a=off[i], b=off[(i+1)%n]; t+=Math.hypot(b[0]-a[0],b[1]-a[1]) } return t })();
  for(let i=0;i<E;i++){ const a=pts[i], b=pts[(i+1)%n], ao=off[i], bo=off[(i+1)%n], L=Math.hypot(b[0]-a[0],b[1]-a[1]), Lo=Math.hypot(bo[0]-ao[0],bo[1]-ao[1]), [nx,nz]=nrm(i);
    quad(0,[a[0],0,a[1]],[b[0],0,b[1]],[b[0],H,b[1]],[a[0],H,a[1]],-nx,0,-nz,du,du+L);
    // faccia esterna: u al contrario, così le scritte si leggono anche da fuori
    quad(1,[bo[0],0,bo[1]],[ao[0],0,ao[1]],[ao[0],H,ao[1]],[bo[0],H,bo[1]],nx,0,nz,totO-duo-Lo,totO-duo);
    quad(2,[a[0],H,a[1]],[b[0],H,b[1]],[bo[0],H,bo[1]],[ao[0],H,ao[1]],0,1,0,0,1);
    du+=L; duo+=Lo }
  let vi=0; const idx=[];
  groups.forEach((list,gi)=>{ const start=idx.length;
    for(const [A,B,C,D,nx,ny,nz,ua,ub,va,vb] of list){ for(const [v,u,w] of [[A,ua,va],[B,ub,va],[C,ub,vb],[D,ua,vb]]){ P.push(...v); N.push(nx,ny,nz); UV.push(u,w) } idx.push(vi,vi+1,vi+2,vi,vi+2,vi+3); vi+=4 }
    if(idx.length>start) g.addGroup(start,idx.length-start,gi) });
  g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(UV,2)); g.setIndex(idx);
  if(!closed){ // testate: due rettangoli semplici
    const cap=(i,j)=>{ const a=pts[i], o=off[i]; return [[a[0],0,a[1]],[o[0],0,o[1]],[o[0],H,o[1]],[a[0],H,a[1]]] };
    const extra=[cap(0),cap(n-1)], base=P.length/3, P2=[...P], N2=[...N], UV2=[...UV], idx2=[...idx]; let k=base;
    for(const q of extra){ for(const v of q){ P2.push(...v); N2.push(0,0,1); UV2.push(0,0) } idx2.push(k,k+1,k+2,k,k+2,k+3,k,k+2,k+1,k,k+3,k+2); k+=4 }
    g.setAttribute('position',new THREE.Float32BufferAttribute(P2,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N2,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(UV2,2)); g.setIndex(idx2);
    g.addGroup(idx.length,idx2.length-idx.length,3) }
  return g;
}
/* striscia degli sponsor (gli stessi loghi su entrambi i campi): fondo nero, loghi bianchi, ferma.
   Restituisce una texture che si ripete; lenH = lunghezza della striscia in altezze (per tarare la ripetizione). */
let STRIP=null;
export async function sponsorStrip(){
  if(STRIP) return STRIP;
  // proporzioni in unità di altezza della striscia: logo alto LH, aria PAD a destra e a sinistra
  const LH=.41, PAD=.5+.026, ars=(await Promise.all(SPONSORS.map(async n=>[n,await sponsorRatio(n)]))).filter(([,a])=>a>0);
  const unitW=ars.reduce((a,[,ar])=>a+LH*ar+PAD*2,0);
  // altezza: 512 px (i loghi vengono disegnati direttamente dai vettori a questa misura), ridotta solo se la GPU non regge la larghezza
  const h=Math.max(128,Math.min(512,Math.floor(Math.min(16384,S3.maxTex)/unitW))), lh=Math.round(h*LH), pad=h*PAD;
  const parts=await Promise.all(ars.map(async([n,ar])=>{ const lw=Math.round(lh*ar); let im=null; try{ im=await svgImage(sponsorUrl(n),lw,lh) }catch(e){} return {im,lw,w:lw+pad*2} }));
  const W=Math.ceil(parts.reduce((a,p)=>a+p.w,0)), c=document.createElement('canvas'); c.width=W; c.height=h; const x=c.getContext('2d'); let ox=0;
  x.fillStyle='#000'; x.fillRect(0,0,W,h);   // fondo nero, loghi bianchi
  for(const p of parts){ if(p.im) x.drawImage(p.im,Math.round(ox+pad),Math.round((h-lh)/2),p.lw,lh); ox+=p.w }
  const src=tex(c,{repeat:true});
  STRIP={canvas:c,lenH:c.width/h,source:src.source}; return STRIP;
}
export function stripTexture(S,faceH,visH=1){ // una texture per fascia: u in metri → ripetizione = metri / lunghezza della striscia
  // stessa sorgente per tutte le fasce → una sola copia in memoria video (cambiano solo ripetizione e offset)
  const t=new THREE.CanvasTexture(S.canvas); t.source=S.source; t.colorSpace=THREE.SRGBColorSpace; t.wrapS=THREE.RepeatWrapping; t.anisotropy=S3.aniso;
  t.repeat.set(1/(S.lenH*faceH*visH),1); return t }
/* ---------------- sponde del campo piccolo di Play (solo Play: lo stadio ha le sue e non usa questo codice) ----------------
   I pannelli veri di assets/sponsor-campo/ (fondo nero, logo bianco), alti 117,64 unità di campo.svg (4,15 cm), fermi, in scala 1:1:
   nessun pannello si deforma, ognuno sta al suo posto come nel campo vero (foto 08-2).
   · lati lunghi: SUPSI · Unstated International · SUPSI, centrato (0,4 unità di troppo per lato finiscono nell'angolo)
   · angoli smussati: BBC, centrato · fianchi delle porte: nero senza sponsor
   · linee di fondo: micro:bit che parte dall'angolo smussato; i ~3 mm verso la porta restano neri (nel campo vero è il bordo del fianco)
   · fondo delle porte: Keyestudio dietro la porta di A (x < 0), Anthropic dietro quella di B, centrati; i ~3 mm in più per lato
     stanno dietro i fianchi della porta
   Loghi su entrambe le facce (fuori lo stesso pannello nello stesso punto, leggibile da fuori); bordo in cima nero; un solo pezzo con angoli a mitra. */
const PANEL_H=117.64;
const PANELS={ supsi:['SUPSI_Unstated_International_SUPSI',1113.97], bbc:['BBC',236.53], micro:['microbit',350.07],
  keye:['Keyestudio',413.86], anth:['Anthropic',413.86], side:['nerodaparteaporte_nosposposor',90.71] };
export const PLAY_WALL={T:.005,H:PANEL_H*K};   // spessore 5 mm (prima 6), altezza dei pannelli veri
async function panelTexture(name,wU){
  const ar=wU/PANEL_H, h=Math.max(64,Math.min(512,Math.floor(Math.min(8192,S3.maxTex)/ar))), w=Math.round(h*ar);
  const c=document.createElement('canvas'); c.width=w; c.height=h; const x=c.getContext('2d'); x.fillStyle='#000'; x.fillRect(0,0,w,h);
  try{ x.drawImage(await svgImage(`assets/sponsor-campo/${name}.svg`,w,h),0,0,w,h) }catch(e){}
  const t=tex(c); t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping; return t }
// pannello di ogni tratto di WALLS: [chiave, aggancio] (c = al centro, s = dall'inizio del tratto, e = dalla fine)
function wallPanels(){
  const n=WALLS.length, len=w=>Math.hypot(w.x2-w.x1,w.z2-w.z1)/K, diag=w=>Math.abs(w.x2-w.x1)>1e-6&&Math.abs(w.z2-w.z1)>1e-6;
  return WALLS.map((w,i)=>{ const L=len(w);
    if(diag(w)) return ['bbc','c'];
    if(L>1000) return ['supsi','c'];
    if(L<150) return ['side','c'];
    if(L>380) return [w.x1<0?'keye':'anth','c'];
    return ['micro',diag(WALLS[(i-1+n)%n])?'s':'e'] }) }
// geometria: per ogni tratto la faccia interna (gruppo = materiale del suo pannello, UV = posizione vera del pannello),
// la faccia esterna (stesso pannello, letto da fuori) e il bordo in cima (gruppo 0, nero). Angoli a mitra come bandGeometry.
function playWallGeometry(pts,plan,{T,H}){
  const n=pts.length, nrm=i=>{ const [x1,z1]=pts[i%n], [x2,z2]=pts[(i+1)%n], L=Math.hypot(x2-x1,z2-z1); return [(z2-z1)/L,-(x2-x1)/L] };
  const off=pts.map((p,i)=>{ const n0=nrm((i-1+n)%n), n1=nrm(i); let mx=n0[0]+n1[0], mz=n0[1]+n1[1]; const ml=Math.hypot(mx,mz)||1; mx/=ml; mz/=ml;
    const k=T/Math.max(.25,mx*n0[0]+mz*n0[1]); return [p[0]+mx*k,p[1]+mz*k] });
  const quads=[];
  for(let i=0;i<n;i++){ const a=pts[i], b=pts[(i+1)%n], ao=off[i], bo=off[(i+1)%n], L=Math.hypot(b[0]-a[0],b[1]-a[1]), [nx,nz]=nrm(i), {gi,w,at}=plan[i];
    const s0=at==='s'?0:at==='e'?L-w:(L-w)/2, ua=-s0/w, ub=(L-s0)/w;
    quads.push([gi,[[a[0],0,a[1]],[b[0],0,b[1]],[b[0],H,b[1]],[a[0],H,a[1]]],[-nx,0,-nz],[[ua,0],[ub,0],[ub,1],[ua,1]]]);
    // faccia esterna: lo stesso pannello nello stesso punto del muro, letto da fuori (da sinistra a destra = da b verso a)
    const dx=(b[0]-a[0])/L, dz=(b[1]-a[1])/L, sa=(ao[0]-a[0])*dx+(ao[1]-a[1])*dz, sb=L+(bo[0]-b[0])*dx+(bo[1]-b[1])*dz, uo=s=>(s0+w-s)/w;
    quads.push([gi,[[bo[0],0,bo[1]],[ao[0],0,ao[1]],[ao[0],H,ao[1]],[bo[0],H,bo[1]]],[nx,0,nz],[[uo(sb),0],[uo(sa),0],[uo(sa),1],[uo(sb),1]]]);
    quads.push([0,[[a[0],H,a[1]],[b[0],H,b[1]],[bo[0],H,bo[1]],[ao[0],H,ao[1]]],[0,1,0],[[0,0],[1,0],[1,1],[0,1]]]) }
  quads.sort((p,q)=>p[0]-q[0]);
  const P=[],N=[],UV=[],idx=[],g=new THREE.BufferGeometry(); let vi=0, start=0;
  quads.forEach(([gi,V,nn,U],j)=>{ V.forEach((v,k)=>{ P.push(...v); N.push(...nn); UV.push(...U[k]) }); idx.push(vi,vi+1,vi+2,vi,vi+2,vi+3); vi+=4;
    if(j===quads.length-1||quads[j+1][0]!==gi){ g.addGroup(start,idx.length-start,gi); start=idx.length } });
  g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(UV,2)); g.setIndex(idx);
  return g }
/* pannello sponsor (prompt 41): come prima (immagine piena, senza ombre né sole: emissiveMap) + solo la luce dei fari dei robot
   (le luci a cono e puntiformi; sole, cielo e luce ambiente tolti dallo shader) */
function panelMaterial(map){
  const m=new THREE.MeshLambertMaterial({map,emissiveMap:map,emissive:0xffffff,toneMapped:false});
  m.onBeforeCompile=sh=>{ sh.fragmentShader=sh.fragmentShader.replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin
    .replaceAll('( NUM_DIR_LIGHTS > 0 )','( 0 > 0 )').replaceAll('( NUM_HEMI_LIGHTS > 0 )','( 0 > 0 )').replace('getAmbientLightIrradiance( ambientLightColor )','vec3( 0.0 )')) };
  m.customProgramCacheKey=()=>'panel-lamps';
  return m }
/* tappeto di Play (prompt 41 b): i fari non fanno ombra, quindi la loro luce passava attraverso le sponde e illuminava il tappeto
   fuori. Con LAMP_IN.value = 1 (solo in partita, match.js gameLights) le luci a cono arrivano al tappeto solo dentro il perimetro
   interno delle sponde (ottagono di RING + tasche delle porte). Coordinate locali del piano 60 × 60 (vale a ogni scala). */
export const LAMP_IN={value:0};
export function lampMask(mat){
  const f=v=>(+v).toFixed(5), L=f(FIELD.lineR), C=f((RING[1][0]-RING[1][1])*K), M=f(FIELD.mouthB), B=f(FIELD.backR);
  const spot=THREE.ShaderChunk.lights_fragment_begin.split('NUM_SPOT_LIGHTS > 0');
  const begin=spot[0]+'NUM_SPOT_LIGHTS > 0'+spot.slice(1).join('NUM_SPOT_LIGHTS > 0').replace('RE_Direct( directLight','directLight.color *= lampInside();\n\t\tRE_Direct( directLight');
  mat.onBeforeCompile=sh=>{ sh.uniforms.uLampIn=LAMP_IN;
    sh.vertexShader='varying vec2 vLampP;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n\tvLampP = position.xy;');
    sh.fragmentShader=`uniform float uLampIn; varying vec2 vLampP;
float lampInside(){ if(uLampIn<.5) return 1.; vec2 p=abs(vLampP); const float e=.0008;
  float field=step(p.x,${L}+e)*step(p.y,${L}+e)*step(p.x+p.y,${C}+e), pocket=step(p.y,${M}+e)*step(p.x,${B}+e);
  return max(field,pocket); }
`+sh.fragmentShader.replace('#include <lights_fragment_begin>',begin) };
  mat.customProgramCacheKey=()=>'pitch-lamps';
  mat.needsUpdate=true; return mat }
/* campo completo di Play: tappeto (texture da campo.svg) e le sponde con i pannelli veri (sopra) */
export async function buildField({logos=true,shadow=true,mat=true}={}){
  const G=new THREE.Group(); G.name='field';
  if(mat){ const tex=await fieldTexture();
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(.6,.6),new THREE.MeshStandardMaterial({map:tex,roughness:.92,metalness:0}));
    floor.rotation.x=-Math.PI/2; floor.receiveShadow=shadow; G.add(floor) }
  const pts=WALLS.map(w=>[w.x1,w.z1]), wallM=new THREE.MeshStandardMaterial({color:0x0a0a0a,roughness:.55,metalness:0});
  const plan=wallPanels(), keys=[...new Set(plan.map(p=>p[0]))];
  const mats=[wallM,...await Promise.all(keys.map(async k=>logos?panelMaterial(await panelTexture(...PANELS[k])):wallM))];
  const band=new THREE.Mesh(playWallGeometry(pts,plan.map(([k,at])=>({gi:1+keys.indexOf(k),w:PANELS[k][1]*K,at})),PLAY_WALL),mats);
  band.castShadow=shadow; band.receiveShadow=false; G.add(band);
  return G;
}
/* ---------------- palla (prompt 28 b): vetro arancio trasparente con riflessi, ombra di contatto ----------------
   Vetro vero di three.js (`transmission`): attraverso la palla si vede, rifratto e tinto d'arancio, quello che sta dietro;
   riflessi dell'ambiente netti (le "finestre" bianche). `glow` = un po' di arancio proprio, perché sul campo scuro
   il vetro non diventi nero. */
export const BALL={
  trans:1,              // trasparenza del vetro (0 = arancio pieno opaco, 1 = tutto vetro)
  body:.85,             // arancio della superficie (0 = vetro chiaro, il colore viene solo dallo spessore; 1 = tutto arancio, rosso scuro sul campo)
  ior:1.5,              // indice di rifrazione (vetro 1,5): quanto si deforma ciò che si vede attraverso
  rough:.03,            // superficie: 0 = vetro liscio, riflessi netti
  tint:.028,            // distanza (m) dopo cui la luce che attraversa ha preso tutto il colore arancio (più piccolo = arancio più carico):
                        // il centro (più spesso) è più arancio dei bordi, come una biglia
  env:.8,               // forza dei riflessi dell'ambiente (più alto = bordo più bianco)
  spec:.6,              // forza dei riflessi in generale (bordo bianco e punti di luce)
  glow:.3,              // arancio proprio del vetro (più alto = meno trasparente)
  shadow:.5,            // ombra di contatto: opacità a terra
  shadowR:1.7,          // ombra di contatto: raggio in raggi della palla
  shadowFade:.03,       // ombra di contatto: altezza (m) a cui sparisce (palla sollevata)
};
let ballRes=null;
function ballResources(){
  if(ballRes) return ballRes;
  const mat=new THREE.MeshPhysicalMaterial({color:new THREE.Color(0xffffff).lerp(new THREE.Color(ORANGE_HEX),BALL.body),metalness:0,roughness:BALL.rough,
    transmission:BALL.trans,ior:BALL.ior,thickness:FIELD.ballR*2,attenuationColor:ORANGE_HEX,attenuationDistance:BALL.tint,
    specularIntensity:BALL.spec,emissive:ORANGE_HEX,emissiveIntensity:BALL.glow,
    envMap:S3.env||null,envMapIntensity:BALL.env});   // envMap proprio: l'intensità dell'ambiente della scena (.35 in Play) non lo spegne
  // ombra di contatto: macchia radiale morbida
  const s=128, sc=document.createElement('canvas'); sc.width=sc.height=s; const y=sc.getContext('2d');
  const g=y.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2); g.addColorStop(0,'rgba(0,0,0,1)'); g.addColorStop(.35,'rgba(0,0,0,.55)'); g.addColorStop(.7,'rgba(0,0,0,.15)'); g.addColorStop(1,'rgba(0,0,0,0)');
  y.fillStyle=g; y.fillRect(0,0,s,s);
  const blob=new THREE.CanvasTexture(sc);
  const plane=new THREE.PlaneGeometry(2,2); plane.rotateX(-Math.PI/2);
  ballRes={geo:new THREE.SphereGeometry(FIELD.ballR,48,32),mat,blob,plane};
  return ballRes;
}
export function makeBall(){
  const R=ballResources(), m=new THREE.Mesh(R.geo,R.mat); m.castShadow=true;
  // ombra di contatto: figlia della palla (sparisce con lei) ma sempre piatta a terra, sotto il centro, senza girare
  const sh=new THREE.Mesh(R.plane,new THREE.MeshBasicMaterial({map:R.blob,transparent:true,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
  sh.matrixAutoUpdate=false; sh.frustumCulled=false; sh.renderOrder=1;
  sh.updateMatrixWorld=function(){ const e=this.parent.matrixWorld.elements, h=Math.max(0,e[13]-FIELD.ballR), k=Math.max(0,1-h/BALL.shadowFade);
    this.visible=k>0; this.material.opacity=BALL.shadow*k; const r=FIELD.ballR*BALL.shadowR*(1+h/BALL.shadowFade*.6);
    this.matrixWorld.makeScale(r,1,r).setPosition(e[12],.0006,e[14]) };
  sh.updateWorldMatrix=function(){ this.updateMatrixWorld() };
  m.add(sh); return m;
}
export function lights(scene,{shadow=false,size=.5,dir=[.35,1,.55]}={}){
  scene.environment=S3.env;
  const h=new THREE.HemisphereLight(0xffffff,0x444444,.55); scene.add(h);
  const d=new THREE.DirectionalLight(0xffffff,1.6); d.position.set(...dir); scene.add(d); scene.add(d.target);
  if(shadow){ d.castShadow=true; d.shadow.mapSize.set(2048,2048); const c=d.shadow.camera; c.left=c.bottom=-size; c.right=c.top=size; c.near=.01; c.far=4;
    d.shadow.bias=-.0004; d.shadow.normalBias=.002; d.position.multiplyScalar(1.4) }
  return d;
}
