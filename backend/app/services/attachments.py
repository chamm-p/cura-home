"""PDF-Anhänge: Speichern + Löschen auf der Platte."""

from __future__ import annotations

import logging
import os
import uuid

logger = logging.getLogger(__name__)


def is_pdf(data: bytes) -> bool:
    # Die Signatur darf laut gängiger Praxis in den ersten 1024 Bytes stehen.
    return b"%PDF-" in data[:1024]


def clean_filename(name: str | None) -> str:
    """Reiner Anzeigename: ohne Pfad und Steuerzeichen, max. 255 Zeichen."""
    base = (name or "").replace("\\", "/").rsplit("/", 1)[-1]
    base = "".join(c for c in base if c.isprintable()).strip()
    if not base:
        return "Dokument.pdf"
    stem, ext = os.path.splitext(base)
    return f"{stem[:250]}{ext}" if ext.lower() == ".pdf" else f"{base[:250]}.pdf"


def save_pdf(uploads_dir: str, item_id: uuid.UUID, data: bytes) -> str:
    """Speichert das PDF unter zufälligem Namen; liefert den Pfad relativ zu uploads_dir."""
    os.makedirs(os.path.join(uploads_dir, str(item_id)), exist_ok=True)
    rel = f"{item_id}/{uuid.uuid4().hex}.pdf"
    with open(os.path.join(uploads_dir, rel), "wb") as f:
        f.write(data)
    return rel


def remove_files(uploads_dir: str, rel_paths: list[str]) -> None:
    """Entfernt Dateien; fehlende sind kein Fehler."""
    for rel in rel_paths:
        try:
            os.remove(os.path.join(uploads_dir, rel))
        except FileNotFoundError:
            pass
        except OSError as e:
            logger.warning("Anhang %s konnte nicht gelöscht werden: %s", rel, e)
