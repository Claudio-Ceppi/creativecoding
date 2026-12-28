/* =====================================================================
   font.js — contorni veri di LL Autoscape Straight Var (master 50 / 100 / 140,
   interpolazione lineare a tratti = identica al font), nodi e maniglie come in un editor.
   ===================================================================== */
export const W0=50, W1=140, TR0=-160, TR1=40;
export const ORANGE='#F54128', GRID='#C4C4C4';
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), lerp=(a,b,t)=>a+(b-a)*t;
export const f2=n=>Math.round(n*100)/100;
export const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export const GD=window.AS_GLYPHS||{meta:{upm:1000,cap:700,x:500,count:0},g:{}}; if(!GD.n) GD.n={};
// un carattere (una lettera) → glifo per codice Unicode; un nome di glifo (più lettere, es. "C.ss01") → glifi senza Unicode (GD.n)
export const isChar=k=>k.length===1||(k.length===2&&k.codePointAt(0)>0xFFFF);
export const G={
  cache:new Map(),
  ref(k){ return isChar(k)?GD.g[k.codePointAt(0)]:GD.n[k] },
  has(ch){ return !!this.ref(ch) },
  get(ch,w){
    const g=this.ref(ch); if(!g) return null; const cp=isChar(ch)?ch.codePointAt(0):null;
    const wk=Math.round(clamp(w,W0,W1)*4)/4, key=ch+'|'+wk; let o=this.cache.get(key); if(o) return o;
    const p=g.p, d1=g.d1, d2=g.d2, n=p.length, P=new Float32Array(n); let adv;
    if(wk<=100){ const t=(wk-50)/50; for(let i=0;i<n;i++) P[i]=p[i]+t*d1[i]; adv=lerp(g.a[0],g.a[1],t) }
    else { const t=(wk-100)/40; for(let i=0;i<n;i++) P[i]=p[i]+d1[i]+t*(d2[i]-d1[i]); adv=lerp(g.a[1],g.a[2],t) }
    const C=[]; let s=0, minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
    for(const e of g.e){ const c=[]; for(let i=s;i<=e;i++){ const x=P[2*i], y=P[2*i+1]; c.push({x,y,on:g.f[i]==='1'});
      if(x<minX)minX=x; if(x>maxX)maxX=x; if(y<minY)minY=y; if(y>maxY)maxY=y } C.push(c); s=e+1 }
    o={C,adv,minX,maxX,minY,maxY,empty:!(maxX>minX),name:g.n,cp,w:wk};
    if(this.cache.size>4000) this.cache.clear(); this.cache.set(key,o); return o;
  },
  // segmenti di un contorno TrueType (rette e quadratiche, punti impliciti aggiunti)
  segs(c){
    const n=c.length; if(n<2) return [];
    let k=c.findIndex(p=>p.on), L;
    if(k<0){ const m={x:(c[0].x+c[1].x)/2,y:(c[0].y+c[1].y)/2,on:true,imp:true}; L=[m,...c.slice(1),c[0],m] }
    else { L=[...c.slice(k),...c.slice(0,k)]; L.push(L[0]) }
    const out=[]; let cur=L[0], i=1;
    while(i<L.length){ const p=L[i];
      if(p.on){ if(Math.abs(p.x-cur.x)+Math.abs(p.y-cur.y)>.01) out.push({p0:cur,p1:p}); cur=p; i++; continue }
      const nx=L[i+1];
      if(nx.on){ out.push({p0:cur,q:p,p1:nx}); cur=nx; i+=2 }
      else { const m={x:(p.x+nx.x)/2,y:(p.y+nx.y)/2,on:true,imp:true}; out.push({p0:cur,q:p,p1:m}); cur=m; i++ }
    }
    return out;
  },
  // path SVG: x = ox + x·s, y = base − y·s
  d(gl,ox,base,s){
    let d=''; const X=x=>f2(ox+x*s), Y=y=>f2(base-y*s);
    for(const c of gl.C){ const ss=this.segs(c); if(!ss.length) continue;
      d+=`M${X(ss[0].p0.x)} ${Y(ss[0].p0.y)}`;
      for(const sg of ss) d+=sg.q?`Q${X(sg.q.x)} ${Y(sg.q.y)} ${X(sg.p1.x)} ${Y(sg.p1.y)}`:`L${X(sg.p1.x)} ${Y(sg.p1.y)}`;
      d+='Z' }
    return d;
  },
  /* nodi e maniglie come in un editor: nodi = punti sulla curva (cerchio se la tangente è continua, quadrato se angolo);
     maniglie = quadratiche viste come cubiche (P0 + ⅔(Q − P0)). Il font variabile ha contorni sovrapposti:
     un nodo si mostra solo se sta sul bordo visibile (attorno a lui c'è sia pieno sia vuoto), come nel poster. */
  _ctx:null,
  /* Come nel poster: si tengono solo i nodi "veri" (i punti sulla curva del disegno, non quelli impliciti
     del TrueType); ogni tratto curvo tra due nodi diventa una Bézier cubica con le maniglie calcolate ai minimi
     quadrati (tangenti fissate nei nodi), un tratto che gira più di ~100° viene diviso a metà.
     Nodo = cerchio se la tangente è continua, quadrato se è un angolo. */
  fit(P0,P3,t0,t1,pts){
    const D=[0]; for(let i=1;i<pts.length;i++) D.push(D[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
    const tot=D[D.length-1]||1; let c11=0,c12=0,c22=0,r1=0,r2=0;
    pts.forEach((p,i)=>{ const u=D[i]/tot, v=1-u, b0=v*v*v, b1=3*u*v*v, b2=3*u*u*v, b3=u*u*u;
      const rx=p[0]-(b0+b1)*P0.x-(b2+b3)*P3.x, ry=p[1]-(b0+b1)*P0.y-(b2+b3)*P3.y;
      const a1x=b1*t0[0], a1y=b1*t0[1], a2x=-b2*t1[0], a2y=-b2*t1[1];
      c11+=a1x*a1x+a1y*a1y; c12+=a1x*a2x+a1y*a2y; c22+=a2x*a2x+a2y*a2y; r1+=a1x*rx+a1y*ry; r2+=a2x*rx+a2y*ry });
    const det=c11*c22-c12*c12, ch=Math.hypot(P3.x-P0.x,P3.y-P0.y);
    let a=(r1*c22-r2*c12)/det, b=(c11*r2-c12*r1)/det;
    if(!isFinite(a)||!isFinite(b)||a<ch*.02||b<ch*.02||a>ch*1.5||b>ch*1.5){ a=b=ch/3 }
    return [a,b];
  },
  marks(gl){
    if(gl._marks) return gl._marks;
    if(!this._ctx) this._ctx=document.createElement('canvas').getContext('2d');
    const ctx=this._ctx, full=new Path2D(this.d(gl,0,0,1)), nodes=[], handles=[], E=4.5;
    const visible=(x,y)=>{ let n=0; for(let k=0;k<8;k++){ const a=k*Math.PI/4; if(ctx.isPointInPath(full,x+E*Math.cos(a),-(y+E*Math.sin(a)),'nonzero')) n++ } return n>0&&n<8 };
    const unit=(x,y)=>{ const L=Math.hypot(x,y); return L>1e-6?[x/L,y/L]:[1,0] };
    const qp=(sg,t)=>{ if(!sg.q) return [lerp(sg.p0.x,sg.p1.x,t),lerp(sg.p0.y,sg.p1.y,t)]; const u=1-t;
      return [u*u*sg.p0.x+2*u*t*sg.q.x+t*t*sg.p1.x, u*u*sg.p0.y+2*u*t*sg.q.y+t*t*sg.p1.y] };
    for(const c of gl.C){ const ss=this.segs(c), m=ss.length; if(!m) continue;
      let j0=ss.findIndex(sg=>!sg.p0.imp); const anyReal=j0>=0; if(!anyReal) j0=0;
      // tratti tra due nodi veri
      let runs=[], cur=[];
      for(let k=0;k<m;k++){ const sg=ss[(j0+k)%m]; if(k>0&&(!anyReal||!sg.p0.imp)){ runs.push(cur); cur=[] } cur.push(sg) } runs.push(cur);
      const tang=r=>{ const a=r[0], z=r[r.length-1]; return [unit((a.q||a.p1).x-a.p0.x,(a.q||a.p1).y-a.p0.y), unit(z.p1.x-(z.q||z.p0).x,z.p1.y-(z.q||z.p0).y)] };
      // divide i tratti che girano troppo
      for(let guard=0;guard<4;guard++){ let ch=false; const nr=[];
        for(const r of runs){ const [t0,t1]=tang(r); if(r.length>=2&&t0[0]*t1[0]+t0[1]*t1[1]<-0.17){ const h=r.length>>1; nr.push(r.slice(0,h),r.slice(h)); ch=true } else nr.push(r) }
        runs=nr; if(!ch) break }
      const R=runs.length, T=runs.map(tang);
      runs.forEach((r,i)=>{ const P0=r[0].p0, P3=r[r.length-1].p1, [t0,t1]=T[i], tin=T[(i-1+R)%R][1];
        const smooth=tin[0]*t0[0]+tin[1]*t0[1]>0.998, v0=visible(P0.x,P0.y), v3=visible(P3.x,P3.y);
        if(v0&&!nodes.some(n=>Math.abs(n.x-P0.x)<2&&Math.abs(n.y-P0.y)<2)) nodes.push({x:P0.x,y:P0.y,smooth});
        if(!r.some(sg=>sg.q)) return;
        let a,b;
        if(r.length===1){ const q=r[0].q; a=2/3*Math.hypot(q.x-P0.x,q.y-P0.y); b=2/3*Math.hypot(q.x-P3.x,q.y-P3.y) }
        else { const pts=[]; r.forEach((sg,k)=>{ for(let q=(k?1:0);q<=8;q++) pts.push(qp(sg,q/8)) }); [a,b]=this.fit(P0,P3,t0,t1,pts) }
        if(v0) handles.push({x1:P0.x,y1:P0.y,x2:P0.x+t0[0]*a,y2:P0.y+t0[1]*a});
        if(v3) handles.push({x1:P3.x,y1:P3.y,x2:P3.x-t1[0]*b,y2:P3.y-t1[1]*b});
      });
    }
    return gl._marks={nodes,handles};
  },
  // estensione verticale e coppia più larga di un insieme di caratteri (al peso massimo)
  ext(chars,pairs){
    let top=0,bottom=0,pair=0;
    for(const ch of chars){ const g=this.get(ch,W1); if(!g||g.empty) continue; top=Math.max(top,g.maxY); bottom=Math.min(bottom,g.minY) }
    for(const p of pairs||[]){ const gs=[...p].map(c=>this.get(c,W1)).filter(Boolean); if(gs.length<2) continue;
      pair=Math.max(pair,gs[0].adv+gs[1].maxX-gs[0].minX) }
    return {top,bottom,pair:pair||1280};
  },
  ink(text,w,size){ let x=0,l=1e9,r=-1e9; const sc=size/1000;
    for(const ch of text){ const g=this.get(ch,w); if(!g){ x+=640; continue } if(!g.empty){ l=Math.min(l,x+g.minX); r=Math.max(r,x+g.maxX) } x+=g.adv }
    return {left:l*sc,right:r*sc,adv:x*sc} },
};

/* testo su una riga come path SVG (tracking in unità /1000 em): restituisce {d, adv, inkL, inkR} in unità del font */
export function textPath(text,w,{x=0,base=0,size=1000,tr=0}={}){
  const s=size/1000; let ox=x, d='', inkL=1e9, inkR=-1e9; const chars=[...text];
  chars.forEach((ch,i)=>{ const g=G.get(ch,w)||G.get(' ',w); if(g){ if(!g.empty){ d+=G.d(g,ox,base,s); inkL=Math.min(inkL,ox+g.minX*s); inkR=Math.max(inkR,ox+g.maxX*s) } ox+=(g.adv+(i<chars.length-1?tr:0))*s } });
  return {d,adv:ox-x,inkL,inkR};
}
/* nodi e maniglie come SVG (cerchi = tangente continua, quadrati = angoli) */
export function marksSVG(g,ox,base,s,{r=4,q=3.6,lw=1.2,col=ORANGE,handles=true}={}){
  const mk=G.marks(g); let o='';
  if(handles) for(const h of mk.handles){ const x1=ox+h.x1*s,y1=base-h.y1*s,x2=ox+h.x2*s,y2=base-h.y2*s;
    o+=`<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke="${col}" stroke-width="${lw}"/><circle cx="${f2(x2)}" cy="${f2(y2)}" r="${f2(r*.6)}" fill="${col}"/>` }
  for(const n of mk.nodes){ const x=ox+n.x*s,y=base-n.y*s;
    o+=n.smooth?`<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r)}" fill="${col}"/>`:`<rect x="${f2(x-q)}" y="${f2(y-q)}" width="${f2(2*q)}" height="${f2(2*q)}" fill="${col}"/>` }
  return o;
}
export const METRICS={cap:700,x:500,base:0,desc:-200,adv:640};
