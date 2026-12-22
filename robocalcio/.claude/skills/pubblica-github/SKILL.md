---
name: pubblica-github
description: Pubblica le modifiche di robocalcio su GitHub (commit + push nella repository Claudio-Ceppi/creativecoding) e aggiorna il sito online su GitHub Pages. Solo quando l'utente scrive /pubblica-github.
disable-model-invocation: true
---

# /pubblica-github

Pubblica il poster Robo Calcio: commit e push della cartella `robocalcio/` nella repository
`Claudio-Ceppi/creativecoding` (ramo `main`). GitHub Pages ricostruisce il sito da `main`:
il poster online è https://claudio-ceppi.github.io/creativecoding/robocalcio/

Scrivere `/pubblica-github` è già il permesso di fare commit e push: non chiedere conferma,
tranne nei casi indicati sotto. Rispondi in italiano. Argomenti facoltativi: $ARGUMENTS
(se ci sono, usali come messaggio del commit).

## Passi

1. **Dove siamo**: `git rev-parse --show-toplevel` dalla cartella del progetto deve dare
   `.../github/creativecoding`, e `git remote get-url origin` deve essere
   `https://github.com/Claudio-Ceppi/creativecoding.git`. Se no, fermati e dillo.
2. **Cosa è cambiato**: `git status --porcelain` e `git diff --stat`.
   - Nessuna modifica in `robocalcio/` → dillo e fermati (niente commit vuoti).
   - Modifiche anche **fuori** da `robocalcio/` (Landingpage, controller, README…) → elencale
     e chiedi se vanno pubblicate anche quelle. Di base si pubblica solo `robocalcio/`.
3. **Controlli prima di pubblicare** (la repository è pubblica):
   - chiavi API scritte nei file nuovi o modificati (`gsk_…`, `sk-ant-…`, `xai-…`, `sk_…` di ElevenLabs,
     `AIza…`): se ce n'è una, fermati e chiedi. Le chiavi devono stare solo nel pannello
     (`localStorage`), mai nel codice;
   - file oltre 100 MB: GitHub li rifiuta, fermati (es. il modello Kokoro `onnx/model_quantized.onnx`);
     oltre 50 MB: avvisa;
   - file `.md` con `{{` o `{%`: GitHub Pages (Jekyll) li interpreta e la pubblicazione del sito
     può fallire; avvisa e proponi di metterli tra `{% raw %}` / `{% endraw %}` o di aggiungere `.nojekyll`.
4. **Aggiorna dalla rete**: `git pull --rebase --autostash` (il compagno può aver pubblicato
   qualcosa). In caso di conflitto fermati e spiega quali file sono in conflitto.
5. **Commit**: `git add -A robocalcio` (più le altre cartelle se approvate al passo 2).
   Messaggio in italiano, una riga corta come gli altri della repo (es. "Robocalcio: palla
   riconosciuta anche in ombra"), che dica cosa cambia per chi usa il poster, non i nomi
   delle funzioni. Il commit termina con la riga di attribuzione indicata dal sistema
   (`Co-Authored-By: …`), se presente.
6. **Push**: `git push origin main`.
7. **Sito online**: controlla la pubblicazione di GitHub Pages ogni ~15 s per al massimo 3 minuti con
   `gh api repos/Claudio-Ceppi/creativecoding/pages/builds/latest --jq '.status + " " + .commit + " " + (.error.message // "")'`
   finché il commit è quello appena fatto e lo stato è `built` (o `errored`: in quel caso riporta l'errore).
   Se `gh` non funziona, dillo e basta: il sito si aggiorna comunque da solo in 1–2 minuti.

## Alla fine dì all'utente

- il messaggio del commit e quanti file sono cambiati;
- il link: https://claudio-ceppi.github.io/creativecoding/robocalcio/
- di ricaricare la pagina con **Cmd+Shift+R** (Chrome tiene i file vecchi in cache);
- che le impostazioni del pannello online (chiavi, calibrazione, ID dei tag) sono separate da quelle
  di localhost: vanno rimesse una volta sul sito.
