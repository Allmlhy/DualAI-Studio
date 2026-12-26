"""Start DualAI Studio on this computer only."""
import argparse
import os
from pathlib import Path
import subprocess
import webbrowser

from studio.server import LocalServer
from studio.service import Studio

ROOT = Path(__file__).resolve().parent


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
