"""Loopback-only HTTP adapter for the packaged React client."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
import traceback

from .service import Conflict, Invalid

TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".webp": "image/webp",
}


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def __init__(self, port, studio, root):
        self.studio = studio
        self.root = root.resolve()
        super().__init__(("127.0.0.1", port), Handler)
        self.host = f"127.0.0.1:{self.server_port}"
        self.url = f"http://{self.host}"


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def log_message(self, *args):
        pass

    def reply(self, code, content, kind="application/json; charset=utf-8"):
        if not isinstance(content, bytes):
            content = json.dumps(content, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
        )
        self.end_headers()
        self.wfile.write(content)

    def read_body(self):
        if self.headers.get_content_type() != "application/json" or "Transfer-Encoding" in self.headers:
            raise Invalid("需要 JSON 请求")
        size = self.headers.get("Content-Length", "")
        if not size.isdecimal() or len(size) > 5 or not 0 < int(size) <= 32768:
            raise Invalid("请求长度异常")
        try:
            body = json.loads(self.rfile.read(int(size)).decode("utf-8"))
            json.dumps(body, ensure_ascii=False, allow_nan=False).encode("utf-8")
            return body
        except (ValueError, RecursionError):
            raise Invalid("JSON 格式无效") from None

    def dispatch(self):
        path, _, query = self.path.partition("?")
        post = self.command == "POST"
        api = path.startswith("/api/")
        if (
            self.headers.get("Host") != self.server.host
            or self.headers.get("Origin", "" if post else self.server.url) != self.server.url
            or (api and self.headers.get("X-Studio") != "1")
        ):
            return self.reply(403, {"error": "拒绝跨站访问"})
        if not post and path == "/api/health":
            return self.reply(200, {"app": "DualAI Studio"})
        if not post and path == "/api/state":
            return self.reply(200, self.server.studio.state(refresh=query == "refresh=1"))
        if not post and path == "/api/quotas":
            return self.reply(200, self.server.studio.quotas.get(refresh=query == "refresh=1"))
        if post and path == "/api/projects":
            return self.reply(201, self.server.studio.create_project(self.read_body()))
        if post and path == "/api/tasks":
            return self.reply(201, self.server.studio.submit(self.read_body()))
        if not post and not api:
            name = "index.html" if path == "/" else path.lstrip("/")
            if ":" not in name and "\\" not in name and ".." not in name:
                asset = (self.server.root / name).resolve()
                if asset.is_relative_to(self.server.root) and asset.suffix in TYPES and asset.is_file():
                    return self.reply(200, asset.read_bytes(), TYPES[asset.suffix])
        self.reply(404, {"error": "资源不存在"})

    def do_GET(self):
        try:
            self.dispatch()
        except Invalid as exc:
            self.reply(400, {"error": str(exc)})
        except Conflict as exc:
            self.reply(409, {"error": str(exc)})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        except Exception:
            traceback.print_exc(file=sys.stderr)
            self.reply(500, {"error": "本机服务异常，请检查控制台并核对 Orca 中的任务"})

    do_POST = do_GET
