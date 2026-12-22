#!/bin/bash
# Scarica il modello Kokoro (circa 90 MB) da Hugging Face in libs/kokoro/model/,
# così la voce Kokoro funziona anche senza internet.
# Su Mac: doppio clic su questo file (se macOS lo blocca: clic destro → Apri).
# Oppure nel Terminale:  bash libs/kokoro/scarica-modello.command
set -e
cd "$(dirname "$0")"
BASE="https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main"
mkdir -p model/onnx model/voices
for f in config.json tokenizer.json tokenizer_config.json; do
  echo "→ $f"; curl -fL --retry 3 -o "model/$f" "$BASE/$f"
done
echo "→ onnx/model_quantized.onnx (circa 90 MB)"
curl -fL --retry 3 -C - -o model/onnx/model_quantized.onnx "$BASE/onnx/model_quantized.onnx"
for v in bm_george bm_fable bm_daniel bm_lewis bf_emma; do
  [ -s "model/voices/$v.bin" ] || { echo "→ voce $v"; curl -fL --retry 3 -o "model/voices/$v.bin" "$BASE/voices/$v.bin"; }
done
echo
echo "Fatto. Ricarica il poster: nel pannello (tasto C) la riga Kokoro deve dire \"pronto … (modello locale)\"."
