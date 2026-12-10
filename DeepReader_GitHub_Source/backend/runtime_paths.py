"""Writable data location; development keeps its existing layout."""
import os
from pathlib import Path


def data_file(name):
    directory = Path(os.environ.get('DEEPREADER_DATA_DIR') or Path(__file__).resolve().parent)
    directory.mkdir(parents=True, exist_ok=True)
    return directory / name
