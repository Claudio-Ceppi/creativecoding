/* =====================================================================
   motor.js — il motorino dei robot (prompt 17; registrazioni vere dal prompt 23): due loop veri (assets/audio/, CC0)
   — motore.wav = motorino elettrico giocattolo, motore-ingranaggi.wav = ingranaggi di plastica — come i motoriduttori
   dei robot veri. Segue lo spostamento vero delle ruote (Robot.odo): più veloce = loop più veloci e più acuti e più forti,
   fermo = silenzio. Valori in MOTOR (mixer.js). Una sola voce: si muove un robot alla volta, conta il più veloce.
   ===================================================================== */
import { Snd } from './fx.js';
import { Mixer, MOTOR } from './mixer.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const DIR='assets/audio/', FILES={motor:'motore',gears:'motore-ingranaggi'};

export const Motor={
  v:0, n:null, buf:{},
  // file scaricati e decodificati all'apertura (come UiAudio): finché non ci sono, il robot è muto
  load(){
    const AC=window.OfflineAudioContext||window.webkitOfflineAudioContext; if(!AC) return;
    for(const [k,name] of Object.entries(FILES)) fetch(DIR+name+'.wav').then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.arrayBuffer() })
      .then(d=>new Promise((ok,no)=>new AC(1,1,44100).decodeAudioData(d,ok,no))).then(b=>{ this.buf[k]=b })
      .catch(e=>console.warn('[audio] file non caricato',DIR+name+'.wav',e&&e.message));
  },
  build(c){
    const out=c.createGain(); out.gain.value=0; out.connect(Mixer.bus(c,'robot'));
    const loop=(b,vol)=>{ const s=c.createBufferSource(), g=c.createGain(); s.buffer=b; s.loop=true; g.gain.value=vol;
      s.connect(g); g.connect(out); s.start(0,Math.random()*b.duration); return s };   // parte da un punto a caso del loop
    this.n={ctx:c,out,motor:loop(this.buf.motor,MOTOR.motorVol),gears:loop(this.buf.gears,MOTOR.gearsVol),last:-1};
  },
  /* robots = [[robot, si sente?], …]; va chiamato una volta per fotogramma, dopo che i robot si sono mossi */
  update(dt,robots){
    if(!(dt>0)) return;
    let v=0; for(const [r,on] of robots){ const o=r.odo||0, d=o-(r.heard??o); r.heard=o; if(on) v=Math.max(v,d/dt) }
    this.v+=(v-this.v)*(1-Math.exp(-dt/(v>this.v?MOTOR.attack:MOTOR.release)));
    const c=Snd.ctx, moving=this.v>MOTOR.still*.5;
    if(!c||!this.buf.motor||!this.buf.gears||(!this.n&&!(Snd.on&&moving))) return;
    if(!this.n||this.n.ctx!==c) this.build(c);
    const N=this.n, t=c.currentTime;
    const x=Math.sqrt(clamp(this.v/MOTOR.vmax,0,1)), gate=clamp((this.v-MOTOR.still*.5)/(MOTOR.still*1.5),0,1);
    const amp=Snd.on?gate*(MOTOR.volMin+(1-MOTOR.volMin)*x):0;
    if(amp===0&&N.last===0) return;
    N.last=amp; N.out.gain.setTargetAtTime(amp,t,.03);
    const mix=k=>k[0]+(k[1]-k[0])*x, set=(p,val)=>p.setTargetAtTime(val,t,.04);
    set(N.motor.playbackRate,mix(MOTOR.motorRate)); set(N.gears.playbackRate,mix(MOTOR.gearsRate));
  },
};
