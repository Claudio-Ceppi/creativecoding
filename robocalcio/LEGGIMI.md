# Robo Calcio — LL Autoscape live specimen

Poster quadrato animato in tempo reale (base 1440 × 1440 px, scalato a tutto schermo) collegato alla camera dall'alto.

## Avvio

1. Metti i file del font in `fonts/` con questi nomi (oppure trascinali sulla pagina: vengono ricordati dal browser):
   - `fonts/AutoscapeStraightVar.ttf`
   - `fonts/AutoscapeRoundVar.ttf`
   Usa i **.ttf/.otf variabili**: servono per disegnare i contorni reali con i nodi nello specimen in alto a destra. Con i .woff2 il poster funziona lo stesso, ma lo specimen mostra la lettera senza nodi.
2. Apri la cartella con un server locale (necessario per caricare font e librerie da `fonts/` e `libs/`):
   - VS Code → estensione *Live Server* → "Open with Live Server", oppure
   - da terminale nella cartella: `python3 -m http.server 8000` e poi apri `http://localhost:8000`
3. Usa **Chrome**. `O` (o `F`) = schermo intero (anche dal pannello `I`, "Visualizzazione"; si esce con `O` o `Esc`), `H` = aiuto.
4. All'apertura il poster è pronto per la **partita vera con la camera**: chiede il permesso della camera e aspetta campo, palla e robot. La simulazione parte solo se la scegli nel pannello (tasto `I` → "Simulazione"); alla prossima apertura si torna alla camera. Con Live Server le impostazioni (chiavi, campo, colore della palla) vanno rifatte una volta, perché sono legate all'indirizzo; e non salvare file della cartella durante la performance, perché la pagina si ricarica.

Tutto funziona offline (librerie in `libs/`). Internet serve solo per il font di riserva e per il commentatore via API.

## Set fisico

- Robot: **AprilTag 36h11**. Tag con la **A = ID 6** (robot A, file `tag36h11-6`), tag con la **B = ID 7** (robot B). Le lettere stampate dentro il tag vanno bene: le celle che coprono vengono ignorate.
  - Stampa con un **bordo bianco** attorno al quadrato nero, largo almeno una cella (1/8 del lato nero): senza bordo bianco il tag non viene riconosciuto.
  - Lato del quadrato nero: almeno **6 cm**, meglio 7–8 cm.
  - Fronte del robot = lato superiore del tag tenuto dritto (lettera in basso a destra). Gli offset sono già impostati (A +90°, B +180°).
  - **0° = nord per tutti e due**: metti A e B con il davanti verso il lato alto del campo e premi **"0° = nord adesso"** (pannello, sezione Robot). Da lì: 0° nord, 90° destra, 180° sotto, 270° sinistra.
  - Errori tollerati: 4 (sulle celle non coperte dalle lettere). Si cercano solo i nostri ID, quindi niente tag fantasma.
  - Se un tag non viene visto, guarda lo stato del pannello: "quadrati candidati 0" = il tag non è visto come quadrato (bordo bianco mancante, poca luce, troppo piccolo); "più vicino ID 6 a 9 errori" = è visto ma il codice è letto male (sfocatura, riflesso, stampa).
  - **"Scarica fotogramma"** salva l'immagine che il poster analizza: mandala per una verifica.
