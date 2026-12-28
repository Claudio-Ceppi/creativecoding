/* =====================================================================
   display.js — il display 5×5 della micro:bit del robot 3D comandato dal telefono (prompt 21b).
   Stessa logica del firmware del robot vero (controller/robot-microbit.js, "DISPLAY 5x5" e animazioni):
   stessi messaggi ("PIX:n#" disegno = 25 bit riga per riga, "ANI:n#" animazione 1‥48), stessi fotogrammi
   e stessi tempi (dati copiati dal firmware: animFrames, animStart, animCount, animMs), lettera del giocatore
   di default (A / B, font 5×5 della micro:bit), freccia lampeggiante con l'effetto fari "frecce" (lights.js).
   Differenze volute: un'animazione nuova parte subito da capo (sul robot vero il fotogramma in corso finisce
   prima); il telefono che si scollega riporta la lettera (sul robot vero compare una ✕), perché nel sito il
   robot continua a giocare (bot o tastiera). Il display si vede solo in partita (Match.phase 'game').
   ===================================================================== */
const ANIM_FRAMES=[4096,469440,33080895,0,4685802,145728,33518352,33553288,33553860,33537250,33004641,33262624,33408000,33481216,1,3,7,15,31,543,16927,541215,17318431,25707039,29901343,31998495,33047071,33079839,33080863,33080895,33080959,33081087,33081343,33089535,33351679,33482751,33548287,33550335,33554431,33554430,33554428,33554424,33554416,33554400,33553888,33537504,33013216,16236000,7847392,3653088,1555936,507360,474592,473568,473536,473472,473344,473088,464896,202752,71680,6144,4096,0,21563657,18948385,2368548,8684692,9474706,1200706,4868168,15237440,15237472,10638788,10621397,1024,64,4,256,16384,262144,4194304,65536,4329604,1118480,31744,17043521,11184810,22369621,33825,1059,39,15,30,540,16920,541200,17318400,25706496,29884416,31457280,15728640,7372800,3179520,1082400,1049736,262673,1048632,3670048,1050896,1065984,548,16793600,15703918,15728494,6590735,15767815,14815428,15237440,33012040,33535140,33549634,33545889,33536328,32979076,1024,35872,1121345,2243714,4488452,8944136,16805904,24576,16384,0,4096,469440,22037525,0,0,4096,145728,4685802,4685802,0,10240,43040,109664,240864,473536,930688,811776,541184,0,1,32,1024,32768,1048576,1048592,1049088,1064960,1572864,17825792,17825796,17825920,17829888,17956864,22020096,22020098,22020160,22022144,22085632,24117248,24117256,24117504,24125440,24379392,32505856,32505856,0,4,4,128,4096,4194304,4096,128,4,7440,16780424,8406084,4218914,2633729,1333248,158720,95232,63488,31744,31744,15872,4100,4104,4112,4608,20480,528384,16781312,8392704,4198400,2101248,1052672,36864,5120,4128,4097,4098,0,32505856,33521664,33553408,33554400,33554431,266304,135296,69888,14336,266304,135296,69888,14336,18175428,19222981,18175428,9770452,4720897,16850976,2360324,8421520,1053186,147528,0,17318416,8675592,4354180,19495506,9747753,21651092,27618650,30602429,31537246,15768623,24661527,28583179,30544005,31524930,15762465,24658448,28582152,30544004,31524930,15762465,7881216,20193552,26349720,13191756,6595878,3281027,1116225,33824,0,28512,9504,28512,19008,33554431,0,33554431,0,0,0,33080895,469440,4096,0,4507785,19015236,10031410,32970880,32977152,33011844,32970816,33009792,4194304,4325376,4329472,4329600,4329792,4335616,4751360,17825792,1092,67716,135300,270468,16644,270468,135300,67716,0,16,520,17318148,8659586,4329809,2164904,18400836,8675634,4354201,19495500,9747750,4332691,2166345,18400548,8659586,4329809,2164904,17876564,8397098,4198533,2099266,1049633,0,5251988,7504156,2331656,72864,20973797,30015559,9326594,291456,8473237,2708133,19551397,21664936,22189320,5415170,5513298,8653396,4329604,14825614,32668831,14825614,4096,141440,4539716,141440,25432131,4357252,3215640,18157905,0,1048576,3211264,7540736,16199936,33518352,15237440,18284864,0,1024,5120,21504,0,0,6716620,0,6716620,6716620,6716620,0,0,0,4096,17825809,17843217,16777217,17829905,16781313,17843217,4096,17825809,459072,15139136,15022944,459616,32968704,32737280,32605184,32538624,32505856,33030144,33308672,33431552];
const ANIM_START=[0,0,4,6,14,64,71,73,75,83,87,89,105,113,115,119,125,135,140,145,154,181,189,201,217,223,231,235,241,271,275,281,285,288,293,301,309,333,341,349,353,357,361,367,369,373,383,392,396];
const ANIM_COUNT=[0,4,2,8,50,7,2,2,8,4,2,16,8,2,4,6,10,5,5,9,27,8,12,16,6,8,4,6,30,4,6,4,3,5,8,8,24,8,8,4,4,4,6,2,4,10,9,4,8];
const ANIM_MS=[0,150,350,120,50,110,500,300,110,130,350,90,180,220,600,140,90,120,250,160,90,110,90,120,200,90,250,220,110,350,120,140,120,120,110,130,100,140,90,150,140,120,180,500,250,100,180,300,120];
const ARROW={L:4291652,R:4488452};     // FRECCIA_SX, FRECCIA_DX del firmware
// lettera del giocatore come basic.showString(GIOCATORE) (un solo carattere: ferma, senza scorrere), font della micro:bit
const LETTER={A:'01100 10010 11110 10010 10010',B:'11100 10010 11100 10010 11100'};
const maskOf=rows=>{ const b=rows.replace(/\s+/g,''); let m=0; for(let i=0;i<25;i++) if(b[i]==='1') m+=2**i; return m };

