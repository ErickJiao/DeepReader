
import sqlite3
import json
from pathlib import Path

from runtime_paths import data_file
DB_PATH = data_file("deep_reader.db")


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_connection()

    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                selected_text TEXT NOT NULL,
                article_title TEXT NOT NULL,
                sentence TEXT NOT NULL,
                paragraph TEXT NOT NULL,
                explanation TEXT NOT NULL,
                created_at TEXT NOT NULL
                    DEFAULT CURRENT_TIMESTAMP
            )
        """)

        columns = {row['name'] for row in conn.execute('PRAGMA table_info(notes)')}
        for name, declaration in {
            'kind': "TEXT NOT NULL DEFAULT 'explain'",
            'language': "TEXT NOT NULL DEFAULT 'unknown'",
            'analysis_json': 'TEXT',
        }.items():
            if name not in columns:
                conn.execute(f'ALTER TABLE notes ADD COLUMN {name} {declaration}')
        conn.commit()

    finally:
        conn.close()


def create_note(note: dict):
    conn = get_connection()

    try:
        cursor = conn.execute("""
            INSERT INTO notes (
                selected_text,
                article_title,
                sentence,
                paragraph,
                explanation, kind, language, analysis_json
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            note["selectedText"],
            note["articleTitle"],
            note["sentence"],
            note["paragraph"],
            note["explanation"], note.get("kind", "explain"), note.get("language", "en"),
            json.dumps(note.get("analysis"), ensure_ascii=False) if note.get("analysis") else None
        ))

        conn.commit()

        row = conn.execute(
            "SELECT * FROM notes WHERE id = ?",
            (cursor.lastrowid,)
        ).fetchone()

        return decode_note(row)

    finally:
        conn.close()


def get_notes(search: str = ""):
    conn = get_connection()

    try:
        if search.strip():
            keyword = f"%{search.strip()}%"

            rows = conn.execute("""
                SELECT * FROM notes
                WHERE selected_text LIKE ?
                   OR article_title LIKE ?
                   OR sentence LIKE ?
                   OR paragraph LIKE ?
                   OR explanation LIKE ?
                   OR analysis_json LIKE ?
                ORDER BY created_at DESC, id DESC
            """, (
                keyword,
                keyword,
                keyword,
                keyword,
                keyword,
                keyword
            )).fetchall()

        else:
            rows = conn.execute("""
                SELECT * FROM notes
                ORDER BY created_at DESC, id DESC
            """).fetchall()

        return [decode_note(row) for row in rows]

    finally:
        conn.close()


def delete_note(note_id: int):
    conn = get_connection()

    try:
        cursor = conn.execute(
            "DELETE FROM notes WHERE id = ?",
            (note_id,)
        )

        conn.commit()

        return cursor.rowcount > 0

    finally:
        conn.close()


def decode_note(row):
    note = dict(row)
    try:
        note['analysis'] = json.loads(note.get('analysis_json') or 'null')
        if not isinstance(note['analysis'], dict):
            note['analysis'] = None
    except (ValueError, TypeError):
        note['analysis'] = None
    note.pop('analysis_json', None)
    # Preserve legacy columns on disk, but no longer expose review data.
    note.pop('review_level', None)
    note.pop('due_at', None)
    return note

