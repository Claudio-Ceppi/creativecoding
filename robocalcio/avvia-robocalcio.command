#!/bin/bash
# Autogoal: un doppio clic nel Finder accende tutto.
#   1. il server della visual (http://localhost:8000), se non è già acceso
#   2. la voce ZONOS3 (voce/avvia-voce.command, 127.0.0.1:1919), se non è già accesa
#   3. apre la visual nel browser, ma solo se il server della visual l'ha appena acceso lui (se era già acceso, la visual è già aperta)
# Per spegnere quello che ha acceso: chiudi questa finestra oppure premi Ctrl+C.
# Tutto resta sul Mac: i server ascoltano solo su 127.0.0.1, niente internet.

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
cd "$(dirname "$0")" || exit 1
POSTER_URL="http://localhost:8000/"
VOCE_URL="http://127.0.0.1:1919/v2/health"
POSTER_PID=""

if curl -s -m 2 -o /dev/null "http://127.0.0.1:8000/"; then
    echo "Server della visual già acceso: $POSTER_URL"
else
    echo "Accendo il server della visual: $POSTER_URL"
    python3 -m http.server 8000 --bind 127.0.0.1 >/dev/null 2>&1 &
    POSTER_PID=$!
    trap '[ -n "$POSTER_PID" ] && kill "$POSTER_PID" 2>/dev/null' EXIT
    # apre la visual appena la voce è pronta (al massimo dopo 60 s)
    ( for i in $(seq 1 60); do curl -s -m 1 "$VOCE_URL" | grep -q '"ok"' && break; sleep 1; done
      open "$POSTER_URL" ) &
fi

./voce/avvia-voce.command

# la voce era già accesa (avvia-voce.command esce subito): la finestra resta aperta per tenere acceso la visual
if [ -n "$POSTER_PID" ]; then
    echo "Visual accesa. Per spegnerla chiudi questa finestra o premi Ctrl+C."
    wait "$POSTER_PID"
fi
