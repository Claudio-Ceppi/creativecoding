/* =====================================================================
   playaudio.js — l'audio della partita, e del gol alla fine della Run, come nel poster (riferimento-poster: Snd e Crowd):
   · fischietto: un colpo lungo al calcio d'inizio, tre alla fine (al gol niente fischio)
   · tifosi veri (assets/audio/, CC0): applauso al calcio d'inizio, esplosione al gol + fischi di festa + coro dopo 7,5 s,
     buu all'autogol, pubblico che sale con la palla vicina a una porta, "ooooh" se l'occasione sfuma, cori ogni 30–50 s,
     applausi e coro alla fine
   · sottofondo: "ambiente" in partita, "attesa" prima del calcio d'inizio, in pausa e nel finale
   Volumi in VOL e PLAY (mixer.js). Si scarica tutto all'apertura; si decodifica un clip pronto per tipo (a caso, mai
   lo stesso di prima) e il successivo appena il primo parte, come nel poster.
   ===================================================================== */
import { Snd } from './fx.js';
import { Mixer, PLAY } from './mixer.js';
import { FIELD } from './stage3d.js';

const DIR='assets/audio/', LOOP=50;
const list=(k,n)=>Array.from({length:n},(_,i)=>k+'-'+(i+1));
const FILES={ ambiente:['ambiente'], attesa:['attesa'], gol:list('gol',6), festa:['festa-1'], eccitazione:list('eccitazione',6),
  occasione:list('occasione',6), buu:list('buu',3), applausi:list('applausi',2), coro:list('coro',6) };
const BEDS=['ambiente','attesa'];
const now=()=>performance.now()/1000;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// campo in frazioni come nel poster: 0‥1 tra le linee di porta (x) e tra i bordi (y)
const fx=x=>(x-FIELD.lineL)/(FIELD.lineR-FIELD.lineL), fy=z=>(z-FIELD.top)/(FIELD.bottom-FIELD.top);

