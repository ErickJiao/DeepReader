from contextlib import closing
from database import get_connection
import hashlib

def init_articles():
    with closing(get_connection()) as c, c:
        c.execute('CREATE TABLE IF NOT EXISTS articles (id TEXT PRIMARY KEY, title TEXT NOT NULL, label TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)')
        c.execute('CREATE TABLE IF NOT EXISTS article_pdfs (id TEXT PRIMARY KEY, data BLOB NOT NULL)')

def save_pdf(title, data):
    key = hashlib.sha256(b'pdf\0'+data).hexdigest()
    with closing(get_connection()) as c, c:
        c.execute('INSERT OR IGNORE INTO articles(id,title,label,text) VALUES(?,?,?,?)',(key,title,title,''))
        c.execute('INSERT OR IGNORE INTO article_pdfs(id,data) VALUES(?,?)',(key,data))
        return dict(c.execute('SELECT *, 1 AS is_pdf FROM articles WHERE id=?',(key,)).fetchone())

def get_pdf(key):
    with closing(get_connection()) as c:
        row=c.execute('SELECT data FROM article_pdfs WHERE id=?',(key,)).fetchone()
        return row['data'] if row else None

def save_article(title, text):
    key = hashlib.sha256((title+'\0'+text).encode()).hexdigest()
    with closing(get_connection()) as c, c:
        c.execute('INSERT OR IGNORE INTO articles(id,title,label,text) VALUES(?,?,?,?)',(key,title,title,text))
        return dict(c.execute('SELECT * FROM articles WHERE id=?',(key,)).fetchone())

def list_articles():
    with closing(get_connection()) as c:
        return [dict(r) for r in c.execute('SELECT id,title,label,created_at, EXISTS(SELECT 1 FROM article_pdfs p WHERE p.id=articles.id) AS is_pdf FROM articles ORDER BY created_at DESC')]

def get_article(key):
    with closing(get_connection()) as c:
        row=c.execute('SELECT *, EXISTS(SELECT 1 FROM article_pdfs p WHERE p.id=articles.id) AS is_pdf FROM articles WHERE id=?',(key,)).fetchone()
        return dict(row) if row else None

def change_article(key,label=None):
    with closing(get_connection()) as c,c:
        if label is None: c.execute('DELETE FROM article_pdfs WHERE id=?',(key,))
        return (c.execute('DELETE FROM articles WHERE id=?',(key,)) if label is None else c.execute('UPDATE articles SET label=? WHERE id=?',(label,key))).rowcount > 0
