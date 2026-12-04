/* =====================================================================
   uiaudio.js — i due suoni della griglia dei Glyphs (prompt 18c): bollicine vere (assets/audio/, CC0).
   hover = il mouse entra in una cella · select = clic/tocco su un carattere. Valori in UI e VOL.ui (mixer.js).
   ===================================================================== */
import { Snd } from './fx.js';
import { Mixer, UI } from './mixer.js';

const DIR='assets/audio/', FILES={hover:'bolla',select:'bolla-scelta'};

export const UiAudio={
  buf:{}, last:0,
  // file scaricati e decodificati subito all'apertura: al primo passaggio sono già pronti
  load(){
    const AC=window.OfflineAudioContext||window.webkitOfflineAudioContext; if(!AC) return;
    for(const [k,name] of Object.entries(FILES)) fetch(DIR+name+'.wav').then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.arrayBuffer() })
      .then(d=>new Promise((ok,no)=>new AC(1,1,44100).decodeAudioData(d,ok,no))).then(b=>{ this.buf[k]=b })
      .catch(e=>console.warn('[audio] file non caricato',DIR+name+'.wav',e&&e.message));
  },
  // suona subito o niente: con il contesto fermo non si mette nulla in coda
  play(k,vol,rate){
    const c=Snd.ready(), b=this.buf[k]; if(!c||!b||c.state!=='running') return;
    const s=c.createBufferSource(), g=c.createGain(); s.buffer=b; s.playbackRate.value=rate; g.gain.value=vol;
    s.connect(g); g.connect(Mixer.bus(c,'ui')); s.start();
  },
  // passando veloce: al massimo uno ogni UI.gap, quelli in più si saltano
  hover(){ const t=performance.now()/1000; if(t-this.last<UI.gap) return; this.last=t;
    this.play('hover',UI.hover,1+(Math.random()*2-1)*UI.vary) },
  select(){ this.play('select',UI.select,UI.selectPitch) },
};
