# Telecronista AI: piano per Claude Code

Leggi prima `CLAUDE.md` (soprattutto il punto 10) e rispetta le sue regole. Rispondi in italiano.
Scritto il 23/12/2026. La tappa A è già fatta; tu fai B, C, D, E, **una alla volta**, e ti fermi a ogni "STOP".

## Obiettivo

Durante la partita (90 s) una voce naturale ed emozionata commenta quello che succede davvero.
Tutto gratuito e **senza internet durante la partita**. Lingua `S.lang`: 'en' (principale) o 'it', scelta prima della partita.
Computer: MacBook Pro M4 Pro, 24 GB di RAM.

| Ruolo | Chi | Quando |
|---|---|---|
| Occhi | il tracking della visual (`Cam`, `G`) | sempre |
| Frasi d'azione | audio già registrati con ZONOS3-Mini | gol, tiri, parate, contrasti, palla rubata, tempo |
| Cervello | Gemma in Ollama, modello `gemma4:12b-mlx` (già installato) | solo nei momenti calmi |
| Voce dal vivo | ZONOS3-Mini, server locale su 127.0.0.1:1919 | legge le frasi di Gemma |
| Riserva | voce del Mac (già nella visual) | se manca tutto il resto |

**Perché l'azione è pre-registrata:** a 28 cm/s la palla va dal centro alla porta in circa 0,9 s. Testo + voce generati sul
momento arriverebbero dopo. Non provare a generare dal vivo le frasi d'azione.

Non usare Groq, Mistral, ElevenLabs né altri servizi online. Non cancellare il codice che c'è già per loro: resta spento.
Non mandare mai immagini della camera a un modello: solo dati.

## Tappa A: già fatta (index.html)

- Eventi `save` (parata), `still` (robot fermo), `lost` (palla non vista); `shot`, `danger` e `miss` solo se la palla l'ha toccata chi attacca.
- Tasto **T** (`Ev`): registro degli eventi, velocità vere di palla e robot, pulsante "Salva misure" (file .json).
- Richieste a Ollama con `think:false` (Gemma 4 altrimenti ragiona e consuma i token della risposta). Da verificare con il modello vero.
- Provata in Node con dati sintetici, **non con la camera vera**. Se l'utente ti dà un file `eventi-….json`, usalo per tarare `CONFIG.comm`
  (p95 delle velocità, non il massimo) e fallo prima della tappa C.

## Tappa B: installare e misurare la voce

1. Controlla `uname -m`, memoria, spazio libero, `git`, `uv`, `ollama list`. Dimmi cosa manca, quanto pesano i download e chiedi il via prima di installare.
2. Installa **fuori dal repository della visual**, in `~/robocalcio-voce/`:
   ```bash
   mkdir -p ~/robocalcio-voce && cd ~/robocalcio-voce
   git clone https://github.com/Zyphra/ZONOS3-Mini.git && cd ZONOS3-Mini
   git checkout 77a3bafdeb2eb2b99d1c15d2bf3339b6062bfc74
   git submodule update --init --recursive
   uv sync --locked --package zonos3-mlx
   uvx --from huggingface_hub hf download Zyphra/ZONOS3-Mini --include 'gguf/*' --local-dir servers/ggml
   servers/mlx/scripts/serve.sh
   ```
   Fonte: `servers/mlx/README.md` e `docs/api.md` di quel commit; se qualcosa non torna, vale quello che c'è scritto lì.
   Annota la revisione del modello scaricato e le somme SHA-256 dei file in `voce/VERSIONI.md`.
   Se `hf` scarica file non necessari a voce + controlli, segnalalo: servono backbone-ptq, zac-keep2, spk-encoder e steer.
