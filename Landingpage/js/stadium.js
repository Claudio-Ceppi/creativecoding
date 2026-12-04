/* =====================================================================
   stadium.js — lo stadio in scala "robot" (metri): il campo è il disegno di campo.svg ingrandito 10 volte (6 × 6 m),
   tribune a gradoni tutt'attorno (anello rettangolare con angoli arrotondati), folla instanziata animata nello shader
   (saltelli, braccia, sciarpe), bandiere che sventolano, striscioni e cartelloni LED con scritte in Autoscape,
   coreografia a mosaico, tetto con la striscia di luce, quattro torri faro con i coni di luce, tunnel dei giocatori,
   viale d'ingresso esterno con la facciata dove si compone "Autoscape". Tutto costruito in codice (niente modelli).
   Colori: struttura realistica (cemento, acciaio, luce calda/fredda); tifo nei colori del poster.
   ===================================================================== */
import { THREE, S3, fieldTexture, logoTextures, FIELD, WALLS, ORANGE_HEX, bandGeometry, sponsorStrip, stripTexture } from './stage3d.js';
import { G } from './font.js';
import { mergeGeometries } from '../libs/jsm/utils/BufferGeometryUtils.js';

export const SC=10;                                  // campo dello stadio = campo.svg × 10
export const ST={ inner:3.45, outer:7.4, rc:1.1, podium:.5, tunnelW:.62, tunnelH:.44, facadeZ:7.75, corridorEnd:13.6, roofY:3.15 };
const ORANGE='#F54128';
const rnd=(()=>{ let s=12345; return ()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff } })();

/* ---------- percorso: rettangolo arrotondato (mezzo lato a, raggio r), parametro t ∈ [0,1) → punto e normale verso il campo ---------- */
function rrect(a,r){ const s=a-r, segs=[]; // 4 lati + 4 archi
  const L=8*s+2*Math.PI*r; return {L,at(t){ let d=((t%1)+1)%1*L;
    const sides=[[[-s,-a],[s,-a],[0,1]],[[a,-s],[a,s],[-1,0]],[[s,a],[-s,a],[0,-1]],[[-a,s],[-a,-s],[1,0]]], arcs=[[s,-s,-Math.PI/2],[s,s,0],[-s,s,Math.PI/2],[-s,-s,Math.PI]];
    for(let i=0;i<4;i++){ if(d<=2*s){ const [p0,p1,n]=sides[i], k=d/(2*s); return {x:p0[0]+(p1[0]-p0[0])*k,z:p0[1]+(p1[1]-p0[1])*k,nx:n[0],nz:n[1],side:i} } d-=2*s;
      const al=Math.PI/2*r; if(d<=al){ const [cx,cz,a0]=arcs[i], ang=a0+d/r; return {x:cx+r*Math.cos(ang),z:cz+r*Math.sin(ang),nx:-Math.cos(ang),nz:-Math.sin(ang),side:-1} } d-=al }
    return {x:-s,z:-a,nx:0,nz:1,side:0} }} }
// profilo delle tribune: distanza dal bordo interno → altezza (gradoni)
export function standY(d){ if(d<0) return 0; const P=ST.podium; if(d<1.9) return P+Math.floor(d/.12)*.075; if(d<2.2) return P+16*.075+.05; return P+16*.075+.35+Math.floor((d-2.2)/.12)*.088 }
const ROWS=(()=>{ const r=[]; for(let d=.06;d<1.9;d+=.12) r.push(d); for(let d=2.26;d<ST.outer-ST.inner-.1;d+=.12) r.push(d); return r })();

/* ---------- testo in Autoscape su canvas (contorni veri) ---------- */
export function textCanvas(str,{w=114,h=128,pad=.18,bg=ORANGE,fg='#000',tracking=0,minW=0}={}){
  const size=h*(1-2*pad)/.7, s=size/1000; let adv=0; for(const ch of str){ const g=G.get(ch,w); adv+=(g?g.adv:640)+tracking } adv*=s;
  const W=Math.max(minW,Math.ceil(adv+h*pad*2)), c=document.createElement('canvas'); c.width=Math.min(S3.maxTex,W); c.height=h; const x=c.getContext('2d');
  x.fillStyle=bg; x.fillRect(0,0,c.width,h); x.fillStyle=fg; let ox=(c.width-adv)/2; const base=h*(1-pad)+(h*pad*0)-h*.02;
  for(const ch of str){ const g=G.get(ch,w); if(g&&!g.empty){ x.save(); x.translate(ox,base); x.fill(new Path2D(G.d(g,0,0,s))); x.restore() } ox+=((g?g.adv:640)+tracking)*s }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=S3.aniso; return {t,ar:c.width/h,canvas:c} }

