/* =====================================================================
   cursor.js — il cursore a freccia del poster, disegnato DENTRO la pagina.
   Il cursore CSS (url(svg)) lo disegna il sistema operativo: su macOS aggiunge un'ombra e converte i colori a modo suo,
   quindi il bordo non è mai esattamente il colore dello sfondo. Qui la stessa freccia (stesso tracciato, bordo 5,
   stessa grandezza 30 × 36 e stessa punta 2,2 del cursore CSS) è un SVG fisso sopra a tutto: il bordo prende il colore
   dello sfondo che c'è sotto il puntatore (arancio su arancio, nero su nero, bianco su bianco); il riempimento è nero,
   oppure bianco sugli sfondi scuri (nero su nero non si vedrebbe).
   Solo con il mouse: con il dito resta tutto come prima. Finché il mouse non si muove vale il cursore CSS di site.css.
   ===================================================================== */
import { Wipes } from './sections.js';

const PATH='M0 0 L66 40 L36 47 L19 80 Z', HOT=2;          // HOT = punta del cursore, come "2 2" in site.css
const rgba=s=>{ const m=String(s).match(/[\d.]+/g)||[]; return [+m[0]||0,+m[1]||0,+m[2]||0,m.length>3?+m[3]:1] };
const lum=([r,g,b])=>{ const f=v=>{ v/=255; return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4) }; return .2126*f(r)+.7152*f(g)+.0722*f(b) };

export const Cursor={
  x:0, y:0, on:false, bg:'',
  init(){
    const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
    s.id='cur'; s.setAttribute('width','30'); s.setAttribute('height','36'); s.setAttribute('viewBox','-6 -6 84 98'); s.setAttribute('aria-hidden','true');
    s.innerHTML=`<path d="${PATH}" fill="#000" stroke="#F54128" stroke-width="5" stroke-linejoin="miter"/>`;
    document.body.appendChild(s); this.el=s; this.p=s.firstChild;
    addEventListener('pointermove',e=>{ if(e.pointerType!=='mouse'){ this.show(false); return }
      this.x=e.clientX; this.y=e.clientY; this.el.style.transform=`translate3d(${this.x-HOT}px,${this.y-HOT}px,0)`;
      if(!this.on){ this.show(true); this.update() } },{passive:true});
    addEventListener('pointerdown',e=>{ if(e.pointerType!=='mouse') this.show(false) },{passive:true});
    document.documentElement.addEventListener('mouseleave',()=>this.show(false));
  },
  show(on){ if(on===this.on) return; this.on=on; document.documentElement.classList.toggle('dcur',on) },
  // colore dello sfondo nel punto (x, y)
  sample(x,y){
    // passaggi di colore: il colore vecchio è uno strato fisso sopra la tela (#wipeTop, non riceve il mouse) tagliato dal bordo che tira il robot
    for(const w of Wipes.list){ if(w.paint.hidden||!w.sr||w.edge==null) continue; const t=w.sr.top; if(y<t||y>=t+innerHeight) continue;
      const old=w.dir>0?x>=w.edge:x<w.edge;
      return old?(w._cOld||(w._cOld=getComputedStyle(w.el).backgroundColor)):(w._cNew||(w._cNew=getComputedStyle(w.st).backgroundColor)) }
    // altrove: il primo sfondo non trasparente risalendo dall'elemento sotto il puntatore (anche riquadri e pulsanti con un fondo loro)
    const layers=[]; let el=document.elementFromPoint(x,y);
    for(;el;el=el.parentElement){ const c=rgba(getComputedStyle(el).backgroundColor); if(c[3]>0){ layers.push(c); if(c[3]>=1) break } }
    if(!layers.length||layers[layers.length-1][3]<1) layers.push(rgba(getComputedStyle(document.documentElement).backgroundColor||'rgb(255,255,255)'));
    let [r,g,b]=layers[layers.length-1];
    for(let i=layers.length-2;i>=0;i--){ const [R,G,B,a]=layers[i]; r=R*a+r*(1-a); g=G*a+g*(1-a); b=B*a+b*(1-a) }
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  },
  // nel ciclo di animazione, nella parte delle letture (la pagina scorre anche con il mouse fermo)
  update(){ if(!this.on) return; const bg=this.sample(this.x,this.y); if(bg===this.bg) return; this.bg=bg;
    const L=lum(rgba(bg)), fill=(L+.05)/.05>=1.05/(L+.05)?'#000':'#fff';
    this.p.setAttribute('stroke',bg); this.p.setAttribute('fill',fill) },
};
