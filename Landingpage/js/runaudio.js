/* =====================================================================
   runaudio.js — cori e brusio della Run (prompt 17): registrazioni vere di stadio del poster (assets/audio/, CC0).
   Tutto dipende solo dalla posizione del robot (u): passa-basso e riverbero del tunnel, apertura nello stadio;
   tornando indietro si inverte da solo. Valori in RUN e VOL (mixer.js).
   ===================================================================== */
import { Snd } from './fx.js';
import { Mixer, RUN } from './mixer.js';

const DIR='assets/audio/', CHANTS=['coro-1','coro-2','coro-3','coro-4'], BED='ambiente', LOOP=50;

// valori di RUN.points alla posizione u: [cori, brusio, passa-basso, riverbero]
function curve(u){
  const P=RUN.points; let i=0; while(i<P.length-2&&u>P[i+1][0]) i++;
  const a=P[i], b=P[i+1], k=Math.max(0,Math.min(1,(u-a[0])/(b[0]-a[0]))), mix=j=>a[j]+(b[j]-a[j])*k;
  return [mix(1),mix(2),a[3]*Math.pow(b[3]/a[3],k),mix(4)];
}

export const RunAudio={
  buf:{}, n:null, live:new Set(), chant:Math.floor(Math.random()*CHANTS.length), nextAt:0, quiet:0, playing:false,
  // file scaricati e decodificati subito all'apertura (non serve nessun clic): quando servono sono pronti
  load(){
    const AC=window.OfflineAudioContext||window.webkitOfflineAudioContext; if(!AC) return;
    for(const name of [BED,...CHANTS]) fetch(DIR+name+'.mp3').then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.arrayBuffer() })
      .then(d=>new Promise((ok,no)=>new AC(2,1,48000).decodeAudioData(d,ok,no))).then(b=>{ this.buf[name]=b })
      .catch(e=>console.warn('[audio] file non caricato',DIR+name+'.mp3',e&&e.message));
  },
  // catena di un canale: sorgenti → passa-basso → diretto + riverbero → livello → mixer
  chain(c,bus,ir){
    const level=c.createGain(); level.gain.value=0; level.connect(Mixer.bus(c,bus));
    const lp=c.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=RUN.points[0][3]; lp.Q.value=.5;
    const conv=c.createConvolver(); conv.buffer=ir; const wet=c.createGain(); wet.gain.value=0;
    lp.connect(level); lp.connect(conv); conv.connect(wet); wet.connect(level);
    return {lp,wet,level};
  },
  build(c){
    const n=Math.floor(c.sampleRate*RUN.reverbTime), ir=c.createBuffer(2,n,c.sampleRate);
    for(let ch=0;ch<2;ch++){ const d=ir.getChannelData(ch); for(let i=0;i<n;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/n,3) }
    this.n={ctx:c,fans:this.chain(c,'fans',ir),amb:this.chain(c,'amb',ir)};
    this.live.clear(); this.playing=false;
  },
  source(name,to,at){ const c=this.n.ctx, s=c.createBufferSource(); s.buffer=this.buf[name]; s.connect(to); this.live.add(s); s.onended=()=>this.live.delete(s); s.start(at); return s },
  // brusio in loop (si salta il silenzio iniziale dell'mp3, come nel poster)
  startBed(){ const b=this.buf[BED], c=this.n.ctx; if(!b) return false; const d=b.getChannelData(0); let lead=0; while(lead<Math.min(d.length,8000)&&Math.abs(d[lead])<1e-5) lead++;
    const s=c.createBufferSource(); s.buffer=b; s.loop=true; s.loopStart=lead/b.sampleRate; s.loopEnd=Math.min(b.duration,s.loopStart+LOOP); s.connect(this.n.amb.lp);
    this.live.add(s); s.start(0,s.loopStart+Math.random()*LOOP*.8); return true },
  stop(){ for(const s of this.live){ try{ s.stop() }catch(e){} } this.live.clear(); this.playing=false },
  /* u = posizione del robot nella Run, on = la Run è sullo schermo e in corso; una volta per fotogramma */
  update(dt,u,on){
    const c=Snd.ctx; if(!c) return;
    const [chants,bed,cut,rev]=curve(u), want=on&&Snd.on&&(chants>0||bed>0);
    if(want&&(!this.n||this.n.ctx!==c)) this.build(c);
    if(!this.n) return;
    const t=c.currentTime, tc=want?RUN.smooth:RUN.fade, set=(p,v)=>p.setTargetAtTime(v,t,tc);
    if(want){ this.quiet=0;
      for(const [ch,v] of [[this.n.fans,chants],[this.n.amb,bed]]){ set(ch.level.gain,v); set(ch.lp.frequency,Math.min(cut,c.sampleRate*.45)); set(ch.wet.gain,rev) }
      if(!this.playing&&this.startBed()){ this.playing=true; this.nextAt=t }
      // cori uno dopo l'altro, sovrapposti (le registrazioni hanno già entrata e uscita sfumate)
      if(this.playing&&t>=this.nextAt-.3){ const name=CHANTS[this.chant=(this.chant+1)%CHANTS.length], b=this.buf[name];
        if(b){ const at=Math.max(t,this.nextAt); this.source(name,this.n.fans.lp,at); this.nextAt=at+Math.max(1,b.duration-RUN.overlap) } } }
    else if(this.playing){ set(this.n.fans.level.gain,0); set(this.n.amb.level.gain,0); this.quiet+=dt; if(this.quiet>2) this.stop() }   // ormai muti: si fermano
  },
};
