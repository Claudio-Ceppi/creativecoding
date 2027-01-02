# Voce ZONOS3-Mini: versioni installate (tappa B, 23/12/2026)

Installata in `~/robocalcio-voce/ZONOS3-Mini/` (fuori dal repository della visual). Niente di questo entra nel repository.

## Codice

| | |
|---|---|
| Repository | https://github.com/Zyphra/ZONOS3-Mini (licenza MIT) |
| Commit | `77a3bafdeb2eb2b99d1c15d2bf3339b6062bfc74` (7/12/2026) |
| Sottomodulo `third_party/fusealign-multilingual` | `64d311875e55e797dafae2a7c3b0c1e45967459f` |
| Sottomodulo `third_party/zyphra-textnorm` | `bc3157c0e213bed7ee608c36c4e102f76994383b` (v0.3.2) |
| Sottomodulo `servers/ggml/ggml` | **non scaricato** (serve solo al server C++, non a quello MLX) |
| `uv.lock` SHA-256 | `0417dfdb2655832ab5b2c9f8346c0dab31a3bdbb407cef7b358e424e4ab45352` |
| Ambiente | `uv sync --locked --package zonos3-mlx --group phonemize` → `.venv` 1,2 GB |
| Strumenti | uv 0.14.0 (Homebrew), Python 3.12.16 (gestito da uv), mlx 0.32.4, torch 2.9.1 |

## Modello

Hugging Face `Zyphra/ZONOS3-Mini`, revisione `8843977b1f3340c2bd8d7082692809ad5189e33c` (18/12/2026),
scaricati in `servers/ggml/gguf/` **solo i 4 file necessari** (1,16 GB invece dei 9,9 GB di `gguf/*`).
Somme SHA-256 calcolate qui, identiche a quelle dichiarate da Hugging Face (`lfs.oid`):

| File | Byte | SHA-256 |
|---|---|---|
| `backbone-ptq.gguf` | 663 150 624 | `66fceb6d73a8c30bde80249e4112bb308380ab7f3384fa11c8e4048115e4ceec` |
| `zac-keep2.gguf` | 452 325 440 | `834e5b70b88294afc3c702a478487e0664dcc6b574c16fc6167d72444aabeafd` |
| `spk-encoder.gguf` | 45 385 728 | `9539f340b70be246005403b9c254732e180e85e0b3c57fb1973f0d6bc6c59bdc` |
| `steer.gguf` | 204 960 | `6e8e3f86e89a09801ce083b9286f43263ec696acfaff72e25aca537aa9efa90c` |

Non scaricati (servono a clonazione di voci e modifica del parlato, non a noi): `zac-encoder` 4,0 GB, `zac` 2,2 GB
(il server lo caricherebbe in memoria come secondo decoder), `ssl-teacher` 1,5 GB, `backbone-ptq-edit` 663 MB,
`edit/accents` 257 MB, `voices/` (le voci sono già nel repository, `assets/default_voices/`).

## Server

`servers/mlx/scripts/serve.sh`, solo su `127.0.0.1:1919`, avviato con `HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 UV_OFFLINE=1`
(non scarica niente). Avvio ~12 s, RAM ~2,4 GB. Log: `~/robocalcio-voce/server.log`.
Per avviarlo: `voce/avvia-voce.command`.

## Per togliere tutto

```bash
rm -rf ~/robocalcio-voce     # codice, ambiente Python, modello
uv cache clean               # copia dei pacchetti di uv (~1,2 GB in ~/.cache/uv)
brew uninstall uv
```

## Avvio automatico (aiutante della voce)

- `voce/aiutante-voce.py` copiato in `~/robocalcio-voce/aiutante-voce.py`, LaunchAgent `~/Library/LaunchAgents/ch.robocalcio.voce.plist`
  (`/usr/bin/python3 -I`, parte con il Mac, registro `~/robocalcio-voce/aiutante.log`). Installa / aggiorna: `voce/installa-avvio-automatico.command`.
- Toglierlo: `voce/togli-avvio-automatico.command` (spegne la voce, `launchctl bootout gui/$(id -u)/ch.robocalcio.voce`, cancella plist e copia).
