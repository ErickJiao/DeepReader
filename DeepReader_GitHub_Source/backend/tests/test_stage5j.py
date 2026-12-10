"""Desktop backend integration using a real child process, HTTP and a temporary data directory."""
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest

import httpx

BACKEND = Path(__file__).resolve().parents[1]
TOKEN = 'a' * 64


class DesktopIntegration(unittest.TestCase):
    def test_session_auth_static_persistence_and_shutdown(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            static = root / 'frontend'
            static.mkdir()
            (static / 'index.html').write_text('<html>DeepReader test fixture</html>', encoding='utf-8')
            (static / 'asset.js').write_text('console.log("test")', encoding='utf-8')
            data = root / 'userdata'
            with socket.socket() as s:
                s.bind(('127.0.0.1', 0))
                port = s.getsockname()[1]
            origin = f'http://127.0.0.1:{port}'
            env = dict(os.environ, DEEPREADER_DATA_DIR=str(data), DEEPREADER_STATIC_DIR=str(static), DEEPREADER_SESSION_TOKEN=TOKEN, DEEPREADER_PORT=str(port))
            headers = {'X-DeepReader-Token': TOKEN}

            def launch():
                return subprocess.Popen([sys.executable, str(BACKEND / 'desktop_server.py')], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)

            def wait_ready(process):
                for _ in range(100):
                    if process.poll() is not None:
                        self.fail(process.stdout.read().decode(errors='replace'))
                    try:
                        if httpx.get(origin + '/health', headers=headers, timeout=.2).status_code == 200:
                            return
                    except httpx.HTTPError:
                        pass
                    time.sleep(.05)
                self.fail('Backend failed to become ready')

            def stop(process):
                process.stdin.close()
                try:
                    process.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
                    self.fail('Backend did not stop after parent pipe closed')
                finally:
                    process.stdout.close()

            p = launch()
            try:
                wait_ready(p)
                with httpx.Client(base_url=origin, timeout=3, trust_env=False) as client:
                    self.assertEqual(client.get('/health').status_code, 403)
                    self.assertEqual(client.get('/app/', headers={'X-DeepReader-Token': 'invalid'}).status_code, 403)
                    self.assertEqual(client.get('/health', headers={**headers,'Origin':'https://example.org'}).status_code, 403)
                    self.assertEqual(client.get('/health', headers={**headers,'Host':'localhost:'+str(port)}).status_code, 403)
                    self.assertEqual(client.get('/app/', headers=headers).status_code, 200)
                    self.assertIn('DeepReader test fixture', client.get('/app/', headers=headers).text)
                    self.assertEqual(client.get('/app/asset.js', headers=headers).status_code, 200)
                    self.assertEqual(client.get('/ai/settings', headers=headers).status_code, 200)
                    result = client.post('/notes', headers={**headers,'Origin':origin}, json={'selectedText':'Desktop test','explanation':'Persistence fixture','sentence':'A test sentence'})
                    self.assertEqual(result.status_code, 201, result.text)
                    self.assertTrue((data / 'deep_reader.db').exists())
                    # A second process cannot take the already-owned port.
                    other = launch()
                    try:
                        other.wait(timeout=8)
                        self.assertNotEqual(other.returncode, 0)
                        self.assertNotIn(b'DEEPREADER_LISTENER_BOUND', other.stdout.read())
                    finally:
                        if other.poll() is None: other.kill(); other.wait()
                        other.stdin.close(); other.stdout.close()
            finally:
                stop(p)
            self.assertEqual(p.returncode, 0)
            # Reopen the same data directory on a new launch; note persists.
            p = launch()
            try:
                wait_ready(p)
                result = httpx.get(origin + '/notes', headers=headers, timeout=3)
                self.assertEqual(result.status_code, 200)
                self.assertIn('Persistence fixture', result.text)
            finally:
                stop(p)


if __name__ == '__main__':
    unittest.main()
