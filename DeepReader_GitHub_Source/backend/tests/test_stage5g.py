import sqlite3
import tempfile
import unittest
from pathlib import Path
from contextlib import closing
from unittest.mock import patch
import database
from main import app
from fastapi.testclient import TestClient

class NotebookTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.patch = patch.object(database, 'DB_PATH', Path(self.tmp.name)/'notes.db')
        self.patch.start()
        self.addCleanup(self.tmp.cleanup)
        self.addCleanup(self.patch.stop)
        with closing(sqlite3.connect(database.DB_PATH)) as conn, conn:
            conn.execute('CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, selected_text TEXT NOT NULL, article_title TEXT NOT NULL, sentence TEXT NOT NULL, paragraph TEXT NOT NULL, explanation TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)')
            conn.execute("INSERT INTO notes(selected_text,article_title,sentence,paragraph,explanation) VALUES ('old','A','old','old','original')")
        database.init_db()
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.payload = dict(selectedText='agency',articleTitle='A',sentence='agency matters',paragraph='agency matters',explanation='自主性',language='zh-CN',kind='xray',analysis=dict(meaning='自主性',role='定义',connections='social structure',evidence=[dict(quote='agency matters',interpretation='evidence',source='Selection')]))
    def save(self):
        r=self.client.post('/notes',json=self.payload)
        self.assertEqual(r.status_code,201,r.text)
        return r.json()['note']
    def test_migration(self):
        database.init_db()
        old=database.get_notes()[0]
        self.assertEqual((old['explanation'],old['kind']),('original','explain'))
    def test_xray_roundtrip_search(self):
        note=self.save()
        self.assertEqual(note['analysis']['evidence'][0]['quote'],'agency matters')
        self.assertEqual(database.get_notes('social structure')[0]['id'],note['id'])
        self.assertEqual(database.get_notes('自主性')[0]['language'],'zh-CN')
    def test_legacy_review_columns_preserved_but_inactive(self):
        with closing(sqlite3.connect(database.DB_PATH)) as conn, conn:
            conn.execute('ALTER TABLE notes ADD COLUMN review_level INTEGER DEFAULT 0')
            conn.execute('ALTER TABLE notes ADD COLUMN due_at TEXT')
            conn.execute("UPDATE notes SET review_level=3, due_at='2030-01-01'")
        database.init_db()
        note=database.get_notes()[0]
        self.assertNotIn('review_level',note)
        self.assertNotIn('due_at',note)
        self.assertEqual(self.client.post(f"/notes/{note['id']}/review",json={'rating':'good'}).status_code,404)
        with closing(sqlite3.connect(database.DB_PATH)) as conn:
            self.assertEqual(conn.execute('SELECT review_level,due_at FROM notes').fetchone(),(3,'2030-01-01'))
    def test_corrupt_analysis_does_not_hide_notes(self):
        note=self.save()
        with closing(sqlite3.connect(database.DB_PATH)) as conn, conn:
            conn.execute("UPDATE notes SET analysis_json='invalid' WHERE id=?",(note['id'],))
        self.assertIsNone(database.get_notes('agency')[0]['analysis'])
    def test_validation_and_delete(self):
        self.assertEqual(self.client.post('/notes',json={**self.payload,'analysis':None}).status_code,422)
        note=self.save(); url=f"/notes/{note['id']}"
        self.assertEqual(self.client.delete(url).status_code,200)
        self.assertEqual(database.get_notes('agency'),[])
    def test_old_client_and_paraphrase(self):
        payload={k:v for k,v in self.payload.items() if k not in ('kind','analysis','language')}
        self.assertEqual(self.client.post('/notes',json=payload).json()['note']['kind'],'explain')
        self.assertEqual(self.client.post('/notes',json={**payload,'kind':'paraphrase'}).json()['note']['kind'],'paraphrase')
