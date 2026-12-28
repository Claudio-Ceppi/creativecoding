/* =====================================================================
   mixer.js — mixer unico del sito (prompt 17) e TUTTI i valori dell'audio di robot, Run, partita e interfaccia.
   Canali: robot · Run (cori, brusio) · partita (fischietto, tifosi, sottofondo) · tic del pulsante · interfaccia (griglia Glyphs) → generale → limitatore → altoparlanti.
   "Sound on/off" del menu sfuma il generale.
   ===================================================================== */

// ▼ VOLUMI (0 = spento, 1 = pieno)
export const VOL={
  general:1,       // tutto il sito
  motor:.6,        // motore dei robot (passaggi di colore, footer, Run)
  chants:.75,      // cori della Run
  bed:.5,          // brusio dello stadio della Run (sottofondo)
  // partita: i volumi del poster (fischietto 1, tifosi 1,2, sottofondo 0,5, per il generale 0,7)
  whistle:.7,
  matchFans:.84,
  matchBed:.35,
  ui:1,            // interfaccia (bollicine della griglia Glyphs)
};
// ▼ INTERFACCIA: le bollicine della griglia Glyphs (prompt 18c)
export const UI={
  hover:.22,       // volume quando il mouse entra in una cella
  select:.45,      // volume del clic / tocco su un carattere
  vary:.07,        // variazione casuale di tono a ogni cella (0,07 = ±7 %)
  selectPitch:.7,  // tono del clic (1 = come il file, più basso = più grave)
  gap:.035,        // s minimi tra due suoni di passaggio
};
// ▼ PARTITA: come CONFIG.crowd del poster. gain = volume di ogni momento; bed = sottofondi in partita e in attesa
export const PLAY={
  gain:{goal:1, party:.45, chant:.6, chantLive:.32, excite:.6, miss:.8, boo:.85, groan:.5, end:.9, kick:.35, replay:.35},
  bed:{match:.6, wait:.5, tenseBoost:.7},   // tenseBoost: +70 % di sottofondo con la palla davanti alla porta
  exciteAt:.5, exciteGap:6,                 // soglia di tensione per l'ondata di eccitazione e pausa minima (s)
  chantEvery:[30,50],                       // un coro ogni tanti secondi di gioco
};
// ▼ MOTORE: segue la velocità vera delle ruote (metri del modello al secondo)
export const MOTOR={
  vmax:1.8,        // velocità a cui tono e volume sono al massimo
  still:.03,       // sotto questa velocità il robot è fermo: silenzio
  volMin:.35,      // volume appena si muove (rispetto al massimo = 1)
  motorVol:.32,    // registrazione del motorino (assets/audio/motore.wav, senza i colpi secchi)
  gearsVol:.3,     // ingranaggi di plastica (motore-ingranaggi.wav), sotto il motorino
  motorRate:[.7,1.15], // velocità del loop del motorino da lento a veloce (1 = come il file; più veloce = più acuto)
  gearsRate:[.6,1.3],  // velocità del loop degli ingranaggi da lento a veloce
  attack:.05,      // s per partire
  release:.09,     // s per spegnersi
};
// ▼ RUN: dove cambiano i suoni. u = posizione del robot (metri): −5,1 partenza · −4,45 prima lettera · −0,45 ultima
//   · 0,6 imbocco del tunnel · 4,55 uscita nello stadio · ~10 porta (gol). Tra una riga e l'altra si passa gradualmente.
export const RUN={
  points:[ //  u    cori  brusio  passa-basso Hz  riverbero
            [-2.6,  0,     0,        350,          .15 ],   // qui cominciano i cori, lontani
            [  .6,  .3,    .08,      500,          .25 ],   // imbocco del tunnel
            [ 1.6,  .4,    .14,      600,          .65 ],   // dentro: ovattato e rimbombante
            [ 4.2,  .75,   .4,       1100,         .6  ],   // fondo del tunnel, sempre più forte
            [ 5.2,  1,     1,        18000,        .08 ],   // nello stadio: filtro aperto, cori pieni
  ],
  smooth:.25,      // s: morbidezza dei cambi
  fade:.25,        // s: dissolvenza uscendo dalla Run (circa 1 s in tutto)
  overlap:2.5,     // s di sovrapposizione tra un coro e il successivo
  reverbTime:1.6,  // s di coda del riverbero del tunnel
};
// limitatore come nel poster; il compressore del browser alza da solo il volume: TRIM lo riporta com'era
const TRIM=.78;

export const Mixer={
  on:false, nodes:null,
  bus(c,name){ if(!this.nodes||this.nodes.ctx!==c) this.build(c); return this.nodes[name] },
  build(c){
    const master=c.createGain(), lim=c.createDynamicsCompressor(), trim=c.createGain();
    lim.threshold.value=-6; lim.knee.value=6; lim.ratio.value=12; lim.attack.value=.003; lim.release.value=.25; trim.gain.value=TRIM;
    master.gain.value=this.level(); master.connect(lim); lim.connect(trim); trim.connect(c.destination);
    const n=this.nodes={ctx:c,master};
    for(const [name,v] of [['robot',VOL.motor],['fans',VOL.chants],['amb',VOL.bed],['whistle',VOL.whistle],['playFans',VOL.matchFans],['playBed',VOL.matchBed],['fx',1],['ui',VOL.ui]]){ const g=c.createGain(); g.gain.value=v; g.connect(master); n[name]=g }
  },
  level(){ return this.on&&!document.hidden?VOL.general:0 },
  // acceso / spento con una rampa brevissima (niente click); a scheda nascosta resta muto
  set(on){ this.on=on; const n=this.nodes; if(!n) return; const t=n.ctx.currentTime; n.master.gain.cancelScheduledValues(t); n.master.gain.setTargetAtTime(this.level(),t,.02) },
};
document.addEventListener('visibilitychange',()=>Mixer.set(Mixer.on));