/* ---------- cielo: cupola con il gradiente (arancio all'orizzonte → notte) ---------- */
function sky(){ const g=new THREE.SphereGeometry(60,32,16), m=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{uDim:{value:1},uNight:{value:0},uHor:{value:new THREE.Color(ORANGE)},uTop:{value:new THREE.Color('#6e2114')},uNightHor:{value:new THREE.Color('#2a1a17')},uNightTop:{value:new THREE.Color('#05060a')}},
  vertexShader:`varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader:`varying vec3 vP; uniform float uNight; uniform float uDim; uniform vec3 uHor,uTop,uNightHor,uNightTop;
    void main(){ float h=clamp(vP.y,0.,1.); vec3 a=mix(uHor,uNightHor,uNight), b=mix(uTop,uNightTop,uNight); vec3 c=mix(a,b,pow(h,.55));
      float st=step(.9985,fract(sin(dot(floor(vP.xz*300.),vec2(12.9898,78.233)))*43758.5453))*smoothstep(.25,.6,h)*uNight; gl_FragColor=vec4((c+st*.6)*uDim,1.); }`});
  const s=new THREE.Mesh(g,m); s.renderOrder=-10; return s }

/* ---------- gradoni (superfici sottili lungo il percorso) ---------- */
function standsGeometry(){ const P=[], N=[], C=[], idx=[]; const seg=220, conc=new THREE.Color('#4a4644'), seat=new THREE.Color('#2b2a2a'), seat2=new THREE.Color('#1f1e1e');
  const steps=[]; let prevY=0, prevD=0;
  // profilo: lista di punti (d,y) a gradoni
  const prof=[[0,ST.podium]]; for(let d=.12;d<=ST.outer-ST.inner+1e-6;d+=.03){ const y=standY(d-.0001); const last=prof[prof.length-1]; if(Math.abs(y-last[1])>1e-4){ prof.push([d,last[1]]); prof.push([d,y]) } }
  prof.push([ST.outer-ST.inner,prof[prof.length-1][1]]);
  const path=rrect(ST.inner,ST.rc), rings=[];
  for(let i=0;i<=seg;i++){ const t=i/seg, p=path.at(t); rings.push(p) }
  // per ogni tratto del profilo, una striscia lungo l'anello
  for(let k=0;k<prof.length-1;k++){ const [d0,y0]=prof[k], [d1,y1]=prof[k+1]; const vert=Math.abs(d1-d0)<1e-6, base=P.length/3;
    const col=vert?conc:(k%4<2?seat:seat2);
    for(let i=0;i<=seg;i++){ const p=rings[i]; for(const [d,y] of [[d0,y0],[d1,y1]]){ P.push(p.x-p.nx*d,y,p.z-p.nz*d); if(vert) N.push(p.nx,0,p.nz); else N.push(0,1,0); C.push(col.r,col.g,col.b) } }
    for(let i=0;i<seg;i++){ const a=base+i*2, b=a+1, c=a+2, d=a+3; idx.push(a,c,b,b,c,d) } }
  // fronte del podio (con l'apertura del tunnel al centro del lato +z) e muro esterno
  const front=[]; const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setAttribute('color',new THREE.Float32BufferAttribute(C,3)); g.setIndex(idx);
  return g }
// gap = mezza larghezza di un varco ESATTO e simmetrico sul lato +z (x ∈ −gap…+gap): i tratti vengono tagliati proprio lì
function wallStrip(path,d,y0,y1,seg,skip,gap){ const P=[],N=[],idx=[]; let n=0;
  const quad=(a,b)=>{ for(const p of [a,b]) for(const y of [y0,y1]){ P.push(p.x-p.nx*d,y,p.z-p.nz*d); N.push(p.nx,0,p.nz) } idx.push(n,n+2,n+1,n+1,n+2,n+3); n+=4 };
  for(let i=0;i<seg;i++){ const t0=i/seg, t1=(i+1)/seg, a=path.at(t0), b=path.at(t1); if(skip&&skip(a,b)) continue;
    if(gap&&a.side===2&&b.side===2){ const lo=Math.min(a.x,b.x), hi=Math.max(a.x,b.x); if(hi<=-gap||lo>=gap){ quad(a,b); continue }
      const at=x=>({...a,x}); // lato dritto: basta spostare la x
      if(a.x>b.x){ if(a.x>gap) quad(a,at(Math.max(gap,b.x))); if(b.x<-gap) quad(at(Math.min(-gap,a.x)),b) } else { if(a.x<-gap) quad(a,at(Math.min(-gap,b.x))); if(b.x>gap) quad(at(Math.max(gap,a.x)),b) }
      continue }
    quad(a,b) }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setIndex(idx); return g }

/* ---------- folla instanziata: corpo, testa, braccia, sciarpa; animata nello shader ---------- */
function personGeometry(){ const parts=[]; const add=(w,h,d,x,y,z,part)=>{ const b=new THREE.BoxGeometry(w,h,d); b.translate(x,y,z); const n=b.attributes.position.count; b.setAttribute('aPart',new THREE.Float32BufferAttribute(new Array(n).fill(part),1)); parts.push(b) };
  add(.034,.05,.022,0,.045,0,0);           // busto
  add(.022,.024,.022,0,.083,0,0);          // testa
  add(.03,.032,.026,0,.012,.004,0);        // gambe/sedile
  add(.009,.034,.009,-.022,.058,0,1);      // braccio sinistro
  add(.009,.034,.009,.022,.058,0,2);       // braccio destro
  add(.075,.012,.003,0,.112,-.004,3);      // sciarpa tesa sopra la testa
  return mergeGeometries(parts,false) }
function crowdMaterial(){ const m=new THREE.MeshLambertMaterial({color:0xffffff});
  m.onBeforeCompile=sh=>{ sh.uniforms.uT={value:0}; sh.uniforms.uEx={value:.25}; m.userData.sh=sh;
    sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
      attribute float aPart; attribute vec4 aData; attribute vec3 aScarf; uniform float uT; uniform float uEx;`)
    .replace('#include <color_vertex>',`#include <color_vertex>
      if(aPart>2.5) vColor=aScarf;`).replace('#include <begin_vertex>',`vec3 transformed=vec3(position);
      float ph=aData.x, en=aData.y, ex=clamp(uEx*(.55+en),0.,1.);
      float jump=max(0.,sin(uT*(6.+en*4.)+ph*6.2832))*.03*ex*ex;
      float sway=sin(uT*2.+ph*6.2832)*.004*(1.-ex);
      float up=clamp(ex*1.4-.15+sin(uT*3.+ph*9.)*.25*ex,0.,1.);
      if(aPart>.5&&aPart<2.5){ float sgn=aPart<1.5?-1.:1.; vec3 sh0=vec3(sgn*.022,.075,0.); vec3 p=transformed-sh0; float a=sgn*mix(0.,2.6,up);
        p=vec3(p.x*cos(a)-p.y*sin(a),p.x*sin(a)+p.y*cos(a),p.z); transformed=sh0+p; }
      if(aPart>2.5){ float on=aData.z*step(.35,up); transformed*=vec3(on,on,on); transformed.y+= (1.-on)*-.2; transformed.y+=sin(uT*5.+ph*7.)*.004; }
      transformed.y+=jump; transformed.x+=sway;`);
  };
  return m }
