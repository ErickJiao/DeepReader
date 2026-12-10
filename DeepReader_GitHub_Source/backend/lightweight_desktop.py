"""Windows WebView2 shell; runs the existing ASGI backend in-process."""
import ctypes
import io
import os
from pathlib import Path
import secrets
import socket
import sys
import threading
import time
import traceback
import urllib.request

from desktop_server import DesktopGuard, create_desktop_app
from starlette.responses import JSONResponse


class LightweightGuard(DesktopGuard):
    """Public immutable UI assets; all data/API routes retain session authorization."""
    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await super().__call__(scope, receive, send)
        headers = dict(scope.get('headers', []))
        if (headers.get(b'host') != self.origin.removeprefix(b'http://')
                or headers.get(b'origin', self.origin) != self.origin
                or headers.get(b'sec-fetch-site') == b'cross-site'):
            return await JSONResponse({'detail': 'Invalid desktop origin.'}, status_code=403)(scope, receive, send)
        async def secured_send(message):
            if message['type'] == 'http.response.start':
                message = dict(message)
                message['headers'] = list(message.get('headers', [])) + [
                    (b'content-security-policy', b"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"),
                    (b'referrer-policy', b'no-referrer'), (b'x-content-type-options', b'nosniff'),
                    (b'cross-origin-resource-policy', b'same-origin')]
            await send(message)
        if scope['method'] in ('GET', 'HEAD') and scope['path'].startswith('/app/'):
            return await self.app(scope, receive, secured_send)
        return await super().__call__(scope, receive, secured_send)


def make_application(static_dir, token, origin):
    guarded = create_desktop_app(static_dir, token, origin)
    return LightweightGuard(guarded.app, token, origin)


def run_window():
    import uvicorn
    import webview
    from pypdf import PdfReader, PdfWriter
    profile = Path(os.environ['APPDATA']) / 'DeepReader'
    data = profile / 'data'
    data.mkdir(parents=True, exist_ok=True)
    os.environ['DEEPREADER_DATA_DIR'] = str(data)
    static = Path(getattr(sys, '_MEIPASS', Path(__file__).resolve().parent.parent / 'desktop' / 'light-build')) / 'frontend'
    if not (static / 'index.html').is_file():
        raise RuntimeError('Frontend build missing. Rebuild DeepReader.')
    token = secrets.token_hex(32)
    port = 18765
    origin = f'http://127.0.0.1:{port}'
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            listener.bind(('127.0.0.1', port))
        except OSError as exc:
            raise RuntimeError('Another DeepReader instance or service is using port 18765. Close it and try again.') from exc
        listener.listen(128)
        server = uvicorn.Server(uvicorn.Config(make_application(static, token, origin), host='127.0.0.1', port=port, access_log=False, log_config=None, timeout_graceful_shutdown=3, ws='none'))
        thread = threading.Thread(target=lambda: server.run(sockets=[listener]), daemon=True)
        thread.start()
        try:
            for _ in range(120):
                if not thread.is_alive():
                    raise RuntimeError('Backend stopped during startup.')
                try:
                    req = urllib.request.Request(origin + '/health', headers={'X-DeepReader-Token': token})
                    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=.5) as response:
                        if response.status == 200:
                            break
                except OSError:
                    time.sleep(.25)
            else:
                raise RuntimeError('Backend startup timed out.')
            webview.settings['ALLOW_DOWNLOADS'] = True
            webview.settings['OPEN_EXTERNAL_LINKS_IN_BROWSER'] = False
            webview.create_window('DeepReader', origin + '/app/#dr-session=' + token, width=1450, height=950, min_size=(850, 600))
            webview.start(gui='edgechromium', debug=False, private_mode=False, storage_path=str(profile / 'webview2'))
        finally:
            server.should_exit = True
            thread.join(timeout=6)


def self_test():
    from pypdf import PdfReader, PdfWriter
    import uvicorn, webview, keyring, httpx
    buf = io.BytesIO()
    writer = PdfWriter(); writer.add_blank_page(width=100, height=100); writer.write(buf)
    buf.seek(0)
    assert len(PdfReader(buf).pages) == 1


def main():
    profile = Path(os.environ.get('APPDATA', str(Path.home()))) / 'DeepReader'
    profile.mkdir(parents=True, exist_ok=True)
    if '--self-test' in sys.argv:
        with (profile / 'lightweight-build-test.log').open('w', encoding='utf-8') as log:
            sys.stdout = sys.stderr = log
            try:
                self_test()
                print('Packaged dependencies and PDF parsing OK.')
            except Exception:
                traceback.print_exc(file=log)
                raise SystemExit(1)
        return
    log_path = profile / 'lightweight.log'
    with log_path.open('w', encoding='utf-8', buffering=1) as log:
        sys.stdout = sys.stderr = log
        try:
            run_window()
        except Exception:
            traceback.print_exc(file=log)
            if sys.platform == 'win32':
                ctypes.windll.user32.MessageBoxW(None, f'DeepReader could not start. Close other instances and ensure Microsoft Edge WebView2 Runtime is installed.\n\nLog: {log_path}', 'DeepReader', 0x10)
            raise SystemExit(1)


if __name__ == '__main__':
    main()
