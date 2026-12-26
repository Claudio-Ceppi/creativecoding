#!/bin/bash
# Robo Calcio: installa (o aggiorna) l'aiutante che accende da solo la voce ZONOS3 quando si apre il poster.
# Copia voce/aiutante-voce.py in ~/robocalcio-voce/ (fuori da Documenti: macOS non lo blocca) e lo fa partire
# a ogni accensione del Mac (LaunchAgent ch.robocalcio.voce). Pesa pochi MB; la voce (~2,4 GB) si accende solo
# con il poster aperto e si spegne da sola 20 minuti dopo che il poster è stato chiuso.
# Per toglierlo: voce/togli-avvio-automatico.command

set -e
cd "$(dirname "$0")"
DEST="$HOME/robocalcio-voce"
PLIST="$HOME/Library/LaunchAgents/ch.robocalcio.voce.plist"
mkdir -p "$DEST" "$HOME/Library/LaunchAgents"
cp aiutante-voce.py "$DEST/aiutante-voce.py"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>ch.robocalcio.voce</string>
  <key>ProgramArguments</key>
  <array><string>/usr/bin/python3</string><string>-I</string><string>$DEST/aiutante-voce.py</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$DEST/aiutante.log</string>
  <key>StandardErrorPath</key><string>$DEST/aiutante.log</string>
</dict>
</plist>
EOF
launchctl bootout "gui/$(id -u)/ch.robocalcio.voce" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
sleep 1
if curl -s -m 2 http://127.0.0.1:1918/stato; then echo; echo "Aiutante della voce installato e acceso."; else echo "L'aiutante non risponde: guarda $DEST/aiutante.log"; fi
