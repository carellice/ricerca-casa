"""Interfaccia: python app.py  ->  http://localhost:8765"""
import json
import os
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import bot

PORT = 8765


class H(BaseHTTPRequestHandler):
    def reply(self, code, body, ctype="application/json"):
        data = body.encode() if isinstance(body, str) else body
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/":
            with open(os.path.join(bot.DIR, "index.html"), "rb") as f:
                self.reply(200, f.read(), "text/html")
        elif self.path == "/api/data":
            self.reply(200, json.dumps({"criteri": bot.load(bot.CRITERI, {}),
                                        "case": bot.load(bot.CASE, [])}, ensure_ascii=False))
        else:
            self.reply(404, "{}")

    def do_POST(self):
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            if self.path == "/api/criteri":
                if not isinstance(body.get("zone"), list) or not isinstance(body.get("budget_max"), int):
                    raise ValueError("criteri non validi")
                bot.save(bot.CRITERI, body)
            elif self.path == "/api/stato":
                if not bot.set_stato(body["id"], body["stato"]):
                    raise ValueError("casa non trovata")
            else:
                return self.reply(404, "{}")
            self.reply(200, "{}")
        except (ValueError, KeyError) as e:
            self.reply(400, json.dumps({"errore": str(e)}))

    def log_message(self, *a):
        pass


def poll_telegram():
    # legge i bottoni Telegram mentre l'interfaccia e' aperta
    while True:
        try:
            bot.sync()
        except Exception as e:
            print("sync Telegram:", e)
        time.sleep(20)


if __name__ == "__main__":
    threading.Thread(target=poll_telegram, daemon=True).start()
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    print("Interfaccia su http://localhost:%d  (Ctrl+C per chiudere)" % PORT)
    if "--no-browser" not in sys.argv:
        webbrowser.open("http://localhost:%d" % PORT)
    srv.serve_forever()
