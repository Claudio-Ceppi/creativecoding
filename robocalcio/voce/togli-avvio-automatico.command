#!/bin/bash
# Robo Calcio: toglie l'aiutante della voce (la voce ZONOS3 non si accende più da sola; resta avvia-robocalcio.command).
curl -s -m 5 -X POST http://127.0.0.1:1918/spegni >/dev/null 2>&1 || true
launchctl bootout "gui/$(id -u)/ch.robocalcio.voce" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/ch.robocalcio.voce.plist" "$HOME/robocalcio-voce/aiutante-voce.py"
echo "Aiutante della voce tolto."
