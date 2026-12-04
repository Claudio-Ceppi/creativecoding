/* =====================================================================
   remote.js — i telefoni come telecomandi dei robot virtuali.
   Una pagina web non può fare da periferica Bluetooth, quindi il telecomando (controller.html) in "modalità virtuale"
   manda gli STESSI messaggi ("sinistra,destra#", "CIAO#", "COL:r,g,b#") a questa pagina, che risponde "ID:A#" come il micro:bit.
   Prompt 29 d: i messaggi passano da un broker MQTT pubblico via internet (js/relay.js), non più da PeerJS/WebRTC
   (funzionava solo con telefono e computer nella stessa rete). Ogni messaggio porta davanti l'id del telefono ("id|testo"):
   comanda l'ultimo telefono che ha mandato CIAO per quello slot.
   ===================================================================== */
import { BROKERS, TOPIC, firstBroker, mqtt } from './relay.js';

/* Indirizzo online di controller.html (es. GitHub Pages). Vuoto = il telefono lo apre dal computer
   (serve la stessa rete). Con l'indirizzo online il telefono può stare su qualunque rete con internet. */
export const CONTROLLER_URL='https://claudio-ceppi.github.io/creativecoding/Landingpage/controller.html';
const LOST=6;          // s senza messaggi dal telefono (che ne manda uno ogni 2 s) → "Disconnected"

const load=src=>new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=rej; document.head.appendChild(s) });
const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(5)),b=>'abcdefghjkmnpqrstuvwxyz23456789'[b%31]).join('');