function flagGeometry(){ const g=new THREE.PlaneGeometry(.11,.075,8,2); g.translate(.055,.0375,0); return g }
function flagMaterial(){ const m=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide});
  m.onBeforeCompile=sh=>{ sh.uniforms.uT={value:0}; sh.uniforms.uEx={value:.3}; m.userData.sh=sh;
    sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
      attribute vec4 aData; uniform float uT; uniform float uEx;`).replace('#include <begin_vertex>',`vec3 transformed=vec3(position);
      float k=position.x/.11; transformed.z+=sin(uT*(5.+uEx*5.)+position.x*60.+aData.x*6.28)*.012*k; transformed.y+=sin(uT*3.+aData.x*6.28)*.006*k;
      float wave=sin(uT*(1.5+uEx*3.)+aData.x*6.28)*(.35+uEx*.6); float c=cos(wave), s=sin(wave);
      transformed=vec3(transformed.x*c-transformed.z*s,transformed.y,transformed.x*s+transformed.z*c);`) };
  return m }

/* ---------- cartellone LED che scorre ---------- */
function ledTexture(){ const words=['AUTOSCAPE','LL AUTOSCAPE STRAIGHT VAR','WGHT 50—140','MONOSPACED SANS','LINETO','SUPSI','640 UNITS','KICK-OFF'];
  const h=96, parts=words.map((w,i)=>textCanvas(w,{h,w:i%2?114:135,bg:i%2?'#000':ORANGE,fg:i%2?'#fff':'#000',pad:.24}).canvas);
  const W=parts.reduce((a,c)=>a+c.width+h*.6,0), c=document.createElement('canvas'); c.width=Math.min(S3.maxTex,W); c.height=h; const x=c.getContext('2d'); let ox=0;
  for(const p of parts){ x.fillStyle='#000'; x.fillRect(ox,0,h*.6,h); ox+=h*.6; x.drawImage(p,ox,0); ox+=p.width }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=THREE.RepeatWrapping; t.anisotropy=S3.aniso; return {t,len:c.width/h} }

/* =====================================================================
   build: restituisce i gruppi e una funzione update(t, dt, excitement)
   ===================================================================== */
export async function buildStadium(scene,{quality=1}={}){
  const root=new THREE.Group(); root.name='stadium'; scene.add(root);
  const out={root,sky:sky(),update:null,pitch:null,led:[],mosaic:null};
  scene.add(out.sky);
  // ---- campo grande: tappeto da campo.svg, contorno scuro
  const tex=await fieldTexture();
  const pitchG=new THREE.Group(); pitchG.name='pitch';
  const mat=new THREE.Mesh(new THREE.PlaneGeometry(.6,.6),new THREE.MeshStandardMaterial({map:tex,roughness:1,metalness:0,envMapIntensity:.15}));
  mat.rotation.x=-Math.PI/2; mat.receiveShadow=true; pitchG.add(mat);
  pitchG.scale.setScalar(SC); scene.add(pitchG); out.pitch=pitchG; out.pitchMat=mat;
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.MeshStandardMaterial({color:0x1d1c1b,roughness:1,envMapIntensity:.2})); ground.rotation.x=-Math.PI/2; ground.position.y=-.002; ground.receiveShadow=true; root.add(ground);
  // ---- cartelloni LED: UNA fascia continua (angoli vivi) attorno al campo, dietro le porte, con il varco del tunnel sul lato +z.
  //      Gli stessi sponsor del campo piccolo, su entrambe le facce, che scorrono come un LED.
  const SS=await sponsorStrip(), ledH=.16, h=FIELD.half*SC;
  // stesso perimetro delle sponde (linee di fondo, angoli smussati, tasche delle porte), ×10; si parte dal bordo del varco del tunnel
  const ring=WALLS.map(w=>[w.x1*SC,w.z1*SC]), k0=WALLS.findIndex(w=>w.z1>0&&Math.abs(w.z1-w.z2)<1e-6&&w.x1>0&&w.x2<0);
  const ringCW=[[-.42,h]]; for(let i=1;i<=WALLS.length;i++){ ringCW.push(ring[(k0+i)%WALLS.length]) } ringCW.pop(); ringCW.push(ring[k0]); ringCW.push([.42,h]);
  const ledTi=stripTexture(SS,ledH*.84), ledTo=stripTexture(SS,ledH*.84);
  const ledMat=t=>{ t.repeat.y=1/.84; t.offset.y=-.08/.84; t.wrapT=THREE.ClampToEdgeWrapping; const m=new THREE.MeshBasicMaterial({map:t,toneMapped:false});
    m.onBeforeCompile=sh=>{ sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
      vec2 mu=vMapUv; float inside=step(0.,mu.y)*step(mu.y,1.); vec4 sampledDiffuseColor=texture2D(map,mu); diffuseColor*=mix(vec4(.03,.03,.03,1.),sampledDiffuseColor,inside);
      #endif`) }; return m };
  const ledIn=ledMat(ledTi), ledOut=ledMat(ledTo), ledCap=new THREE.MeshStandardMaterial({color:0x0b0b0b,roughness:.6});
  const ledGroup=new THREE.Group(); const band=new THREE.Mesh(bandGeometry(ringCW,{T:.05,H:ledH,closed:false}),[ledIn,ledOut,ledCap,ledCap]); band.castShadow=quality>.6; ledGroup.add(band);
  out.led=[ledTi,ledTo]; out.ledMats=[ledIn,ledOut];   // scorrono come un LED (out.update); quelli del campo piccolo restano fermi
  root.add(ledGroup); out.ledGroup=ledGroup; (out.furn||(out.furn=[])).push(ledGroup);
  // reti delle porte grandi (telaio bianco, rete chiara)
  const netM=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.22,side:THREE.DoubleSide,depthWrite:false}), postM=new THREE.MeshStandardMaterial({color:0xf2f2f2,roughness:.4});
  for(const sx of [-1,1]){ const gx=sx*FIELD.lineR*SC, bx=sx*FIELD.backR*SC, mz=FIELD.mouthB*SC, H=.42, g=new THREE.Group();
    for(const z of [-mz,mz]){ const p=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,H,10),postM); p.position.set(gx,H/2,z); g.add(p) }
    const bar=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,2*mz,10),postM); bar.rotation.x=Math.PI/2; bar.position.set(gx,H,0); g.add(bar);
    const back=new THREE.Mesh(new THREE.PlaneGeometry(2*mz-.03,H),netM); back.position.set(bx-sx*.015,H/2,0); back.rotation.y=Math.PI/2; g.add(back);
    const top=new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(bx-gx)-.015,2*mz-.03),netM); top.rotation.x=Math.PI/2; top.position.set((gx+bx)/2,H,0); g.add(top);
    for(const z of [-mz,mz]){ const s=new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(bx-gx)-.015,H),netM); s.position.set((gx+bx)/2-sx*.0075,H/2,z-Math.sign(z)*.015); g.add(s) }
    root.add(g); (out.furn||(out.furn=[])).push(g) }
  // ---- tribune
  const sm=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85,metalness:0}); const stands=new THREE.Mesh(standsGeometry(),sm); stands.receiveShadow=false; root.add(stands);
  const path=rrect(ST.inner,ST.rc), pathOut=rrect(ST.outer,ST.rc+(ST.outer-ST.inner));
  const concM=new THREE.MeshStandardMaterial({color:0x3a3634,roughness:.9,side:THREE.DoubleSide});
  // fronte del podio con il varco del tunnel (lato +z, x ∈ ±tunnelW/2)
  const TW=ST.tunnelW/2;
  const pod=new THREE.Mesh(wallStrip(path,0,0,ST.podium,220,null,TW),new THREE.MeshStandardMaterial({color:0x111111,roughness:.7,side:THREE.DoubleSide})); root.add(pod);
  const podTop=new THREE.Mesh(new THREE.PlaneGeometry(ST.tunnelW,ST.podium-ST.tunnelH),pod.material); podTop.position.set(0,(ST.podium+ST.tunnelH)/2,ST.inner); root.add(podTop);
  const topY=standY(ST.outer-ST.inner-.01)+.25;
  const facade=new THREE.Mesh(wallStrip(path,ST.outer-ST.inner,0,topY,220,null,TW),new THREE.MeshStandardMaterial({color:0x2a2726,roughness:.95,side:THREE.DoubleSide})); root.add(facade);
  const facTop=new THREE.Mesh(new THREE.PlaneGeometry(ST.tunnelW,topY-ST.tunnelH),facade.material); facTop.position.set(0,(topY+ST.tunnelH)/2,ST.outer); root.add(facTop);
  // parapetto della balconata (fronte dell'anello superiore) — qui vanno gli striscioni
  const balD=2.22, balY0=standY(2.21), balY1=balY0+.12; const bal=new THREE.Mesh(wallStrip(path,balD,balY0-.02,balY1,220),new THREE.MeshStandardMaterial({color:0x151515,roughness:.7,side:THREE.DoubleSide})); root.add(bal);
  // tetto a sbalzo con la striscia di luce sul bordo interno
  const roofIn=5.2, roofY=ST.roofY; const roofG=(()=>{ const P=[],idx=[],seg=220, pi=rrect(roofIn,ST.rc+.2*0+ (roofIn-ST.inner)), po=pathOut; let n=0;
    for(let i=0;i<=seg;i++){ const a=pi.at(i/seg), b=po.at(i/seg); P.push(a.x,roofY,a.z,b.x,roofY+.35,b.z); if(i<seg){ idx.push(n,n+2,n+1,n+1,n+2,n+3) } n+=2 }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setIndex(idx); g.computeVertexNormals(); return g })();
  const roof=new THREE.Mesh(roofG,new THREE.MeshStandardMaterial({color:0x1b1a1a,roughness:.8,side:THREE.DoubleSide})); root.add(roof);
  const strip=new THREE.Mesh(wallStrip(rrect(roofIn,ST.rc+roofIn-ST.inner),0,roofY-.05,roofY,220),new THREE.MeshBasicMaterial({color:0xfff4e0,side:THREE.DoubleSide,toneMapped:false})); root.add(strip);
  // pilastri del tetto
  const colM=new THREE.MeshStandardMaterial({color:0x2e2c2b,roughness:.6,metalness:.3});
  for(let i=0;i<28;i++){ const p=pathOut.at(i/28); const c=new THREE.Mesh(new THREE.BoxGeometry(.08,roofY+.35,.08),colM); c.position.set(p.x+p.nx*.05,(roofY+.35)/2,p.z+p.nz*.05); root.add(c) }
  // ---- torri faro con i coni di luce
  const glowExtra=[]; const masts=[]; const lampTex=(()=>{ const c=document.createElement('canvas'); c.width=128; c.height=64; const x=c.getContext('2d'); x.fillStyle='#222'; x.fillRect(0,0,128,64); for(let i=0;i<8;i++)for(let j=0;j<4;j++){ x.fillStyle='#fffdf2'; x.fillRect(4+i*15.5,4+j*15,11,11) } const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=S3.aniso; return t })();
  const coneN=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,fog:false,uniforms:{uI:{value:.09}},
    vertexShader:`varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY=uv.y; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader:`varying float vY; varying vec3 vN; varying vec3 vV; uniform float uI; void main(){ float f=pow(abs(dot(vN,vV)),2.2); float fade=pow(vY,2.4)*smoothstep(0.,.12,1.-vY+.12); gl_FragColor=vec4(vec3(1.,.97,.9)*uI*f*fade,1.); }`});
  const trussGeo=(()=>{ const parts=[], H=6.2, add=(g)=>parts.push(g);
    for(const [ax,az] of [[-1,-1],[1,-1],[1,1],[-1,1]]){ const b=new THREE.BoxGeometry(.025,H,.025); b.translate(ax*.11,H/2,az*.11); add(b) }
    for(let y=.4;y<H;y+=.55) for(const [ax,az,rot] of [[0,-1,0],[0,1,0],[-1,0,1],[1,0,1]]){ const b=new THREE.BoxGeometry(.012,.31,.012); b.rotateZ(.785); if(rot) b.rotateY(Math.PI/2); b.translate(ax*.11,y,az*.11); add(b);
      const h=new THREE.BoxGeometry(rot?.012:.22,.012,rot?.22:.012); h.translate(ax*.11,y-.15,az*.11); add(h) }
    return mergeGeometries(parts,false) })();
  for(const [sx,sz] of [[-1,-1],[1,-1],[1,1],[-1,1]]){ const g=new THREE.Group(), X=sx*7.7, Z=sz*7.7, H=6.2;
    const pole=new THREE.Mesh(trussGeo,colM); pole.position.set(X,0,Z); pole.rotation.y=Math.atan2(sx,sz); g.add(pole);
    const head=new THREE.Mesh(new THREE.BoxGeometry(1.1,.55,.06),new THREE.MeshBasicMaterial({map:lampTex,toneMapped:false})); head.position.set(X,H+.2,Z); head.lookAt(0,0,0); head.rotateX(-.25); g.add(head);
    const back=new THREE.Mesh(new THREE.BoxGeometry(1.14,.59,.05),colM); back.position.copy(head.position); back.quaternion.copy(head.quaternion); back.translateZ(-.05); g.add(back);
    // cono di luce: parte dal faro (stretto) e svanisce prima di toccare il campo (niente trapezi chiari a terra)
    const from=head.position.clone(), to=new THREE.Vector3(-sx*1.2,0,-sz*1.2), dir=to.clone().sub(from), L=dir.length()*.72; dir.normalize();
    const cg=new THREE.CylinderGeometry(.32,2.1,L,28,1,true); cg.translate(0,-L/2,0);
    const cone=new THREE.Mesh(cg,coneN); cone.position.copy(from); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0,-1,0),dir); g.add(cone);
    root.add(g); masts.push({head,from,to}) }
  // ---- luci: emisfera scura + 4 spot dalle torri + luce della striscia del tetto
  const LG=new THREE.Group(); LG.name='stadiumLights'; scene.add(LG); out.lights=LG;
  const HEMI=.6, hemi=new THREE.HemisphereLight(0xa9b3c8,0x2a221c,HEMI); LG.add(hemi);
  // fari: coni larghi e penombra piena → luce morbida e uniforme sul campo
  const SPOT=quality>.6?95:80; const spots=masts.map(m=>{ const s=new THREE.SpotLight(0xfff3e2,SPOT,40,1.0,1,1.25); s.position.copy(m.from); s.target.position.copy(m.to).multiplyScalar(.2); LG.add(s); LG.add(s.target); return s });
  out.spots=spots; out.hemi=hemi;
  // ---- folla
  const seats=[]; const sideOf=p=>p.side;
  for(const d of ROWS){ const y=standY(d)+.0, n=Math.floor(rrect(ST.inner+d,ST.rc+d).L/.072), pr=rrect(ST.inner+d,ST.rc+d);
    for(let i=0;i<n;i++){ const t=(i+rnd()*.3)/n, p=pr.at(t); if(p.side===2&&Math.abs(p.x)<ST.tunnelW/2+.15&&d<1.0) continue; if(rnd()<.06) continue; seats.push({x:p.x,y,z:p.z,nx:p.nx,nz:p.nz,d,side:sideOf(p)}) } }
  const keep=Math.max(.25,Math.min(1,quality)); const crowdList=seats.filter(()=>rnd()<keep);
  const isMos=s=>s.side===0&&Math.abs(s.x)<2.4; crowdList.sort((a,b)=>(isMos(b)?1:0)-(isMos(a)?1:0));
  const pg=personGeometry(), cm=crowdMaterial(), crowd=new THREE.InstancedMesh(pg,cm,crowdList.length);
  const aData=new Float32Array(crowdList.length*4), aScarf=new Float32Array(crowdList.length*3), m4=new THREE.Matrix4(), q=new THREE.Quaternion(), sc=new THREE.Vector3(), pos=new THREE.Vector3(), up=new THREE.Vector3(0,1,0);
  const shirts=['#F54128','#F54128','#111111','#eeeeee','#2a2a2a','#F54128','#d9d9d9'].map(c=>new THREE.Color(c)), scarfC=[new THREE.Color('#ffffff'),new THREE.Color(ORANGE),new THREE.Color('#111111')];
  // coreografia: mosaico sulla tribuna −z (dietro all'azione vista di lato) e nella curva +x
  const mosaic=document.createElement('canvas'); mosaic.width=900; mosaic.height=140; { const x=mosaic.getContext('2d'); x.fillStyle='#111'; x.fillRect(0,0,900,140); x.fillStyle=ORANGE; x.fillRect(0,0,900,22); x.fillRect(0,118,900,22);
    const s=118/1000*1.25, str='AUTOSCAPE'; let ox=(900-9*640*s)/2; for(const ch of str){ const g=G.get(ch,140); x.save(); x.translate(ox,70+700*s/2); x.fillStyle='#fff'; x.fill(new Path2D(G.d(g,0,0,s))); x.restore(); ox+=640*s } }
  const mdata=mosaic.getContext('2d').getImageData(0,0,900,140).data, sample=(u,v)=>{ const X=Math.min(899,Math.max(0,Math.round(u*899))), Y=Math.min(139,Math.max(0,Math.round(v*139))), i=(Y*900+X)*4; return new THREE.Color(mdata[i]/255,mdata[i+1]/255,mdata[i+2]/255).convertSRGBToLinear() };
  const maxD=ST.outer-ST.inner, mos=[];
  crowdList.forEach((s,i)=>{ pos.set(s.x,s.y,s.z); q.setFromAxisAngle(up,Math.atan2(s.nx,s.nz)); const k=.92+rnd()*.16; sc.set(k,k*(.95+rnd()*.12),k); m4.compose(pos,q,sc); crowd.setMatrixAt(i,m4);
    let col=shirts[Math.floor(rnd()*shirts.length)];
    if(s.side===0&&Math.abs(s.x)<2.4){ const u=(s.x+2.4)/4.8, v=1-s.d/maxD; col=sample(u,v); mos.push(i) }   // tribuna −z: AUTOSCAPE
    crowd.setColorAt(i,col);
    aData[i*4]=rnd(); aData[i*4+1]=rnd(); aData[i*4+2]=rnd()<(s.side===1||s.side===3?.45:.18)?1:0; aData[i*4+3]=0;
    const scf=scarfC[Math.floor(rnd()*3)]; aScarf[i*3]=scf.r; aScarf[i*3+1]=scf.g; aScarf[i*3+2]=scf.b });
  pg.setAttribute('aData',new THREE.InstancedBufferAttribute(aData,4)); pg.setAttribute('aScarf',new THREE.InstancedBufferAttribute(aScarf,3));
  crowd.instanceMatrix.needsUpdate=true; crowd.instanceColor.needsUpdate=true; crowd.frustumCulled=false; root.add(crowd); out.crowd=crowd; out.crowdN=crowdList.length; out.crowdMin=Math.max(crowdList.filter(isMos).length,Math.floor(crowdList.length*.45));
  // bandiere sulle curve (lati ±x)
  const flagsL=crowdList.filter(s=>(s.side===1||s.side===3)&&rnd()<.07*Math.max(.4,quality));
  const fg=flagGeometry(), fm=flagMaterial(), flags=new THREE.InstancedMesh(fg,fm,flagsL.length), fData=new Float32Array(flagsL.length*4);
  const fcol=[new THREE.Color(ORANGE),new THREE.Color('#ffffff'),new THREE.Color('#111111')];
  flagsL.forEach((s,i)=>{ pos.set(s.x,s.y+.13,s.z); q.setFromAxisAngle(up,Math.atan2(s.nx,s.nz)+Math.PI/2); m4.compose(pos,q,sc.set(1,1,1)); flags.setMatrixAt(i,m4); flags.setColorAt(i,fcol[i%3]); fData[i*4]=rnd() });
  fg.setAttribute('aData',new THREE.InstancedBufferAttribute(fData,4)); flags.instanceMatrix.needsUpdate=true; if(flags.instanceColor) flags.instanceColor.needsUpdate=true; flags.frustumCulled=false; root.add(flags);
  // aste delle bandiere
  { const pole=new THREE.CylinderGeometry(.002,.002,.16,4); pole.translate(0,.08,0); const pm=new THREE.InstancedMesh(pole,new THREE.MeshBasicMaterial({color:0x222222}),flagsL.length);
    flagsL.forEach((s,i)=>{ m4.compose(pos.set(s.x,s.y+.05,s.z),q.identity(),sc.set(1,1,1)); pm.setMatrixAt(i,m4) }); pm.frustumCulled=false; root.add(pm) }
  // ---- striscioni: teloni di stoffa appesi al parapetto della balconata (pieghe verticali, leggero ondeggiare) e al podio
  // tutti in inglese; quelli che piacciono restano, più frasi da tifosi (ironiche) sul nostro concept
  const BAN=[['COME ON AUTOSCAPE','#fff','#000'],['MONOSPACE ULTRAS',ORANGE,'#000'],['640 UNITS · ALWAYS','#fff','#000'],['WGHT 50—140','#000','#fff'],
    ['ONE AXIS, ONE LOVE',ORANGE,'#fff'],['LINETO END','#000',ORANGE],['EVERY GLYPH, SAME WIDTH','#fff','#000'],['BITMAP SINCE 1987','#000','#fff'],
    ['A vs B',ORANGE,'#000'],['STRAIGHT VAR FOREVER','#fff',ORANGE],['NO KERNING NEEDED','#000','#fff'],['CAP HEIGHT 700',ORANGE,'#fff'],
    ['ROBOT FOOTBALL CLUB','#fff','#000'],['SUPSI ULTRAS','#000',ORANGE],['TRACK TIGHT, PLAY WIDE','#fff','#000'],['FULL WEIGHT 140',ORANGE,'#000'],['LINETO SINCE 1998','#000','#fff'],['KICK-OFF 20:45','#fff',ORANGE]];
  // striscioni GRANDI (teloni sulla balconata, ben visibili quando la camera sale)
  // (prompt 07: tolti "i AND W: EQUAL RIGHTS" e "NO SERIFS, NO MERCY" con i loro due posti; gli altri restano dov'erano)
  const BIG=[['WE CAME FOR THE TYPE',ORANGE,'#000'],['TRACK ME IF YOU CAN','#000','#fff'],['640 OR NOTHING','#fff',ORANGE],['BOLD WHEN IT MATTERS','#000',ORANGE]];
  const clothM=[]; const cloth=(w,hgt,seed)=>{ const g=new THREE.PlaneGeometry(w,hgt,Math.max(16,Math.round(w*60)),4), P=g.attributes.position;
    for(let i=0;i<P.count;i++){ const x=P.getX(i), y=P.getY(i), yn=(y+hgt/2)/hgt, xn=(x+w/2)/w;           // yn = 1 sul bordo legato in alto
      const nf=Math.max(2,Math.round(w*3.5)), fold=Math.sin(xn*Math.PI*2*nf+seed)*Math.min(.0028,hgt*.02)*(.3+.7*(1-yn)), sag=Math.sin(xn*Math.PI)*Math.min(.003,hgt*.02)*(1-yn);
      P.setZ(i,fold+.002*(1-yn)); P.setY(i,y-sag) }
    g.computeVertexNormals(); return g };
  const banners=new THREE.Group(); let bi=0;
  const SLOTS=[[.006,.054],[.066,.113],[.132,.172],[.192,.232],[.255,.303],[.315,.362],[.388,.428],[.448,.488],[.506,.548],[.572,.614],[.638,.678],[.698,.738],[.756,.803],[.815,.862],[.888,.928],[.948,.988]];
  const balPath=rrect(ST.inner+balD-.005,ST.rc+balD-.005);
  let bj=0; const hang=(pr,t0,t1,top,maxH,ofs,list)=>{ const [str,bg,fgc]=list?list[bj++%list.length]:BAN[bi++%BAN.length], tc=textCanvas(str,{h:list?256:176,bg,fg:fgc,pad:.2}), a=pr.at(t0), b=pr.at(t1), m=pr.at((t0+t1)/2);
    const L=Math.hypot(b.x-a.x,b.z-a.z); if(L<.3) return; const hgt=Math.min(maxH,L/tc.ar), w=Math.min(L,hgt*tc.ar);
    const mat=new THREE.MeshLambertMaterial({map:tc.t,side:THREE.DoubleSide}); clothM.push(mat);
    const pl=new THREE.Mesh(cloth(w,hgt,bi*1.7),mat); pl.position.set((a.x+b.x)/2+m.nx*ofs,top-hgt/2,(a.z+b.z)/2+m.nz*ofs); pl.rotation.y=Math.atan2(m.nx,m.nz); banners.add(pl) };
  // ---- prompt 07: striscioni del pubblico (fatti di Autoscape da lineto.com: testi History/Technical del sito e file del font).
  //      Tutti con il corpo di "LINETO SINCE 1998" (maiuscole alte FAN_CAP = 0,12 m: telo 0,2 m, pad .2), teli alti in modo diverso (pad),
  //      stessa risoluzione (880 px/m), FAN_GAP = 0,3 m tra uno e l'altro; il telo segue il parapetto anche sugli angoli curvi.
  //      fan(percorso, d0, d1 in metri lungo il percorso, alto, distanza dal muro, [[testo,pad,fondo,testo]...] da sinistra a destra, verso)
  //      verso: 1 = in fila contro d1, 0 = al centro del tratto.
  const FAN_CAP=.12, FAN_GAP=.3; let fi=0;   // fi: seme delle pieghe (non tocca bi, che sceglie i testi di BAN)
  const fan=(pr,d0,d1,top,ofs,list,end)=>{ const it=list.map(([str,p,bg,fgc])=>{ const hgt=FAN_CAP/(1-2*p), tc=textCanvas(str,{h:Math.round(hgt*880),bg,fg:fgc,pad:p}); return {tc,hgt,w:hgt*tc.ar} });
    const tot=it.reduce((a,o)=>a+o.w,0)+FAN_GAP*(it.length-1); let d=end?d1-tot:(d0+d1-tot)/2;
    for(const o of it){ const g=cloth(o.w,o.hgt,(fi++ +.5)*2.3), P=g.attributes.position, dm=d+o.w/2;
      for(let i=0;i<P.count;i++){ const q=pr.at((dm+P.getX(i))/pr.L), k=ofs+P.getZ(i); P.setXYZ(i,q.x+q.nx*k,top-o.hgt/2+P.getY(i),q.z+q.nz*k) }
      g.computeVertexNormals(); g.computeBoundingSphere();
      const mat=new THREE.MeshLambertMaterial({map:o.tc.t,side:THREE.DoubleSide}); clothM.push(mat); banners.add(new THREE.Mesh(g,mat)); d+=o.w+FAN_GAP } };
  for(const [t0,t1] of SLOTS) hang(balPath,t0,t1,balY1+.01,.17,.012);
  // teloni grandi più in alto, sul fronte dell'anello superiore (sopra la folla), tutt'attorno
  { const upD=2.9, upPath=rrect(ST.inner+upD,ST.rc+upD), yTop=standY(upD+.6);
    for(const [t0,t1] of [[.26,.355],[.395,.485],[.64,.73],[.765,.86]]) hang(upPath,t0,t1,yTop,.34,.25,BIG)
    // prompt 07: al posto dei due teloni tolti (tratti allargati verso l'esterno), striscioni del pubblico
    fan(upPath,.14*upPath.L,.245*upPath.L,yTop,.25,[['ANOTHER MAN, SAME CELL',.17,'#fff','#000'],['MINJONG KIM 2024',.17,ORANGE,'#000']]);
    fan(upPath,.88*upPath.L,.985*upPath.L,yTop,.25,[['529 GLYPHS, ONE SQUAD',.2,'#000','#fff'],['AUTOLAND ULTRAS',.25,'#fff',ORANGE]]) }
  const podPath=rrect(ST.inner-.005,ST.rc-.005);
  // sul podio: mai sopra l'uscita del tunnel (lato +z: solo per |x| > 0,9)
  { const s2=ST.inner-.005-(ST.rc-.005), t2=x=>(4*s2+Math.PI*(ST.rc-.005)+(s2-x))/podPath.L;
    for(const [t0,t1] of [[.02,.1],[t2(2.1),t2(.95)],[t2(-.95),t2(-2.1)],[.26,.34],[.76,.84]]) hang(podPath,t0,t1,ST.podium-.02,.2,.012) }
  // prompt 07: striscioni del pubblico sul podio, negli spazi tra quelli già presenti (bordi in metri lungo podPath, L ≈ 25,68:
  //   LINETO SINCE 1998 0,57–2,51 · MONOSPACE ULTRAS 6,79–8,62 · KICK-OFF 13,09–14,24 · tunnel · COME ON AUTOSCAPE 16,14–17,29 · 640 UNITS 19,52–21,57),
  //   con FAN_GAP anche verso quelli presenti. ANGELUCCI'S TEAM subito a sinistra di LINETO SINCE 1998.
  { const P=ST.podium-.02, L=podPath.L, g=FAN_GAP;
    fan(podPath,21.57+g,L+.57-g,P,.012,[['AUTOBAHN 1999',.2,'#fff','#000'],["ANGELUCCI'S TEAM",.2,ORANGE,'#000']],1);
    fan(podPath,2.51+g,6.79-g,P,.012,[['FROM MONACO WITH LOVE',.22,'#fff',ORANGE]]);
    fan(podPath,8.62+g,13.09-g,P,.012,[['SET BY CALCULATOR',.22,'#000','#fff'],['9 PT FOREVER',.27,ORANGE,'#fff']]);
    fan(podPath,17.29+g,19.52-g,P,.012,[["WINDLIN '96",.25,'#000',ORANGE]]) }
  root.add(banners);
  // ---- tunnel (dentro le tribune, lato +z): pareti, soffitto con le strisce di luce, pavimento.
  //      Pareti e soffitto SPESSI (verso l'esterno), con la faccia interna esattamente a filo dei bordi del varco (x = ±tw/2, y = th)
  //      e lunghi fino a 1 mm dal podio e dalla facciata: le teste dei blocchi stanno appena dietro i muri e chiudono ogni fessura
  //      (niente folla che si intravede ai bordi del portale), senza facce complanari che sfarfallano.
  const tunnel=new THREE.Group(); const TL=ST.outer-ST.inner-.002, tz=(ST.inner+ST.outer)/2, tw=ST.tunnelW, th=ST.tunnelH, TK=.04;
  const tM=new THREE.MeshStandardMaterial({color:0x1d1c1c,roughness:.95,envMapIntensity:.1});
  for(const sx of [-1,1]){ const w=new THREE.Mesh(new THREE.BoxGeometry(TK,th+TK,TL),tM); w.position.set(sx*(tw/2+TK/2),(th+TK)/2,tz); tunnel.add(w) }
  const ceil=new THREE.Mesh(new THREE.BoxGeometry(tw+2*TK,TK,TL),tM); ceil.position.set(0,th+TK/2,tz); tunnel.add(ceil);
  const tfloor=new THREE.Mesh(new THREE.PlaneGeometry(tw,TL),new THREE.MeshStandardMaterial({color:0x1b1a19,roughness:1,envMapIntensity:.1})); tfloor.rotation.x=-Math.PI/2; tfloor.position.set(0,.001,tz); tfloor.receiveShadow=true; tunnel.add(tfloor);
  for(let z=ST.inner+.25;z<ST.outer;z+=.42){ const l=new THREE.Mesh(new THREE.PlaneGeometry(tw*.5,.035),new THREE.MeshBasicMaterial({color:0xfff6e6,toneMapped:false})); l.rotation.x=Math.PI/2; l.position.set(0,th-.004,z); tunnel.add(l) }
  // scritta sopra l'uscita del tunnel verso il campo
  { const tc=textCanvas('WELCOME TO THE PITCH',{h:160,bg:'#000',fg:'#fff',pad:.24}); const pl=new THREE.Mesh(new THREE.PlaneGeometry(tw*.9,tw*.9/tc.ar),new THREE.MeshBasicMaterial({map:tc.t,toneMapped:false})); pl.position.set(0,th-.03-tw*.45/tc.ar,ST.inner+.3); tunnel.add(pl) }
  root.add(tunnel); out.tunnel=tunnel;
  out.glow=null;   // niente bagliore all'uscita del tunnel
  // ---- esterno: facciata vera — lamelle verticali, due fasce di luce, coronamento arancio, bordo del tetto con la striscia LED
  { const n=Math.floor(pathOut.L/.3), fin=new THREE.BoxGeometry(.035,topY+.32,.1); fin.translate(0,(topY+.32)/2,0);
    const fins=new THREE.InstancedMesh(fin,new THREE.MeshStandardMaterial({color:0x4a4644,roughness:.75,metalness:.25}),n); let k=0;
    const putFin=p=>{ pos.set(p.x-p.nx*.09,0,p.z-p.nz*.09); q.setFromAxisAngle(up,Math.atan2(p.nx,p.nz)); m4.compose(pos,q,sc.set(1,1,1)); fins.setMatrixAt(k++,m4) };
    for(let i=0;i<n;i++){ const p=pathOut.at(i/n); if(p.side===2) continue; putFin(p) }
    // lato con la scritta: lamelle a coppie speculari, la parte centrale resta un pannello pulito
    { const s2=pathOut.at((4*(ST.outer-ST.rc-(ST.outer-ST.inner))+Math.PI*(ST.rc+ST.outer-ST.inner))/pathOut.L+.001), z2=ST.outer, xs=ST.outer-(ST.rc+ST.outer-ST.inner);
      for(let x=1.9;x<xs;x+=.3) for(const sx of [-1,1]) putFin({x:sx*x,z:z2,nx:0,nz:-1}) }
    fins.count=k; fins.instanceMatrix.needsUpdate=true; fins.frustumCulled=false; root.add(fins);
    const bandM=new THREE.MeshBasicMaterial({color:0xfff1dc,side:THREE.DoubleSide,toneMapped:false}); glowExtra.push(bandM);
    for(const y of [.95,1.75]) root.add(new THREE.Mesh(wallStrip(path,ST.outer-ST.inner+.035,y,y+.025,220,null,1.75),bandM));
    const crown=new THREE.MeshBasicMaterial({color:new THREE.Color(ORANGE).convertSRGBToLinear(),side:THREE.DoubleSide,toneMapped:false}); glowExtra.push(crown);
    root.add(new THREE.Mesh(wallStrip(path,ST.outer-ST.inner+.04,topY+.1,topY+.22,220),crown));
    const fasc=new THREE.Mesh(wallStrip(path,ST.outer-ST.inner+.15,roofY+.2,roofY+.5,220),new THREE.MeshStandardMaterial({color:0x2c2a29,roughness:.6,metalness:.4,side:THREE.DoubleSide})); root.add(fasc);
    root.add(new THREE.Mesh(wallStrip(path,ST.outer-ST.inner+.152,roofY+.2,roofY+.23,220),bandM)) }
  // luce morbida sulla facciata (penombra piena: niente bordi sul pavimento)
  const facLight=new THREE.SpotLight(0xffffff,6,7,.65,1,1.2); facLight.position.set(0,.2,ST.outer+1.8); facLight.target.position.set(0,1.4,ST.outer); LG.add(facLight); LG.add(facLight.target);
  out.signY=ST.tunnelH+.42; out.signZ=ST.outer+.05;
  // ---- aggiornamento
  let ex=.25;
  out.update=(t,dt,excite)=>{ ex+= (excite-ex)*Math.min(1,dt*2.5);
    const sh=cm.userData.sh; if(sh){ sh.uniforms.uT.value=t; sh.uniforms.uEx.value=ex } const fs=fm.userData.sh; if(fs){ fs.uniforms.uT.value=t; fs.uniforms.uEx.value=ex }
    for(const m of out.led) m.offset.x=(m.offset.x+dt*.05)%1;
    coneN.uniforms.uI.value=(.07+.012*Math.sin(t*.7))*out.lightK };
  const glowMats=[]; root.traverse(o=>{ if(o.isMesh&&o.material&&o.material.isMeshBasicMaterial&&o.material!==netM&&!o.material.transparent) glowMats.push(o.material) });
  for(const m of out.ledMats||[]) glowMats.push(m); for(const m of glowExtra) if(!glowMats.includes(m)) glowMats.push(m);
  const glowCols=new Map(); for(const m of glowMats) glowCols.set(m,m.color.clone());
  out.lightK=1; out.setLights=k=>{ out.lightK=k; for(const s of spots) s.intensity=SPOT*k; hemi.intensity=HEMI*k; for(const m of glowMats){ m.color.copy(glowCols.get(m)).multiplyScalar(Math.max(.02,k)) } facLight.intensity=6*k;
    for(const m of clothM) m.color.setScalar(Math.max(.05,k)) };
  return out;
}
