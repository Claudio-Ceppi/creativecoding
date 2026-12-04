/* =====================================================================
   companion.js — il robot che accompagna chi legge: camera ortografica in pixel CSS sopra tutta la pagina.
   Ogni "posto" (intro, passaggi di colore, asse del peso, crediti) ha il suo robot; si disegna solo quello visibile.
   Posizione = punto a terra sullo schermo (centro dell'asse delle ruote).
   ===================================================================== */
import { THREE, S3, Robot, blobTexture, lights } from './stage3d.js';

const BODY_L=.117;                    // lunghezza del robot (m): da dietro alla punta della forcella
export const TILT=.38;                // vista di tre quarti: si vede il piano superiore
/* passaggi di colore — misure dal modello (m; avanti = +X, su = +Y, destra = +Z):
   punte della forcella (MDF fork plate: fino a x 80 mm, z ±29,5 mm, alta ~12 mm) e angoli anteriori del corpo
   (PCB, LED, sensore a ultrasuoni, micro:bit, piastre, ruote, portabatterie), al centro e ai due lati;
   rimisurati su robot-a.glb (punte della forcella e ruote uguali al modello di prima) */
const FORK_TIP=[.080,.012,.026];
const BODY_FRONT=[[.063,0,.026,.031],[.0631,.0151,.0263,.0216],[.0616,.0237,.0475,.024],[.0362,.020,.0625,.026],[.0193,.0485,.0521,.0285],
  [.0208,.0317,.0379,.0373],[.0162,0,.0322,.0396],[.0144,.0215,.0498,.027]].flatMap(([x,y0,y1,z])=>[y0,y1].flatMap(y=>[[x,y,-z],[x,y,0],[x,y,z]]));
