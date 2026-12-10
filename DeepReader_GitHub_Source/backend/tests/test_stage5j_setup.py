import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, AsyncMock
from fastapi.testclient import TestClient
import ai_providers as p
from main import app

class FirstSetupTests(unittest.TestCase):
    def test_fresh_install_and_saved_config(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(p,'CONFIG',Path(folder)/'settings.json'), patch.object(p,'ACTIVE',p.Provider()), patch.object(p,'keyring_backend',return_value=None), TestClient(app) as client:
            self.assertFalse(client.get('/ai/settings').json()['configured'])
            with patch.object(p,'list_models',AsyncMock(return_value={'models':['local-model:latest']})) as probe:
                r=client.post('/ai/settings/models',json={'provider':'ollama','model':''})
                self.assertEqual(r.json()['models'],['local-model:latest'])
                self.assertEqual(probe.call_args.args[0].provider,'ollama')
                self.assertFalse(client.get('/ai/settings').json()['configured'])
            r=client.put('/ai/settings',json={'provider':'ollama','model':'local-model:latest'})
            self.assertEqual(r.status_code,200)
            self.assertTrue(r.json()['configured'])
            self.assertTrue(client.get('/ai/settings').json()['configured'])
            self.assertEqual(p.load().model,'local-model:latest')

    def test_cloud_save_without_key_does_not_finish_setup(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(p,'CONFIG',Path(folder)/'settings.json'), patch.object(p,'ACTIVE',p.Provider()), patch.object(p,'keyring_backend',return_value=None), TestClient(app) as client:
            r=client.put('/ai/settings',json={'provider':'groq','model':'example'})
            self.assertEqual(r.status_code,422)
            self.assertFalse(client.get('/ai/settings').json()['configured'])
            r=client.put('/ai/settings',json={'provider':'groq','model':'example','api_key':'test-secret'})
            self.assertTrue(r.json()['configured'])
            self.assertTrue(r.json()['has_key'])
            self.assertNotIn('test-secret',p.CONFIG.read_text())
            self.assertFalse(p.load().public()['has_key'])
