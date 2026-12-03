/* =====================================================================
   relay.js — collegamento telefono ↔ sito via internet (prompt 29 d).
   PeerJS (WebRTC) collegava telefono e computer solo se si vedevano nella stessa rete: i suoi server di inoltro
   (eu-0/us-0.turn.peerjs.com) non esistono più, e sulla Wi‑Fi SUPSI o dal telefono che fa l'hotspot non si vedono.
   Qui sia il sito sia il telefono si collegano a un broker MQTT pubblico e gratuito (WebSocket sicuro, nessun account)
   e si scambiano gli stessi messaggi di prima ("l,r#", "CIAO#", "COL:…#" …).
   Client MQTT 3.1.1 minimo (solo QoS 0), senza librerie. La stessa copia sta dentro controller.html (un solo file
   da mettere online): se cambi qui, cambia anche là.
   ===================================================================== */
export const BROKERS=[                       // provati in ordine; l'indice scelto va nel QR (&b=…)
  'wss://broker.hivemq.com:8884/mqtt',      // provati dal Mac il 03/12/2026: ~17 ms
  'wss://test.mosquitto.org:8081/mqtt',     // ~28 ms
  'wss://broker.emqx.io:8084/mqtt',         // ~170 ms
];
export const TOPIC='llautoscape/v1';         // argomento: llautoscape/v1/<stanza>/<A|B>/up (telefono → sito) e /down

const enc=new TextEncoder(), dec=new TextDecoder();
const str=s=>{ const b=enc.encode(s); return [b.length>>8,b.length&255,...b] };
const pack=(type,body)=>{ const out=[type]; let n=body.length; do{ let d=n&127; n>>=7; if(n) d|=128; out.push(d) }while(n); return new Uint8Array([...out,...body]) };

/* mqtt(url,{id,will:{topic,msg},keep}) → Promise<{sub(t), pub(t,s), close(), onmsg(t,s), onclose()}> */
export function mqtt(url,{id,will,keep=20,timeout=6000}={}){
  return new Promise((res,rej)=>{
    let ws; try{ ws=new WebSocket(url,'mqtt') }catch(e){ rej(e); return }
    ws.binaryType='arraybuffer';
    let buf=new Uint8Array(0), ok=false, pid=1, ping=null;
    const c={ onmsg:null, onclose:null,
      sub(t){ if(ws.readyState===1) ws.send(pack(0x82,[pid>>8,pid&255,...str(t),0])); pid=pid%65535+1 },
      pub(t,s){ if(ws.readyState===1) ws.send(pack(0x30,[...str(t),...enc.encode(s)])) },
      close(){ clearInterval(ping); try{ if(ws.readyState===1) ws.send(new Uint8Array([0xE0,0])); ws.close() }catch(e){} } };
    const to=setTimeout(()=>{ if(!ok){ try{ ws.close() }catch(e){} rej(new Error('timeout')) } },timeout);
    ws.onopen=()=>{
      const flags=0x02|(will?0x04:0);
      const body=[...str('MQTT'),4,flags,keep>>8,keep&255,...str(id)];
      if(will) body.push(...str(will.topic),...str(will.msg));
      ws.send(pack(0x10,body)) };
    ws.onmessage=e=>{
      const d=new Uint8Array(e.data), b=new Uint8Array(buf.length+d.length); b.set(buf); b.set(d,buf.length); buf=b;
      for(;;){                                   // pacchetti interi nel buffer (anche più di uno, anche spezzati)
        let i=1, n=0, m=1, x;
        do{ if(i>=buf.length) return; x=buf[i++]; n+=(x&127)*m; m*=128 }while(x&128);
        if(buf.length<i+n) return;
        const h=buf[0], type=h>>4, p=buf.slice(i,i+n); buf=buf.slice(i+n);
        if(type===2){ clearTimeout(to);
          if(p[1]!==0){ rej(new Error('refused '+p[1])); try{ ws.close() }catch(e){} return }
          ok=true; ping=setInterval(()=>{ if(ws.readyState===1) ws.send(new Uint8Array([0xC0,0])) },keep*500); res(c) }
        else if(type===3){ const tl=(p[0]<<8)|p[1], q=(h>>1)&3;
          const t=dec.decode(p.subarray(2,2+tl)), s=dec.decode(p.subarray(2+tl+(q?2:0)));
          c.onmsg&&c.onmsg(t,s) } } };
    ws.onerror=()=>{ if(!ok){ clearTimeout(to); rej(new Error('websocket')) } };
    ws.onclose=()=>{ clearInterval(ping); if(!ok){ clearTimeout(to); rej(new Error('closed')) } else c.onclose&&c.onclose() };
  });
}

/* primo broker che risponde: {c, b} (b = indice in BROKERS) */
export async function firstBroker(opts){
  let last; for(let b=0;b<BROKERS.length;b++){ try{ return { c:await mqtt(BROKERS[b],opts), b } }catch(e){ last=e } }
  throw last||new Error('no broker');
}