- Marker degli angoli (opzionali, per l'auto‑calibrazione): ID 10–13 della stessa famiglia, da `markers.html` (tasto `M`).
- **Sagoma dei robot**: il poster impara da solo la forma di ogni robot (contorno verde/azzurro nell'anteprima; rosso = mano sul robot). Prima della performance fate girare i robot per una decina di secondi in campo: la sagoma resta salvata nel browser. "Reimposta sagome" la ricomincia (se cambiate robot o spostate il tag).
- Palla **gialla** (predefinito tinta 52°). Il campo e i robot non devono avere quel colore. Con un'altra palla: "Campiona palla".
- Camera fissa dall'alto, luce uniforme, niente riflessi.

## Calibrazione (tasto `C` oppure `I`)

In cima al pannello il riquadro **Rilevamento (live)** dice se Robot A, Robot B, palla e campo sono visti: luce verde (quasi sempre), gialla (a tratti), rossa (no), con la percentuale degli ultimi 30 fotogrammi, posizione e angolo. Se un tag non è visto spiega il motivo probabile. Se vede un AprilTag con un ID diverso da quelli impostati lo dice ("vedo un AprilTag ID n") e basta cliccare **Usa ID n per Robot A/B**.


1. "Camera" → "Avvia" (scegli la webcam dal menu se ne hai più di una). L'immagine è il **quadrato centrale** del video.
   - **Qualità**: risoluzione chiesta alla camera (HD, Full HD, QHD, 4K).
   - **Analisi**: lato in pixel del quadrato analizzato (predefinito 1280). Più alto = tag riconosciuti meglio, ma più ms per frame.
   - **Ritaglio ↔**: sposta il quadrato se la camera non è centrata sul campo.
2. **"Rileva campo"** (parte anche da solo quando avvii la camera, se il campo non è ancora calibrato; robot e palla possono restare in campo). Il poster cerca nel fotogramma il **disegno del campo** (`campo/campo.svg`: angoli smussati, croce al centro, porte, tutte linee bianche sul foglio scuro) e lo sovrappone con la prospettiva giusta; porte e misure vengono dal disegno (campo di 51 cm tra le linee laterali, foglio 60 × 60 cm). Per qualche secondo l'anteprima mostra in azzurro le linee viste e in arancio i punti del disegno agganciati; con "debug" acceso le linee del disegno restano sovrapposte in magenta: devono coprire esattamente quelle vere.
   - **A mano**: "Calibra a mano" e 4 click sugli angoli del campo (dove si incontrerebbero i lati: gli angoli sono smussati). Basta più o meno: il disegno si aggancia da solo alle linee.
   - Se la porta sbagliata è a sinistra: **"Inverti porte"**.
   - Se le linee non vengono viste: attiva "mostra il bianco nell'anteprima" e regola **"Soglia bianco"** (0 = automatica) finché solo le linee sono azzurre.
   - In alternativa "Calibra a mano (4 click)" sugli angoli delle linee bianche esterne, oppure i marker angoli (ID 10‑13) con "auto‑calibra".
   - **"segui il campo nel tempo"** (attivo): ogni 0,4 s il disegno viene riagganciato alle linee del fotogramma e il campo segue da solo gli spostamenti di camera o tavolo. Se il campo si sposta molto o le linee non si trovano più per qualche secondo, viene rilevato di nuovo da solo, a gioco fermo. Nello stato: "Campo nel tempo: seguito · N punti del disegno · scarto … px".
3. Pipetta: clicca il quadratino del colore accanto a "Tinta" (oppure "Campiona palla" o il tasto `P`, anche a pannello chiuso); il cursore diventa un contagocce: clicca sulla palla nell'anteprima o direttamente nella camera accanto al poster; il quadratino prende esattamente il colore cliccato; tolleranza, saturazione e luminosità si regolano da sole (`Esc` annulla). Regola tolleranza/saturazione se serve (il cerchio bianco nell'anteprima indica la palla trovata).
4. Controlla nell'anteprima: in giallo le linee di porta e le reti. "Porta da … a …" = larghezza delle porte (0‥1), "Gol quando la palla supera la linea di" = di quanto il centro della palla deve superare la linea.

Le impostazioni restano salvate nel browser.

## Calcio d'inizio

- Con la camera: prima il campo deve essere rilevato o calibrato.
- Palla al centro (può essere un po' spostata) e i due robot **in linea con la palla**, ognuno nella propria metà (anche vicini al cerchio), senza toccare la palla e senza mani addosso, per **3 s** (attesa regolabile) → **3, 2, 1, GO!** nel riquadro del risultato → fischio con il "GO!" → si gioca.
- Gol: il tempo si ferma, GOOOOOAL. Si rimette tutto in posizione iniziale e si riparte nello stesso modo (3 s → 3, 2, 1 → fischio).
- Fine tempo: tre fischi e VICTORY, che resta.
- Lo stato in fondo al pannello dice cosa manca ("manca: palla al centro, robot B nella sua metà"). `Spazio` o "3‑2‑1 adesso" fanno partire subito il conto alla rovescia.
- Il fischio funziona solo dopo un clic o un tasto sulla pagina (regola di Chrome).

## Durante la performance

| Tasto | Azione |
|---|---|
| Spazio | 3‑2‑1 subito · pausa · a fine partita: nuova partita |
| C / I | pannello |
| R / Shift+R | reset partita / reset anche del totale |
| 1 · 2 · 3 · E | test: gol A · gol B · autogol di B · fine |
| V | voce del commentatore |
| → / ← | finale: statistica successiva / precedente |
| Invio | finale: salta alla stretta di mano (la partita nuova parte solo con la stretta vera, niente riserva) |

## Cosa guida cosa

- **Palla x** (sinistra → destra) → slider "Weight" e peso dello specimen Aa–Zz. I testi display grandi sono fissi (peso 135, `CONFIG.weights`).
- **Palla y** (alto → basso) → spaziatura da −160 a +40 /1000 em (box "VA"; `CONFIG.tracking`).
- **Specimen**: Aa → Zz e poi numeri e caratteri speciali (&@ ?! #% $€ () {} 01 §¶ ©® ßæ Øø ¿¡), una coppia ogni 1,2 s (`CONFIG.specStep`), con nodi, maniglie, linee metriche (Cap height, X-height, Baseline, Descender; in Autoscape l'ascendente coincide con le maiuscole) e griglia verticale (avanzamento e bordi di ogni carattere).
- **Gol**: il risultato esce a destra, le lettere di **GOOOOOAL** compaiono una dopo l'altra da sinistra a destra con un rimbalzo, saltano a onda con il peso che cambia, poi escono a destra e il nuovo risultato entra da sinistra; minuto del gol sotto Player A/B. Stessa animazione per 3‑2‑1‑GO!.
- **Fine tempo**: VICTORY! → PLAYER X → WINS! → 2 : 1 con la stessa animazione, in ciclo; il totale partite (piccolo, sotto il risultato) si aggiorna.
- **Possesso al tocco**: la palla è di un robot quando **tocca la sua sagoma** (non il tag): bordo della palla a meno di 1 cm ("tocco entro"). Dopo l'ultimo tocco il robot tiene il possesso ancora 0,6 s ("tiene"), così una serie di spinte vale come un solo possesso. Grafico: linea alta = A, bassa = B, centro = palla libera.
- **Hot zones**: mappa di calore intensa (un passaggio lascia già una scia piena, tarata su ~90 s; `CONFIG.heatTau`). Per 4 s dopo un tocco si vede quella di chi ha toccato, poi A e B si alternano ogni 5 s.
- **Run**: per A e B **AVG speed** (velocità media in cm/s: distanza percorsa ÷ tempo di gioco effettivo, contando anche i momenti da fermo; le pause dopo i gol, i replay e la pausa non contano), **Wall hits** (quante volte il robot ha sbattuto contro il bordo del campo; strusciare lungo il bordo conta una volta, la porta non è bordo) e **Distance** (distanza totale percorsa in cm). Tutto conta **solo quando il robot è telecomandato e si gioca**: non conta se c'è una mano sul robot, se il robot viene sollevato o scompare e ricompare altrove, né i salti impossibili; il tremolio sotto 0,6 cm non si somma.
- **Ball tracker**: scia della palla. **Rotazione**: angolo dei robot, 0° = nord.
- **Movements**: campo quadrato (come quello vero) al centro della sezione, senza deformazioni.
- **Banda bianca a schermo pieno**: nei momenti chiave il riquadro del risultato si allarga fino ai margini arancioni e copre tutto, con un movimento meccanico e preciso (`CONFIG.stage`). Succede al 3‑2‑1 (si richiude con "GO!") e al gol (GOOOOOAL, sotto il giocatore e il minuto). Il movimento è un'animazione del browser (Web Animation sul compositore): resta fluido anche mentre il tracking della camera lavora.
- **Prova delle schede a tutto poster**: pannello (`I`) → Visualizzazione → "Ball possession adesso", "Hot zones adesso", "Run adesso", "Ball tracker adesso", "Final score adesso", "Specimen adesso": la scheda si apre subito dal suo riquadro con i dati della partita in corso, resta 5 s e torna al suo posto. Mentre si apre e si chiude il contenuto si trasforma dalla versione del poster a quella grande (e ritorno), animato dal browser come il riquadro bianco: resta fluido anche con la camera accesa; nel Ball tracker, a scheda aperta, la palla riparte dal centro e ridisegna tutto il suo percorso.
- **Finale** (`CONFIG.finale`): VICTORY! → PLAYER X → WINS! → risultato, una volta; poi il riassunto: possesso palla, hot zones, Run, Ball tracker, gol con i minuti, risultato finale. Ogni statistica si ingrandisce dal riquadro in cui vive, resta circa 5 s e torna al suo posto. Alla fine "Shake hands for the next match": quando i due giocatori si stringono la mano sotto la camera (due mani vere, viste dalla camera con MediaPipe, che arrivano da lati opposti e si stringono per circa 0,4 s, `CONFIG.handshake`; Spazio, Invio e "Avvia partita" non la saltano; senza stretta la schermata resta) la banda si richiude, il risultato grande torna 0 : 0 e quello piccolo (partite vinte) resta aggiornato. Una barra nera in fondo mostra l'avanzamento della stretta; nel pannello lo stato dice cosa vede la camera. Anche in simulazione serve la stretta vera davanti alla camera (emergenza: R).
- **Commentator**: le frasi restano in ordine cronologico nell'area da "LL Autoscape" a "Zürich (CH)"; quando l'area è piena il testo sale e la riga più vecchia sparisce in dissolvenza.

## Commentatore

Di default è **locale**: circa 130 frasi, scelte senza ripetere quelle dette di recente, nessuna connessione.

**Lingua** (pannello → Commentatore → "Lingua delle frasi"): *English* (predefinita) o *Italiano*. Cambia solo le frasi del commentatore e la voce; tutte le scritte del poster restano in inglese. In italiano: frasi locali tradotte, AI che risponde in italiano, voce del browser italiana, ElevenLabs con la stessa voce in italiano. Kokoro parla solo inglese: con l'italiano parla la voce del browser.

**Claude API** (frasi sempre nuove, che interpretano il gioco):
1. Crea un account su platform.claude.com, aggiungi un po' di credito (Billing) e crea una chiave in Settings → API keys.
2. Pannello → Commentatore → Modalità "Claude API (Anthropic)", incolla la chiave; il modello è già impostato (`claude-haiku-5-5`, il più veloce). Premi **Prova AI**: deve comparire "ok · … ms" e una frase; altrimenti l'errore esatto (401 = chiave sbagliata, 400 con "credit" = credito finito…).
3. A ogni evento l'AI riceve la cronaca degli ultimi 20 secondi, la situazione (dove va la palla, chi è vicino, chi attacca, possesso, distanze, gol, tempo) e le ultime 14 frasi già dette con l'ordine di non ripeterle. Se non risponde entro 3,5 s parla il commentatore locale. Costo indicativo: meno di un centesimo a partita.
La chiave resta salvata solo in questo browser: non pubblicare la pagina online con la chiave dentro.

**Groq** (gratis, con chiave): account su console.groq.com senza carta di credito → API Keys → Modalità "Groq", incolla la chiave → **Prova AI**. Modello predefinito `openai/gpt-oss-20b` ("Modelli" mostra gli altri; `llama-3.1-8b-instant` è stato spento da Groq il 16 agosto 2026). Il piano gratuito concede circa 30 richieste e 8 000 token al minuto e 1 000 richieste al giorno: il poster li conta e, se sta per superarli (o dopo un errore 429), fa parlare il commentatore locale finché si libera spazio. Con Groq il messaggio all'AI è più corto (ultimi 10 s, 6 frasi da non ripetere) e la frase di riempimento arriva ogni 8 s.

**Ollama** (gratis, offline sul Mac): installa l'app da ollama.com, poi nel Terminale scarica un modello piccolo e multilingue (3–4 miliardi di parametri) con `ollama pull …`. Modalità "Ollama": l'indirizzo è già `http://localhost:11434`; "Modelli" elenca quelli installati (campo vuoto = il primo). Il modello viene caricato in memoria all'apertura della pagina e prima del calcio d'inizio; "Prova AI" la prima volta può metterci qualche secondo.

Ogni modalità ricorda la sua chiave e il suo modello.

**Voce** (tasto `V` o casella "voce"):
- *Browser*: gratis e offline; il poster sceglie da solo la voce inglese più naturale del computer (su Mac conviene scaricare in Impostazioni di Sistema → Accessibilità → Contenuti letti ad alta voce una voce inglese "Premium" o "Avanzata", poi sceglierla in "Voce browser").
- *Kokoro*: voce neurale gratuita che gira nel browser, senza internet, **solo inglese** (voci britanniche George, Fable, Daniel, Lewis, Emma). Una volta sola: doppio clic su `libs/kokoro/scarica-modello.command` (scarica il modello, circa 90 MB). Se non lo fai, la prima volta il poster lo prende da internet e Chrome lo ricorda. "Carica Kokoro" lo prepara subito (circa 10 s); la riga sotto dice "pronto … (modello locale)" e, dopo "Prova voce", "audio pronto in … ms". Gira in un processo separato: il poster non rallenta. Mentre prepara una frase, le frasi normali restano solo scritte.
- *ElevenLabs*: molto più naturale. Account gratuito su elevenlabs.io → profilo → API keys → chiave con il permesso Text to Speech (e Voices per "Carica voci"). Piano gratuito: 10 000 crediti al mese, circa 300 frasi con il modello Flash. Se finiscono i crediti o manca internet, parla la voce del browser.

## Audio (pannello → "Mixer audio")

Cinque cursori: Generale, Fischietto, Voce telecronaca, Tifosi, Sottofondo stadio. I tifosi sono **registrazioni vere di stadio**
(cartella `audio/tifosi/`, fonti in `audio/tifosi/FONTI.md`): esplosione al gol con fischi di festa e coro, pubblico che sale con la palla
vicina alla porta e "ooooh" se l'occasione sfuma, buu all'autogol, applausi al calcio d'inizio e al fischio finale, cori durante il gioco.
Il sottofondo è il brusio dello stadio (più calmo prima della partita e nel finale). Tutto si abbassa un po' quando parla il telecronista.
Pulsanti "Prova tifosi": Gol, Occasione, Autogol, Coro, Fine. Serve il server locale (da `file://` i file non si caricano: resta un boato sintetico).

## Personalizzare

Tutto in cima allo script di `index.html`, nell'oggetto `CONFIG`: percorsi dei font, range della spaziatura, geometria delle porte, durata dell'animazione del gol, testi della microtipografia.

## Sistema di spaziature

Tutto il poster usa solo questi valori (in cima allo script di `index.html`):

| Nome | Valore | Uso |
|---|---|---|
| M | 28 | margine esterno |
| GUT | 16 | spazio tra due moduli, in orizzontale e in verticale |
| LBL | 8 | tra un'etichetta e il suo box |
| PS | 11 | margine interno dei box piccoli, uguale sui 4 lati |
| PL | 22 | margine interno dei pannelli grandi (specimen, risultato) |

Nelle barre nere il testo ha il margine sinistro uguale a quello sopra/sotto. Le posizioni verticali sono calcolate in `computeLayout()` sull'altezza reale delle maiuscole del font.