const _m=new THREE.Matrix4(), _r=new THREE.Matrix4(), _v=new THREE.Vector3(), _n=new THREE.Vector3();
export const YAW_R=-.32, YAW_L=-Math.PI+.32;
export const Comp={
  scene:null, cam:null, bots:new Map(), ready:false,
  init(){
    this.scene=new THREE.Scene(); lights(this.scene,{dir:[-.4,1,.9]});
    this.cam=new THREE.OrthographicCamera(0,1,0,-1,-4000,4000); this.cam.position.z=2000;
    // camera prospettica vera (passaggi di colore): al centro dello schermo, a distanza D px; il piano z = 0 coincide
    // con i pixel CSS (un punto a profondità 0 cade esattamente dove si trova sulla pagina), z > 0 = più vicino a chi guarda
    this.pcam=new THREE.PerspectiveCamera(50,1,1,1e5); this.D=1000;
    if(S3.renderer) S3.renderer.localClippingEnabled=true;          // ombra dei robot dei passaggi tagliata sul bordo del colore vecchio
    this.ready=true;
  },
  // distanza della camera prospettica (px) e proiezione di un punto del mondo sullo schermo (px CSS)
  setLens(D){ this.D=D },
  project(X,Y,Z){ const k=this.D/(this.D-Z); return {x:S3.W/2+(X-S3.W/2)*k, y:S3.H/2+(-Y-S3.H/2)*k, k} },
  // lunghezza del robot sullo schermo (px)
  len(){ const W=innerWidth; return W<960?Math.round(W/390*92):Math.round(Math.min(W,1920)/1440*150) },
  scale(){ return this.len()/BODY_L },
  get(id,team='A'){
    let b=this.bots.get(id); if(b) return b;
    const r=new Robot(team); const holder=new THREE.Group(), tilt=new THREE.Group(); tilt.rotation.x=TILT; holder.add(tilt); tilt.add(r.root);
    const blob=new THREE.Mesh(new THREE.PlaneGeometry(.2,.13),new THREE.MeshBasicMaterial({map:blobTexture(),transparent:true,depthWrite:false,opacity:.9}));
    blob.rotation.x=-Math.PI/2; blob.position.set(.02,.0004,0); r.yaw.add(blob); blob.renderOrder=-1;
    holder.visible=false; this.scene.add(holder);
    b={id,r,holder,tilt,x:0,y:0,yaw:YAW_R,visible:false,lastX:null,blob}; this.bots.set(id,b); return b;
  },
  /* x, y = punto a terra (px dalla finestra); yaw in radianti; roll = metri percorsi dalle ruote (calcolati qui dallo spostamento) */
  place(b,x,y,yaw,{rollAuto=true,vis=true,scale}={}){
    const s=scale||this.scale(); b.persp=false; b.holder.visible=vis; b.visible=vis; if(!vis){ b.lastX=null; return }
    b.holder.position.set(x,-y,0); b.r.root.scale.setScalar(s); b.r.yaw.rotation.y=yaw;
    // ruote: lo spostamento sullo schermo è orizzontale, il robot guarda un po' di lato → strada fatta = dx / cos(yaw)
    if(rollAuto&&b.lastX!=null){ const c=Math.cos(yaw), fw=Math.abs(c)>.2?(x-b.lastX)/s/c:0; if(fw) b.r.roll(fw,fw) }
    b.lastX=x; b.x=x; b.y=y; b.yaw=yaw;
  },
  /* robot ripreso dalla camera prospettica: X, Y, Z nel mondo (px), yaw = direzione di marcia sul pavimento.
     Il pavimento è inclinato di TILT verso chi guarda (gruppo tilt): come una camera che guarda il pavimento dall'alto. */
  placeWorld(b,X,Y,Z,yaw,{vis=true}={}){
    b.persp=true; b.holder.visible=vis; b.visible=vis; b.lastX=null; if(!vis) return;
    b.holder.position.set(X,Y,Z); b.r.root.scale.setScalar(this.scale()); b.r.yaw.rotation.y=yaw; b.yaw=yaw;
  },
  /* passaggi di colore: il colore vecchio (strato HTML sotto la tela 3D) è come un foglio parallelo allo schermo, alla
     profondità del punto tra le due punte della forcella, preso tra le punte. Nella tela un piano invisibile (scrive solo
     la profondità) copre il lato del colore vecchio a quella profondità: ciò che sta dietro (punta lontana) non si
     disegna e lì si vede il colore vecchio; ciò che sta davanti (punta vicina) si disegna sopra.
     Il bordo sta tra il davanti del corpo (i punti del corpo dietro al foglio) e la punta lontana: il corpo resta tutto
     sul colore nuovo. Restituisce la x del bordo sullo schermo (px CSS). Va chiamata dopo placeWorld. */
  grip(b,X,Y,Z,yaw,dir){
    const s=this.scale(), W=S3.W, H=S3.H, D=this.D;
    _m.makeTranslation(X,Y,Z).multiply(_r.makeRotationX(TILT)).multiply(_r.makeScale(s,s,s)).multiply(_r.makeRotationY(yaw));
    const P=(x,y,z)=>{ _v.set(x,y,z).applyMatrix4(_m); const q=this.project(_v.x,_v.y,_v.z); q.z=_v.z; return q };
    const t1=P(FORK_TIP[0],FORK_TIP[1],FORK_TIP[2]), t2=P(FORK_TIP[0],FORK_TIP[1],-FORK_TIP[2]);
    const zs=(t1.z+t2.z)/2, far=t1.z<t2.z?t1:t2;
    let lim=dir>0?-Infinity:Infinity;
    for(const p of BODY_FRONT){ const q=P(p[0],p[1],p[2]); if(q.z<zs) lim=dir>0?Math.max(lim,q.x):Math.min(lim,q.x) }
    if(!isFinite(lim)) lim=far.x;
    const room=dir>0?far.x-lim:lim-far.x, edge=room>0?(lim+far.x)/2:lim;
    // piano invisibile: dal bordo verso il lato del colore vecchio, alla profondità zs (figlio del gruppo del robot,
    // così la passata ortografica non lo vede)
    if(!b.occ){ b.occ=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({colorWrite:false})); b.occ.renderOrder=-10; b.holder.add(b.occ);
      b.clip=new THREE.Plane(); b.blob.material.clippingPlanes=[b.clip]; b.blob.material.needsUpdate=true }
    const k=D/(D-zs), xe=W/2+(edge-W/2)/k, big=4*Math.max(W,H)/k;
    b.occ.scale.set(big,big,1); b.occ.position.set(xe+dir*big/2-X,-H/2-Y,zs-Z);
    // ombra a macchia: tagliata dal piano che passa per la camera e per il bordo (come faceva lo strato sopra)
    _n.set(-dir*D,0,-dir*(edge-W/2)).normalize(); b.clip.setFromNormalAndCoplanarPoint(_n,_v.set(edge,0,0));
    return edge;
  },
  hideAll(){ for(const b of this.bots.values()){ b.holder.visible=false; b.visible=false } },
  render(){
    if(!this.ready||!S3.ok) return; const ortho=[], persp=[];
    for(const b of this.bots.values()) if(b.visible){ const p=b.holder.position, m=this.len()*1.5;
      if(b.persp){ const q=this.project(p.x,p.y,p.z), mk=m*q.k; if(q.x<-mk||q.x>S3.W+mk||q.y<-mk||q.y>S3.H+mk) b.holder.visible=false; else persp.push(b) }
      else if(p.x<-m||p.x>S3.W+m||-p.y<-m||-p.y>S3.H+m) b.holder.visible=false; else ortho.push(b) }
    if(!ortho.length&&!persp.length) return;
    S3.prep(); const r=S3.renderer; r.setScissorTest(false); r.setViewport(0,0,S3.W,S3.H);
    // due passate: robot "piatti" (camera ortografica) e robot dei passaggi (camera prospettica); ognuna vede solo i suoi
    const pass=(list,other,cam)=>{ if(!list.length) return; for(const b of other) b.holder.visible=false; r.clear(false,true,false); r.render(this.scene,cam); for(const b of other) b.holder.visible=true };
    const c=this.cam; c.left=0; c.right=S3.W; c.top=0; c.bottom=-S3.H; c.updateProjectionMatrix(); pass(ortho,persp,c);
    const pc=this.pcam, D=this.D; pc.fov=2*Math.atan(S3.H/2/D)*180/Math.PI; pc.aspect=S3.W/S3.H; pc.near=D*.05; pc.far=D*6;
    pc.position.set(S3.W/2,-S3.H/2,D); pc.rotation.set(0,0,0); pc.updateProjectionMatrix(); pass(persp,ortho,pc);
  },
};