export const Remote={
  opened:false, code:null, b:0, mq:null, conns:{A:null,B:null}, last:{A:0,B:0}, buf:{A:'',B:''},
  onCmd:null, onLight:null, onDisplay:null, onStatus:null,
  // prompt 38 (online): quiet = ospite di una partita online (riceve i telefoni ma non risponde: risponde chi ha creato la stanza);
  // onMsg(sotto-argomento, testo) = messaggi della partita online (online.js); onAttach(c) = collegato/ricollegato al broker
  // owner = telefono di ogni slot secondo il padrone: l'ospite lo riconosce anche se è entrato dopo il suo CIAO
  quiet:false, owner:{A:null,B:null}, onMsg:null, onAttach:null, _p:null, lostT:0,
  connected(t){ return !!this.conns[t] },
  url(slot){ return new URL(`?room=${this.code}&slot=${slot}&b=${this.b}`,CONTROLLER_URL||new URL('controller.html',location.href)).href },
  topic(slot,dir){ return `${TOPIC}/${this.code}/${slot}/${dir}` },
  status(slot,txt,ok){ const el=document.getElementById('qr'+slot+'st'); if(el){ el.textContent=txt; el.parentNode.classList.toggle('ok',!!ok) } },
  draw(slot){ const cv=document.getElementById('qr'+slot); if(!cv||!window.qrcode) return;
    const q=qrcode(0,'M'); q.addData(this.url(slot)); q.make(); const n=q.getModuleCount(), px=10, m=3; cv.width=cv.height=(n+m*2)*px;
    const x=cv.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,cv.width,cv.height); x.fillStyle='#000';
    for(let r=0;r<n;r++) for(let c=0;c<n;c++) if(q.isDark(r,c)) x.fillRect((c+m)*px,(r+m)*px,px,px);
    cv.title=this.url(slot); cv.onclick=()=>open(this.url(slot),'_blank') },
  send(slot,txt){ if(this.mq&&this.conns[slot]&&!this.quiet) this.mq.pub(this.topic(slot,'down'),this.conns[slot]+'|'+txt) },
  drop(slot){ if(!this.conns[slot]) return; this.conns[slot]=null; this.buf[slot]='';
    this.status(slot,'Disconnected — scan again'); this.onDisplay&&this.onDisplay(slot,'BYE',''); this.onStatus&&this.onStatus() },
  // messaggio dal telefono: "id|testo"
  recv(slot,s){ const k=s.indexOf('|'); if(k<0) return; const id=s.slice(0,k), d=s.slice(k+1);
    if(id!==this.conns[slot]){ if(!/(^|#)CIAO#/.test(d)&&!(this.quiet&&this.owner[slot]===id)) return;          // un telefono nuovo prende lo slot solo col suo CIAO (ospite online: anche se è quello del padrone)
      this.conns[slot]=id; this.buf[slot]=''; this.status(slot,'Connected',true); this.onStatus&&this.onStatus() }
    this.last[slot]=performance.now(); this.buf[slot]+=d; let i;
    while((i=this.buf[slot].indexOf('#'))>=0){ const m=this.buf[slot].slice(0,i).trim(); this.buf[slot]=this.buf[slot].slice(i+1);
      if(m==='CIAO'){ this.send(slot,`ID:${slot}#`); continue }
      if(m==='BYE'){ this.drop(slot); return }
      const lr=/^(-?\d+),(-?\d+)$/.exec(m); if(lr){ this.onCmd&&this.onCmd(slot,+lr[1],+lr[2]); continue }
      // fari (prompt 21a): "COL:r,g,b", "LUC:n" (effetto 0‥11), "LUM:n" (luminosità 10‥100), come il firmware → lights.js
      const li=/^(COL|LUC|LUM):(.*)$/.exec(m); if(li){ this.onLight&&this.onLight(slot,li[1],li[2]); continue }
      // display 5×5 (prompt 21b): "PIX:n" (disegno, 25 bit), "ANI:n" (animazione 1‥48), come il firmware → display.js
      const di=/^(PIX|ANI):(.*)$/.exec(m); if(di){ this.onDisplay&&this.onDisplay(slot,di[1],di[2]) } } },
  attach(c){ this.mq=c;
    c.onmsg=(t,s)=>{ const p=t.split('/'), slot=p[3]; if(slot==='A'||slot==='B') this.recv(slot,s); else this.onMsg&&this.onMsg(p.slice(3).join('/'),s) };
    for(const s of ['A','B']) c.sub(this.topic(s,'up'));
    this.onAttach&&this.onAttach(c);
    // se il broker cade: riprova sullo stesso (l'indice è nei QR già stampati)
    c.onclose=()=>{ this.mq=null; for(const s of ['A','B']){ this.drop(s); this.status(s,'Reconnecting…') }
      const again=()=>mqtt(BROKERS[this.b],{id:'site-'+this.code+'-'+code()}).then(n=>{ this.attach(n); for(const s of ['A','B']) this.status(s,'Scan with the phone') },()=>setTimeout(again,2000));
      setTimeout(again,1000) } },
  // room = {code,b}: entra nella stanza di un altro computer (partita online, prompt 38); senza = stanza nuova. Restituisce una Promise (true = collegato)
  open(room){
    if(this._p&&(!room||room.code===this.code)) return this._p;
    if(this._p) this.close();
    return this._p=this._open(room) },
  close(){ if(this.mq){ this.mq.onclose=null; this.mq.close(); this.mq=null } for(const s of ['A','B']) this.drop(s); clearInterval(this.lostT); this._p=null; this.opened=false },
  async _open(room){
    this.opened=true; this.code=room?room.code:code();
    try{ if(!window.qrcode) await load('libs/qrcode.js') }catch(e){}
    const note=document.getElementById('qrNote'), panel=document.getElementById('qrPanel');
    // aperta da localhost / 127.0.0.1 / file, senza indirizzo online: il telefono non può raggiungere questo indirizzo → avviso
    const h=location.hostname, local=location.protocol==='file:'||h==='localhost'||h==='127.0.0.1'||h==='[::1]'||h==='::1'||h.endsWith('.localhost');
    if(local&&!CONTROLLER_URL){ panel.classList.add('warn'); note.hidden=false;
      note.innerHTML='This page is open on <b>'+(location.protocol==='file:'?'a local file':h)+'</b>: a phone cannot reach that address.<br>Open it from your computer’s network address (VS Code · Live Server: setting <b>Use Local Ip</b>, same Wi‑Fi), or from the published site (GitHub Pages).'; return false }
    for(const s of ['A','B']) this.status(s,'Connecting…');
    try{ const id={id:'site-'+this.code+'-'+code()};
      if(room){ this.b=Math.max(0,Math.min(BROKERS.length-1,room.b|0)); this.attach(await mqtt(BROKERS[this.b],id)) }   // stanza di un altro computer: stesso broker
      else { const {c,b}=await firstBroker(id); this.b=b; this.attach(c) } }
    catch(e){ for(const s of ['A','B']) this.status(s,'Offline — no internet');
      note.hidden=false; note.textContent='No connection to the phone service: computer and phones need internet.'; return false }
    for(const s of ['A','B']){ this.draw(s); this.status(s,'Scan with the phone') }
    // telefono sparito senza salutare (schermo spento, rete persa): niente messaggi per LOST s
    this.lostT=setInterval(()=>{ const t=performance.now(); for(const s of ['A','B']) if(this.conns[s]&&t-this.last[s]>LOST*1000) this.drop(s) },1000);
    return true
  },
};
