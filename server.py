"""Local web UI and same-origin proxy for the HR service API."""

import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
API_URL = os.environ.get("HR_API_URL", "http://127.0.0.1:8080").rstrip("/")
PORT = int(os.environ.get("WEBSITE_PORT", "4173"))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if self.path.startswith("/api/"):
            self.proxy()
        else:
            super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            self.proxy()
        else:
            self.send_error(405, "Method not allowed")

    def proxy(self):
        path = urlsplit(self.path).path[4:]
        if not path.startswith("/") or ".." in path.split("/"):
            self.send_error(400, "Invalid API path")
            return

        body = None
        if self.command == "POST":
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self.send_error(400, "Invalid Content-Length")
                return
            if length < 0 or length > 1_000_000:
                self.send_error(413, "Request body too large")
                return
            body = self.rfile.read(length)

        headers = {}
        for name in ("X-Role", "X-Company-Id", "Content-Type"):
            value = self.headers.get(name)
            if value:
                headers[name] = value
        request = Request(API_URL + path, data=body, headers=headers, method=self.command)
        try:
            response = urlopen(request, timeout=15)
        except HTTPError as error:
            response = error
        except (URLError, TimeoutError, OSError) as error:
            reason = getattr(error, "reason", error)
            self.send_json_error(502, "Сервис недоступен: " + str(reason))
            return

        with response:
            data = response.read()
            self.send_response(response.status)
            self.send_header("Content-Type", response.headers.get("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    def send_json_error(self, status, message):
        import json

        data = json.dumps({"error": "UPSTREAM_ERROR", "message": message, "details": []},
                          ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"HR website: http://127.0.0.1:{PORT}")
    print(f"API backend: {API_URL}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
