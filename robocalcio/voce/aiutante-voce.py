#!/usr/bin/env python3
"""Robo Calcio · aiutante della voce ZONOS3 (solo libreria standard, Python 3.9+).

Parte da solo all'accensione del Mac (LaunchAgent ch.robocalcio.voce, vedi voce/VERSIONI.md) e pesa pochi MB.
Il poster, quando si apre (e poi ogni minuto), gli chiede POST /accendi: se la voce ZONOS3 è spenta la accende
(server su 127.0.0.1:1919, circa 10-15 s). Se per IDLE secondi nessun poster lo chiama, spegne la voce che ha acceso
lui (libera ~2,4 GB). Una voce accesa a mano (avvia-robocalcio.command) non la tocca.

Sicurezza: ascolta solo su 127.0.0.1:1918; i comandi da un browser sono accettati solo da pagine su localhost/127.0.0.1;
non esegue niente che arrivi dalla richiesta (accende sempre e solo lo stesso server). Offline: HF_HUB_OFFLINE ecc.

  GET  /stato    → {"voce": "accesa" | "in avvio" | "spenta"}
  POST /accendi  → accende se serve, tiene accesa per altri IDLE secondi
  POST /spegni   → spegne la voce accesa dall'aiutante
"""
import json
import os
import re
import signal
import subprocess
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST, PORT = "127.0.0.1", 1918
HOME = os.path.expanduser("~")
DIR = os.path.join(HOME, "robocalcio-voce", "ZONOS3-Mini")
LOG = os.path.join(HOME, "robocalcio-voce", "server.log")
HEALTH = "http://127.0.0.1:1919/v2/health"
IDLE = int(os.environ.get("ROBOCALCIO_IDLE", 20 * 60))
ALLOWED = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")

proc = None
last = time.time()
lock = threading.Lock()


def say(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def health():
    try:
        with urllib.request.urlopen(HEALTH, timeout=1.5) as r:
            return b'"ok"' in r.read()
    except Exception:
        return False


def mine_alive():
    return proc is not None and proc.poll() is None


def state():
    return "accesa" if health() else ("in avvio" if mine_alive() else "spenta")


def start():
    global proc
    with lock:
        if health():
            return "accesa"
        if mine_alive():
            return "in avvio"
        serve = os.path.join(DIR, "servers", "mlx", "scripts", "serve.sh")
        if not os.access(serve, os.X_OK):
            say("non trovo " + serve)
            return "spenta"
        env = dict(os.environ, HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", UV_OFFLINE="1",
                   PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin")
        log = open(LOG, "ab")
        proc = subprocess.Popen([serve], cwd=DIR, env=env, stdout=log, stderr=subprocess.STDOUT,
                                stdin=subprocess.DEVNULL, start_new_session=True)
        say("accendo la voce ZONOS3 (pid %d)" % proc.pid)
        return "in avvio"


def stop(why):
    global proc
    with lock:
        if mine_alive():
            say("spengo la voce ZONOS3: " + why)
            try:
                os.killpg(proc.pid, signal.SIGTERM)
                proc.wait(15)
            except Exception:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except Exception:
                    pass
        proc = None


def watchdog():
    while True:
        time.sleep(30)
        if mine_alive() and time.time() - last > IDLE:
            stop("nessun poster aperto da %s" % ("%d minuti" % (IDLE // 60) if IDLE >= 120 else "%d s" % IDLE))


class Handler(BaseHTTPRequestHandler):
    def send(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        origin = self.headers.get("Origin", "")
        if ALLOWED.match(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/stato":
            self.send(200, {"voce": state()})
        else:
            self.send(404, {"errore": "non trovato"})

    def do_POST(self):
        global last
        origin = self.headers.get("Origin")
        if origin is not None and not ALLOWED.match(origin):
            return self.send(403, {"errore": "solo pagine su localhost"})
        if self.path == "/accendi":
            last = time.time()
            self.send(200, {"voce": start()})
        elif self.path == "/spegni":
            stop("richiesta")
            self.send(200, {"voce": state()})
        else:
            self.send(404, {"errore": "non trovato"})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *a: (stop("aiutante chiuso"), os._exit(0)))
    threading.Thread(target=watchdog, daemon=True).start()
    say("aiutante della voce su http://%s:%d (spegne la voce dopo %d s senza poster)" % (HOST, PORT, IDLE))
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
