import io
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class LightweightIntegration(unittest.TestCase):
    def test_pdf_import_and_session_guard(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            static = root / 'frontend'; static.mkdir()
            (static / 'index.html').write_text('<html>DeepReader</html>', encoding='utf8')
            env = dict(os.environ, DEEPREADER_DATA_DIR=str(root / 'data'), TEST_STATIC=str(static))
            code = '''
import io, os
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from lightweight_desktop import make_application
origin = 'http://127.0.0.1:18765'
token = 'a'*64
headers = {'X-DeepReader-Token': token}
with TestClient(make_application(os.environ['TEST_STATIC'], token, origin), base_url=origin) as c:
    assert c.get('/app/').status_code == 200
    assert 'content-security-policy' in c.get('/app/').headers
    assert c.get('/health').status_code == 403
    assert c.get('/health', headers=headers).status_code == 200
    assert c.get('/health', headers={**headers, 'Origin':'https://example.org'}).status_code == 403
    assert c.get('/app/', headers={'Host':'localhost:18765'}).status_code == 403
    assert c.get('/app/', headers={'Sec-Fetch-Site':'cross-site'}).status_code == 403
    assert c.get('/usage', headers=headers).status_code == 200
    b = io.BytesIO(); w = PdfWriter(); w.add_blank_page(width=100, height=100); w.write(b)
    payload = b.getvalue()
    r = c.post('/library/pdf?title=Test', content=payload, headers={**headers, 'Content-Type':'application/pdf'})
    assert r.status_code == 200, r.text
    key = r.json()['id']
    assert c.get('/library/'+key+'/pdf').status_code == 403
    assert c.get('/library/'+key+'/pdf', headers=headers).content == payload
    assert c.post('/notes', headers=headers, json={'selectedText':'test','explanation':'fixture'}).status_code == 201
'''
            result = subprocess.run([sys.executable, '-c', code], cwd=Path(__file__).resolve().parents[1], env=env, capture_output=True, text=True, timeout=30)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

if __name__ == '__main__':
    unittest.main()
