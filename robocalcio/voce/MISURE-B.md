# Tappa B: misure della voce ZONOS3 (23/12/2026, MacBook Pro M4 Pro 24 GB)

Streaming PCM float32, 5 frasi brevi (3 Jett en_us, 2 Lorenzo it), 3 giri ciascuna.
"Primo suono" = primo campione sopra 0,02 di ampiezza, contando che il silenzio prima va suonato.
Durata delle frasi ~3 s. Nei due casi la visual era aperta in Firefox con la camera accesa (UVCAssistant attivo).

| Caso | Silenzio iniziale | Primo suono mediana / max | Frase pronta mediana / max |
|---|---|---|---|
| a) voce da sola | predefinito (3 frame) | 306 / 348 ms | 345 / 419 ms |
| a) voce da sola | `silence_prefill_frames: 0` | 69 / 143 ms | 341 / 405 ms |
| b) voce + Gemma che scrive senza pause | predefinito | 384 / 429 ms | 763 / 906 ms |
| b) voce + Gemma che scrive senza pause | `silence_prefill_frames: 0` | 147 / 175 ms | 738 / 881 ms |

Gemma `gemma4:12b-mlx` (Ollama, `think:false`, max 40 token, una richiesta alla volta per 75 s, mentre la voce generava):
151 frasi, totale mediana 434 ms, p90 607 ms, max 808 ms; la **prima** 6,4 s (caricamento del modello: va caricato prima della partita).

Mac durante b) (`memory_pressure`, `top`): memoria libera 73 % → 21–29 % con Gemma caricata; swap +1,3 GB al caricamento,
poi fermo; Firefox ~24–27 % CPU e WindowServer ~40–46 % come prima del carico; server voce ~2,4–2,7 GB e ~57 % CPU
mentre genera, Ollama ~8,5 GB. Dopo: Gemma scaricata (`keep_alive: 0`), voce spenta, memoria libera 32 %.

Senza silenzio iniziale l'inizio è pulito (primi 20 ms ≤ 0,05 di ampiezza, nessun clic).
File di prova: `voce/prove/` (16 bit 44,1 kHz, nessun campione al limite, picchi da −2 a −11 dBFS).

**Manca**: fotogrammi/s della visual e letture/s del tracking durante b) (righe `[prestazioni]` del tasto L).
