#!/bin/bash
# Robo Calcio: avvia la voce ZONOS3 (server locale su 127.0.0.1:1919).
# Doppio clic nel Finder. Se il server è già acceso non fa niente.
# Per fermarlo: in questa finestra premi Ctrl+C (oppure chiudi la finestra).

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
DIR="$HOME/robocalcio-voce/ZONOS3-Mini"
URL="http://127.0.0.1:1919/v2/health"

if curl -s -m 2 "$URL" | grep -q '"ok"'; then
    echo "La voce ZONOS3 è già accesa (127.0.0.1:1919). Niente da fare."
    exit 0
fi
if [[ ! -x "$DIR/servers/mlx/scripts/serve.sh" ]]; then
    echo "Non trovo $DIR: la voce non è installata (vedi voce/VERSIONI.md)."
    exit 1
fi
if ! command -v uv >/dev/null; then
    echo "Manca uv (brew install uv)."
    exit 1
fi

echo "Avvio la voce ZONOS3 (circa 15 s)... Per fermarla: Ctrl+C o chiudi questa finestra."
cd "$DIR" || exit 1
# Offline: non scarica niente da internet. Solo 127.0.0.1: non raggiungibile dalla rete.
export HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 UV_OFFLINE=1
servers/mlx/scripts/serve.sh 2>&1 | tee "$HOME/robocalcio-voce/server.log"