3. Verifica: `GET /v2/health`, `GET /v2/speakers`, `GET /v2/controls` (nomi e dosi dei controlli).
4. Crea `voce/avvia-voce.command` (doppio clic: avvia il server solo se non è già acceso) e spiegami come si ferma.
5. API: `POST http://127.0.0.1:1919/v2/generate`, corpo JSON con `text`, `language` ('en_us', 'en_gb', 'it'), `speaker_embedding_id`, `seed`, `controls`.
   - Per i file: `"stream": false, "format": "wav"`.
   - Dal vivo: `"stream": true` → PCM **float32** mono 44.100 Hz a pezzi. Attenzione: `Voice.playPCM` oggi legge interi a 16 bit.
   - I campi sconosciuti danno errore 422. Il server accetta richieste da qualsiasi pagina (CORS aperto).
   - Emozione, valori di partenza (verificali in `/v2/controls`, non superare i limiti "safe"):
     calma: nessun controllo · viva: `{"mood.arousal":1.5,"expressive.expressive":2}` · esplosiva: `{"mood.valence":2,"mood.arousal":3,"expressive.expressive":4,"delivery.loud":1.5}`.
6. Prova delle voci: salva in `voce/prove/` lo stesso gol e la stessa frase calma con
   - inglese: Jett (energetic), Thaddeus (announcer), Rupert (British);
   - italiano: Lorenzo, Ginevra.
   Genera anche "Player A" e "Player B" in italiano: la pronuncia deve essere chiara.
7. Misura: tempo al primo suono e tempo totale per 5 frasi brevi, 3 volte ciascuna, in due situazioni:
   a) Mac libero; b) visual accesa con la camera (la apro io) e Gemma che scrive nello stesso momento.
   Nel caso b) chiedimi anche la riga `[prestazioni]` del tasto L: la visual deve restare vicina a 60 fotogrammi/s e il tracking a circa 30 letture/s.

**STOP:** tabella delle misure, file da ascoltare, e io scelgo le due voci.

Regola di scelta: se nel caso b) il primo suono arriva oltre 1,5 s o la visual rallenta, si rinuncia alla voce dal vivo e anche i momenti calmi
usano audio registrati (Gemma scrive le frasi prima, non durante). Prova prima un modello Gemma più piccolo (per esempio `gemma4:e4b`), chiedendomelo.
Qwen3-TTS è solo un'alternativa se nessuna voce ZONOS3 ci piace: non ha voci italiane di madrelingua tra quelle pronte.

## Tappa C: raccolta di audio pronti

1. Testi in `voce/frasi-en.json` e `voce/frasi-it.json`, scritti direttamente nella lingua (non tradotti). Parti da `LINES` e `LINES_IT`.
   - Azione: 3-7 parole. Tempo, inizio e fine: massimo 12. Mai fatti che il tracking non sa (niente traversa, portiere, dribbling, "fuori di poco" su una parata).
   - Una versione per Player A e una per Player B, dove serve il nome.
   - Il **risultato non sta mai nella frase**: è un audio a parte ("two to one", "due a uno"), da 0:0 a 5:5, detto subito dopo. Oltre 5:5 si salta.
   - Quantità per lingua: 20 per giocatore per `goal`, `lead`, `equalizer`, `owngoal`, `endWin`; 20 per `start`; 10 per giocatore per `shot`, `save`, `steal`, `danger`,
     `possession`, `midfield`, `dominate`, `struggle`, `still`; 10 per `miss`, `clash`, `duel`, `loose`, `restart`, `endDraw`, `prematch`, `waiting`, `filler`; 5 per le altre chiavi usate da `Comm.say`.
   - Se nella tappa B la voce dal vivo è bocciata: 40 per `filler`, `waiting`, `prematch`.
   Fammi leggere un campione di 5 frasi per tipo **prima** di generare tutto.