class Screen{
  constructor(slot){ this.slot=slot; this.mode=0; this.pix=0; this.ani=0; this.last=0; this.f=0; this.next=0; this.arrow=false; this.mask=0; this.show() }
  // mostraDisplay(): 0 lettera, 1 disegno; 4 animazione = la lascia al ciclo
  show(){ if(this.mode===0) this.mask=maskOf(LETTER[this.slot]||LETTER.A); else if(this.mode===1) this.mask=this.pix&0x1ffffff }
  // ciclo delle animazioni del firmware (control.inBackground): un fotogramma ogni animMs[n]
  update(t){
    const n=this.ani;
    if(this.mode===4&&!this.arrow&&n>0&&n<ANIM_START.length){
      if(n!==this.last){ this.f=0; this.last=n; this.next=t }
      if(t-this.next>1000) this.next=t;                 // pagina rimasta ferma (scheda nascosta): si riparte da adesso
      while(t>=this.next){ this.mask=ANIM_FRAMES[ANIM_START[n]+(this.f%ANIM_COUNT[n])]; this.f++; this.next+=ANIM_MS[n] }
    } else this.last=0;                                 // come "ultima = 0": tornando all'animazione riparte dal primo fotogramma
  }
}

export const Display={
  scr:{}, robot:null, on:null,
  // robot(slot) → Robot 3D; on() → se il display si vede (solo in partita)
  init({robot,on}){ this.robot=robot; this.on=on; for(const s of ['A','B']) this.scr[s]=new Screen(s) },
  // messaggio dal telefono, come bluetooth.onUartDataReceived del firmware ("BYE" = telefono scollegato)
  msg(slot,cmd,arg){
    const S=this.scr[slot]; if(!S) return;
    if(cmd==='PIX'){ const n=parseInt(arg); if(isNaN(n)) return; S.pix=n; S.mode=1; if(!S.arrow) S.show() }
    else if(cmd==='ANI'){ S.ani=parseInt(arg); S.mode=4 }
    else if(cmd==='BYE'){ S.mode=0; if(!S.arrow) S.show() }
  },
  // effetto fari "frecce" (lights.js): dir 'L' / 'R' = curva, lit = fase accesa; dir null = niente curva o effetto cambiato
  arrow(slot,dir,lit){
    const S=this.scr[slot]; if(!S) return;
    if(dir){ S.arrow=true; S.mask=lit?ARROW[dir]:0 }
    else if(S.arrow){ S.arrow=false; S.show() }
  },
  update(){
    const t=performance.now(), vis=!!(this.on&&this.on());
    for(const s in this.scr){ const S=this.scr[s]; S.update(t); const r=this.robot&&this.robot(s); if(r&&r.setDisplay) r.setDisplay(vis?S.mask:0) }
  },
};
