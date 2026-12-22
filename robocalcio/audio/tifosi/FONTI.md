# Tifosi — fonti audio

Tutte le registrazioni vengono da [Freesound](https://freesound.org) con licenza **CC0 1.0** (pubblico dominio:
uso libero anche in pubblico, nessun obbligo di citazione — le citiamo comunque). Scaricate il 12/11/2026 (anteprime HQ),
tagliate, pareggiate di volume (−14 dBFS sulle parti forti, sottofondi −20) e convertite in mp3 160 kbit/s 48 kHz con `prepara.py`.

| File | Fonte | Autore | Registrazione |
|---|---|---|---|
| ambiente (loop 50 s) | [829454](https://freesound.org/people/itmightgetloud/sounds/829454/) | itmightgetloud (Philipp Feit) | Millerntor Stadium, FC St. Pauli — General Ambience |
| attesa (loop 50 s) | [829456](https://freesound.org/people/itmightgetloud/sounds/829456/) | itmightgetloud | Millerntor — Mood Waves (parte calma) |
| applausi-2 | [829456](https://freesound.org/people/itmightgetloud/sounds/829456/) | itmightgetloud | Millerntor — Mood Waves (parte forte) |
| gol-1 … gol-4 | [829455](https://freesound.org/people/itmightgetloud/sounds/829455/) | itmightgetloud | Millerntor — Crowd Reaction Goal |
| gol-5 | [528799](https://freesound.org/people/D.jones/sounds/528799/) | D.jones | Football Crowd — Reaction To Goal |
| gol-6 | [241630](https://freesound.org/people/felix.blume/sounds/241630/) | felix.blume | Città del Messico, Zócalo: "goooool", Messico‑Olanda, Mondiali 2014 |
| eccitazione-1 … 6 | [829453](https://freesound.org/people/itmightgetloud/sounds/829453/) | itmightgetloud | Millerntor — Crowd Reaction Excited |
| occasione-1 … 6 | [829452](https://freesound.org/people/itmightgetloud/sounds/829452/) | itmightgetloud | Millerntor — Crowd Reaction Chance Missed |
| festa-1, buu-2, applausi-1 | [675058](https://freesound.org/people/craigsmith/sounds/675058/) | craigsmith | Large group of men cheer, clap and whistle; then boo; then cheer |
| buu-1 | [480745](https://freesound.org/people/craigsmith/sounds/480745/) | craigsmith | Chorus of Boos |
| buu-3 | [480690](https://freesound.org/people/craigsmith/sounds/480690/) | craigsmith | Booing, Laughter, Whistles, Applause |
| coro-1, coro-4 | [500250](https://freesound.org/people/felix.blume/sounds/500250/) | felix.blume | Tifosi che cantano con i tamburi in un piccolo stadio del Cile |
| coro-2 | [733614](https://freesound.org/people/AxelTheCocker02/sounds/733614/) | AxelTheCocker02 | Stadium crowd sing (cori dell'Inter) |
| coro-3, coro-5 | [99496](https://freesound.org/people/Julien_Matthey/sounds/99496/) | Julien_Matthey | Soccer supporters in the street (tifosi che cantano) |
| coro-6 | [778101](https://freesound.org/people/YannSauvin/sounds/778101/) | YannSauvin | Napoli, festa per lo scudetto 2023 |

I cori sono scelti misurando quanto sono **cantati** (note tenute = picchi nello spettro 120–1500 Hz) e **ritmati**
(battimani, tamburi, sillabe scandite = periodicità dell'inviluppo tra 0,25 e 1,5 s): tutti hanno tonalità ≥ 0,9 o ritmo ≥ 0,3;
le prime scelte (Brighton, San Siro, Italia‑Germania: 0,45 / 0,14) erano folla, non cori, e sono state tolte.

Per cambiare un suono: sostituire il file mp3 con lo stesso nome (o aggiungerne uno e scriverlo in `CONFIG.crowd.files` in index.html).
I sottofondi devono durare esattamente `CONFIG.crowd.loopLen` (50 s) e avere inizio e fine raccordati.
