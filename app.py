"""Start DualAI Studio on this computer only."""
import argparse
from http.client import HTTPConnection, HTTPException
import os
from pathlib import Path
import subprocess
import webbrowser

from studio.server import LocalServer
from studio.service import Studio

ROOT = Path(__file__).resolve().parent


def studio_running(port):
    """Only reopen this app, never a different service occupying the port."""
    connection = HTTPConnection("127.0.0.1", port, timeout=1)
    try:
        connection.request("GET", "/api/health", headers={"X-Studio": "1"})
        response = connection.getresponse()
        return response.status == 200 and response.read(64) == b'{"app": "DualAI Studio"}'
    except (OSError, HTTPException):
        return False
    finally:
        connection.close()


def open_window(url):
    for prefix in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"):
        if prefix in os.environ:
            edge = Path(os.environ[prefix]) / "Microsoft/Edge/Application/msedge.exe"
            if edge.is_file():
                subprocess.Popen([str(edge), "--app=" + url, "--window-size=1440,940"])
                return
    webbrowser.open(url)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--port", type=int, default=43170)
    args = parser.parse_args()
    assets = ROOT / "web/dist"
    if not (assets / "index.html").is_file():
        raise SystemExit("Build the UI first: cd web && npm ci && npm run build")
    data = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local/share") / "DualAI-Studio"
    data.mkdir(parents=True, exist_ok=True)
    try:
        server = LocalServer(args.port, Studio(data / "history.sqlite3"), assets)
    except OSError as exc:
        if not args.no_browser and studio_running(args.port):
            open_window(f"http://127.0.0.1:{args.port}")
            return
        raise SystemExit(f"Cannot start Studio. Check port {args.port}. {exc}") from None
    with server:
        print(f"DualAI Studio  {server.url}    Ctrl+C to stop", flush=True)
        if not args.no_browser:
            open_window(server.url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