2. `voce/genera.py` (solo libreria standard + strumenti già presenti): legge i testi, chiama il server, usa l'energia di `Comm.energyOf`, taglia il silenzio iniziale
   sotto 50 ms, porta tutti allo stesso volume senza distorcere, salva m4a/AAC circa 96 kbit/s in `audio/telecronista/<lingua>/` (`afconvert` c'è già su macOS) e
   `audio/telecronista/<lingua>/elenco.json` con `file`, `key`, `player`, `text`, `dur`, `energy`. Riprende da dove si era fermato e non rigenera i file già buoni.
3. Controllo automatico: file mancanti, vuoti, muti, distorti, troppo lunghi (azione oltre 3 s) o con silenzio iniziale → rigenera con un altro seed, massimo 3 volte, poi elencameli.
   Fammi una pagina locale per ascoltarli e segnare quelli da rifare.

**STOP:** ascolto i gol e un campione degli altri.

## Tappa D: collegare tutto alla visual

In `index.html`, solo in `CONFIG`, `DEFAULTS`, `Comm`, `Voice` e nel pannello "Commentatore e voce". **Non toccare `Cam`, il tracking, la grafica della visual.**

1. `Clips`: carica l'elenco della lingua scelta; tiene decodificati i gol, le altre frasi si decodificano in anticipo una per tipo (come fa `Crowd`). Suona su `Snd.bus('voice')`.
   Sacchetto mescolato per chiave + giocatore: nessuna ripetizione finché ce ne sono altre.
2. Per le chiavi d'azione `Comm` sceglie prima un audio e scrive sulla visual **lo stesso testo** che si sente (più il risultato, scritto "2 : 1").
3. Coda con priorità: gol/autogol/fine > tiro/parata > pericolo/occasione > contrasto/palla rubata > possesso > riempitivo.
   - Gol, autogol e fine interrompono subito qualsiasi frase; un tiro o una parata interrompono solo riempitivo e possesso.
   - Una frase in attesa da più di 2,5 s si scarta. Al massimo una in attesa: vince la più importante, a parità la più recente.
   - Le frasi scartate non compaiono sulla visual. Il risultato detto dopo un gol fa parte della stessa frase.
4. Momenti calmi (`filler`, `waiting`, `prematch`), nuova voce `zonos` in `Voice`:
   - `S.commMode='ollama'`, modello `gemma4:12b-mlx`; una frase di massimo 12-15 parole, ultime 5 frasi da non ripetere, nessun fatto fuori dai dati;
   - **una frase già pronta in anticipo** (testo e audio), preparata mentre nessuno parla; una richiesta alla volta;
   - si butta se ha più di 8 s, se è cambiato il risultato o se nomina chi ha la palla e il possesso è cambiato;
   - Gemma oltre 1,5 s o voce non pronta → audio registrato, senza silenzi.
   - Togli città e ora dai dati mandati a Gemma, salvo in `prematch`.
5. Riserva automatica: audio registrati → voce del Mac. Il server della voce si contatta **solo se la pagina è su localhost o 127.0.0.1**
   (non dal sito GitHub Pages), con un controllo all'avvio e poi al massimo ogni 30 s. Nessun errore ripetuto nella console.
6. Pannello: "Telecronista: audio + Gemma / solo audio / voce del Mac", stato di ogni parte, "Prova voce", e nel riquadro del tasto T per ogni frase
   da dove viene e quanti ms dopo l'evento è partita.
7. Nuova migrazione delle impostazioni (la prossima `settingsVersion`) per i nuovi predefiniti.
8. Prove in Node su coda, scadenza, interruzioni, scelta degli audio e riserve. Browser solo dopo averlo chiesto.

**STOP:** dimmi cosa premere e cosa devo sentire (tasti 1, 2, 3, E e la simulazione).

## Tappa E: partita vera

1. Partita intera con camera e robot; poi la stessa con il **Wi-Fi spento**; poi senza server della voce; poi senza Ollama. In tutti i casi il telecronista deve parlare.
2. Da misurare: gol → voce entro 0,2 s, azione entro 0,3 s, nessuna frase più vecchia di 2,5 s, visual vicina a 60 fotogrammi/s, nessuna frase ripetuta.
3. Tara le soglie con "Salva misure". Aggiorna `CLAUDE.md` e `LEGGIMI.md`. Scrivi una lista di controllo per il giorno della performance
   (Ollama acceso, `avvia-voce.command`, volume, Chrome, un clic sulla pagina, partita di prova).

## Regole di lavoro

- Dimmi sempre cosa è stato **provato davvero** e cosa no. Tu non vedi la camera e non senti l'audio.
- Non pubblicare su GitHub e non fare commit se non te lo chiedo. Il modello e l'ambiente Python non entrano mai nel repository.
- Se una decisione di questo piano non funziona nella pratica, fermati, mostrami la misura e proponi un'alternativa.
