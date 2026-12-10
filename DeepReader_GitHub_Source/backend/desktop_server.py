"""Production-only loopback server. The Electron session owns the authorization token."""
import hmac
import os
import socket
import sys
import threading
from pathlib import Path

from starlette.responses import JSONResponse
from starlette.staticfiles import StaticFiles


class DesktopGuard:
    def __init__(self, app, token, origin):
        self.app = app
        self.token = token.encode('ascii')
        self.origin = origin.encode('ascii')

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        headers = dict(scope.get('headers', []))
        if (not hmac.compare_digest(headers.get(b'x-deepreader-token', b''), self.token)
                or headers.get(b'host', b'') != self.origin.removeprefix(b'http://')
                or headers.get(b'origin', self.origin) != self.origin):
            return await JSONResponse({'detail': 'Desktop session authorization required.'}, status_code=403)(scope, receive, send)
        async def secured_send(message):
            if message['type'] == 'http.response.start':
                message = dict(message)
                message['headers'] = list(message.get('headers', [])) + [(b'x-content-type-options', b'nosniff'), (b'referrer-policy', b'no-referrer'), (b'x-frame-options', b'DENY')]
            await send(message)
        return await self.app(scope, receive, secured_send)


def create_desktop_app(static_dir, token, origin):
    if not token or len(token) < 32:
        raise RuntimeError('Missing desktop session token.')
    os.environ['DEEPREADER_DESKTOP_ORIGIN'] = origin
    from main import app
    app.mount('/app', StaticFiles(directory=static_dir, html=True), name='desktop-ui')
    return DesktopGuard(app, token, origin)


def run():
    import uvicorn
    token = os.environ.pop('DEEPREADER_SESSION_TOKEN', '')
    if not os.environ.get('DEEPREADER_DATA_DIR'):
        raise RuntimeError('Missing user data directory.')
    static_dir = Path(os.environ['DEEPREADER_STATIC_DIR'])
    if not (static_dir / 'index.html').is_file():
        raise RuntimeError('Frontend production build is missing.')
    port = int(os.environ.get('DEEPREADER_PORT', '18765'))
    origin = f'http://127.0.0.1:{port}'
    application = create_desktop_app(static_dir, token, origin)
    # Bind before announcing readiness; never connect to another process on a collision.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        listener.bind(('127.0.0.1', port))
        listener.listen(128)
        print('DEEPREADER_LISTENER_BOUND', flush=True)
        server = uvicorn.Server(uvicorn.Config(application, host='127.0.0.1', port=port,
            access_log=False, timeout_graceful_shutdown=3, ws='none'))
        def monitor_parent():
            # Electron keeps the pipe open for its lifetime. A crash closes it too.
            try:
                while sys.stdin.buffer.read(1):
                    pass
            finally:
                server.should_exit = True
        threading.Thread(target=monitor_parent, daemon=True).start()
        server.run(sockets=[listener])


if __name__ == '__main__':
    run()