export const PlayAudio={
  raw:{}, ready:{}, last:{}, live:new Set(), bed:null, quiet:0, active:false, wasPlaying:false,
  tense:0, danger:[], exciteAt:-99, missAt:-99, goalAt:-99, chantAt:0, nextChant:0,
  load(){
    for(const [k,names] of Object.entries(FILES)){ this.raw[k]=[];
      Promise.all(names.map(n=>fetch(DIR+n+'.mp3').then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.arrayBuffer() })
        .then(data=>{ this.raw[k].push({n,data}) }).catch(e=>console.warn('[audio] file non caricato',DIR+n+'.mp3',e&&e.message))))
        .then(()=>this.prep(k)) }
  },
  // decodifica il prossimo clip di un tipo (a caso, diverso dall'ultimo usato); i sottofondi restano decodificati
  prep(k){
    const L=this.raw[k], AC=window.OfflineAudioContext||window.webkitOfflineAudioContext; if(!AC||!L||!L.length||this.ready[k]) return;
    let pool=L.filter(x=>x.n!==this.last[k]); if(!pool.length) pool=L; const it=pool[Math.floor(Math.random()*pool.length)];
    this.ready[k]={};
    new Promise((ok,no)=>new AC(2,1,48000).decodeAudioData(it.data.slice(0),ok,no))
      .then(buf=>{ this.ready[k]={n:it.n,buf} }).catch(e=>{ this.ready[k]=null; console.warn('[audio] decodifica',it.n,e&&e.message) });
  },
  // suona un clip: gain, ritardo, dissolvenza d'entrata, panorama
  play(k,{gain=1,at=0,fadeIn=0,pan=0}={}){
    const c=Snd.ctx, r=this.ready[k]; if(!c||!Snd.on||!r||!r.buf) return null;
    this.ready[k]=null; this.last[k]=r.n; this.prep(k);
    const s=c.createBufferSource(); s.buffer=r.buf; const g=c.createGain(), t=c.currentTime+.02+at;
    if(fadeIn){ g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(gain,t+fadeIn) } else g.gain.setValueAtTime(gain,t);
    let n=s; if(pan&&c.createStereoPanner){ const p=c.createStereoPanner(); p.pan.value=pan; s.connect(p); n=p }
    n.connect(g); g.connect(Mixer.bus(c,'playFans')); s.start(t);
    const o={k,s,g}; this.live.add(o); s.onended=()=>this.live.delete(o); return o;
  },
  fade(kinds,sec=.8){ const c=Snd.ctx; if(!c) return; const t=c.currentTime;
    for(const o of this.live) if(!kinds||kinds.includes(o.k)){ o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value,t); o.g.gain.linearRampToValueAtTime(0,t+sec); try{ o.s.stop(t+sec+.05) }catch(e){} } },

  /* ---------- fischietto del poster: due toni acuti + armonica, trillo della pallina (~30 Hz) e soffio ---------- */
  blast(c,t0,dur){
    const out=c.createGain(); out.connect(Mixer.bus(c,'whistle'));
    out.gain.setValueAtTime(0,t0); out.gain.linearRampToValueAtTime(.9,t0+.025); out.gain.setValueAtTime(.9,t0+dur-.07); out.gain.linearRampToValueAtTime(0,t0+dur);
    const trem=c.createGain(); trem.gain.value=.62; trem.connect(out);
    const lfo=c.createOscillator(), lfoG=c.createGain(); lfo.frequency.value=31; lfoG.gain.value=.38;
    lfo.connect(lfoG); lfoG.connect(trem.gain); lfo.start(t0); lfo.stop(t0+dur+.05);
    for(const [f,g] of [[2870,.5],[3030,.32],[5740,.06]]){
      const o=c.createOscillator(), og=c.createGain(); o.type='sine';
      o.frequency.setValueAtTime(f*.96,t0); o.frequency.linearRampToValueAtTime(f,t0+.05);
      og.gain.value=g; o.connect(og); og.connect(trem); o.start(t0); o.stop(t0+dur+.05) }
    const ns=c.createBufferSource(), bp=c.createBiquadFilter(), ng=c.createGain();
    ns.buffer=Snd.noise; bp.type='bandpass'; bp.frequency.value=3000; bp.Q.value=1.6; ng.gain.value=.12;
    ns.connect(bp); bp.connect(ng); ng.connect(out); ns.start(t0); ns.stop(t0+dur+.05);
  },
  // start = un fischio lungo · end = tre fischi
  whistle(kind='start'){ const c=Snd.ready(); if(!c) return; const t=c.currentTime+.03;
    if(kind==='end'){ this.blast(c,t,.32); this.blast(c,t+.45,.32); this.blast(c,t+.9,1.1) } else this.blast(c,t,.95) },

  /* ---------- momenti (chiamati da game.js) ---------- */
  kick(){ this.whistle('start'); this.tense=0; this.danger=[]; this.nextChant=now()+12+Math.random()*10; this.play('applausi',{gain:PLAY.gain.kick,fadeIn:.4}) },
  goal(ownGoal){ const G=PLAY.gain; this.goalAt=now(); this.danger=[];
    this.fade(['eccitazione','coro','occasione'],.4);
    if(ownGoal){ this.play('buu',{gain:G.boo}); this.play('occasione',{gain:G.groan}); return }
    this.play('gol',{gain:G.goal});
    this.play('festa',{gain:G.party,at:.7,pan:Math.random()*.8-.4,fadeIn:.3});
    this.chantAt=this.goalAt+7.5 },
  // minuto extra (non esiste nel poster): i gol arrivano di fila, l'esplosione nuova sfuma quella di prima
  extraGoal(){ this.fade(['gol','festa'],.4); this.goal(false) },
  extra(){ this.whistle('start') },
  // replay dei gol nel finale: un applauso leggero, niente fischietto (il sottofondo di attesa continua)
  replay(){ this.play('applausi',{gain:PLAY.gain.replay,fadeIn:.4}) },
  miss(){ const t=now(); if(t-this.missAt<4||t-this.goalAt<3) return; this.missAt=t; this.fade(['eccitazione'],.5); this.play('occasione',{gain:PLAY.gain.miss}) },
  end(){ const G=PLAY.gain; this.whistle('end'); this.fade(['eccitazione','coro'],.5);
    this.play('applausi',{gain:G.end,at:1}); this.play('festa',{gain:G.party*.8,at:1.4,pan:.3}); this.chantAt=now()+9 },

  /* ---------- sottofondi in loop: due sorgenti sempre accese, si cambia solo il volume ---------- */
  beds(c){
    if(this.bed&&this.bed.ctx===c) return this.bed;
    if(!BEDS.every(k=>this.ready[k]&&this.ready[k].buf)) return null;
    const bed=this.bed={ctx:c,src:[]};
    for(const k of BEDS){ const buf=this.ready[k].buf, d=buf.getChannelData(0); let lead=0; while(lead<Math.min(d.length,8000)&&Math.abs(d[lead])<1e-5) lead++;   // ritardo dell'encoder mp3
      const s=c.createBufferSource(); s.buffer=buf; s.loop=true; s.loopStart=lead/buf.sampleRate; s.loopEnd=Math.min(buf.duration,s.loopStart+LOOP);
      const g=c.createGain(); g.gain.value=0; s.connect(g); g.connect(Mixer.bus(c,'playBed')); s.start(0,s.loopStart+Math.random()*LOOP*.8); bed[k]=g; bed.src.push(s) }
    return bed;
  },

  /* ---------- ogni fotogramma: phase = fase di Play (match.js), on = sezione sullo schermo ---------- */
  update(dt,game,phase,on){
    const c=Snd.ctx; if(!c) return;
    const ct=c.currentTime;
    if(!(on&&phase!=='run'&&Snd.on)){   // fuori da gol / passaggio / partita, o Sound off: tutto sfuma e poi si ferma
      if(this.active){ this.active=false; this.fade(null,.8); this.chantAt=0; this.nextChant=0; this.tense=0; this.danger=[]; this.quiet=0; this.wasPlaying=false }
      if(this.bed){ for(const k of BEDS) this.bed[k].gain.setTargetAtTime(0,ct,.25); this.quiet+=dt; if(this.quiet>2){ for(const s of this.bed.src) s.stop(); this.bed=null } }
      return }
    this.active=true; this.quiet=0;
    const t=now(), st=game.state, playing=st==='playing'&&!game.paused;
    // tensione: palla vicina alla linea di porta e più o meno davanti allo specchio; pericolo e occasione mancata
    let want=0;
    if(playing){ const top=fy(FIELD.mouthT), bot=fy(FIELD.mouthB), L=-.01, R=1.01;
      game.balls.forEach((b,i)=>{ if(!b.on){ this.danger[i]=false; return }
        const x=fx(b.x), y=fy(b.z), d=Math.min(x-L,R-x), near=clamp(1-(d-.03)/.3,0,1);
        let w=Math.pow(near,1.6)*(y>top-.12&&y<bot+.12?1:.45);
        if((x<L+.13||x>R-.13)&&y>top-.1&&y<bot+.1) this.danger[i]=true;
        else if(this.danger[i]&&x>L+.22&&x<R-.22){ this.danger[i]=false; this.miss() }
        if(this.danger[i]) w=Math.max(w,.85); want=Math.max(want,w) }) }
    const prev=this.tense; this.tense+=(want-this.tense)*(1-Math.exp(-dt/(want>this.tense?.35:1.6)));
    if(prev<PLAY.exciteAt&&this.tense>=PLAY.exciteAt&&t-this.exciteAt>PLAY.exciteGap&&t-this.goalAt>4){ this.exciteAt=t; this.play('eccitazione',{gain:PLAY.gain.excite,fadeIn:.25}) }
    // cori: dopo un gol / a fine partita, e ogni tanto durante il gioco (palla lontana dalle porte)
    if(this.chantAt&&t>=this.chantAt){ this.chantAt=0; this.play('coro',{gain:PLAY.gain.chant,fadeIn:2.5}) }
    if(playing&&!this.wasPlaying&&!this.nextChant) this.nextChant=t+15;
    this.wasPlaying=playing;
    if(playing&&this.nextChant&&t>=this.nextChant){ const rem=game.duration-game.elapsed;
      if(this.tense<.25&&t-this.goalAt>18&&rem>12&&![...this.live].some(o=>o.k==='coro')){ this.play('coro',{gain:PLAY.gain.chantLive,fadeIn:3}); this.nextChant=t+PLAY.chantEvery[0]+Math.random()*(PLAY.chantEvery[1]-PLAY.chantEvery[0]) }
      else this.nextChant=t+3 }
    // sottofondi: partita ↔ attesa, più forte con la tensione
    const bed=this.beds(c); if(!bed) return;
    const match=phase!=='game'||playing||st==='countdown'||st==='goal'||st==='extra'||st==='reset';
    bed.ambiente.gain.setTargetAtTime(match?PLAY.bed.match*(1+PLAY.bed.tenseBoost*this.tense):0,ct,match?.6:1.2);
    bed.attesa.gain.setTargetAtTime(match?0:PLAY.bed.wait,ct,match?.8:1.5);
  },
};
