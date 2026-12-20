"""Studiobilder freistellen: Das Bildmodell malt jedes Teil auf einen etwas anderen Weißton.
rembg (Modell isnet-general-use) nimmt den Hintergrund weg; das Teil wird auf seinen Inhalt
zugeschnitten und mit immer gleichem Rand mittig auf ein quadratisches, transparentes Feld
gesetzt. So liegen alle Teile in der App auf demselben Grund und wirken gleich groß.

Ergebnis ist WebP mit Transparenz (ai_image_mime = "image/webp"). Daran erkennt der Nachlauf
(`backfill`) auch, welche älteren Studiobilder noch freizustellen sind.

Das Modell (~170 MB) wird beim Docker-Build in U2NET_HOME geladen, siehe Dockerfile.
"""
from __future__ import annotations

import gc
import io
import logging
import threading
import time

from PIL import Image, ImageOps

log = logging.getLogger(__name__)

MODEL = "isnet-general-use"
CUT_MIME = "image/webp"
MAX_SIDE = 1200
THUMB_SIDE = 400
FILL = 0.88          # das Teil füllt 88 % der längeren Seite, der Rest ist Rand
ALPHA_FLOOR = 12     # fast unsichtbare Pixel zählen beim Zuschneiden nicht mit
MIN_COVERAGE = 0.02  # weniger als 2 % sichtbar: Freistellen ist schiefgegangen

_session = None
_lock = threading.Lock()


def _remove(image: Image.Image, keep_session: bool) -> Image.Image:
    global _session
    from rembg import new_session, remove

    with _lock:  # ein Lauf nach dem anderen: spart Speicher, die Sitzung ist nicht threadsicher
        if _session is None:
            _session = new_session(MODEL)
        try:
            return remove(image, session=_session, post_process_mask=True)
        finally:
            if not keep_session:
                _release_locked()


def _release_locked() -> None:
    # Studiobilder entstehen selten: das Modell (einige hundert MB) nicht dauerhaft im Speicher halten
    global _session
    _session = None
    gc.collect()


def release() -> None:
    with _lock:
        _release_locked()


def studio_cutout(raw: bytes, keep_session: bool = False) -> bytes | None:
    """Stellt ein Studiobild frei. Gibt WebP mit Transparenz zurück, oder None, wenn es nicht klappt.
    keep_session: Modell für weitere Bilder geladen lassen (Nachlauf), sonst danach freigeben."""
    try:
        with Image.open(io.BytesIO(raw)) as source:
            image = ImageOps.exif_transpose(source).convert("RGB")
        cut = _remove(image, keep_session).convert("RGBA")

        alpha = cut.getchannel("A").point(lambda v: 255 if v > ALPHA_FLOOR else 0)
        box = alpha.getbbox()
        if not box:
            return None
        coverage = sum(alpha.crop(box).histogram()[255:]) / (cut.width * cut.height)
        if coverage < MIN_COVERAGE:
            return None
        cut = cut.crop(box)

        side = round(max(cut.width, cut.height) / FILL)
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.paste(cut, ((side - cut.width) // 2, (side - cut.height) // 2))
        if side > MAX_SIDE:
            canvas = canvas.resize((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)

        out = io.BytesIO()
        canvas.save(out, format="WEBP", quality=88, alpha_quality=95, method=6)
        return out.getvalue()
    except Exception:  # noqa: BLE001
        log.exception("Freistellen fehlgeschlagen")
        return None


def studio_thumbnail(cut: bytes) -> bytes:
    """Vorschaubild eines freigestellten Bildes, mit Transparenz."""
    with Image.open(io.BytesIO(cut)) as image:
        image = image.convert("RGBA")
        image.thumbnail((THUMB_SIDE, THUMB_SIDE), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        image.save(out, format="WEBP", quality=82, alpha_quality=90, method=6)
        return out.getvalue()


# ── Nachlauf: ältere Studiobilder nach dem Start freistellen ─────────────────


def _backup_original(table: str, entry_id: int, data: bytes) -> bool:
    """Sichert das Original-Studiobild unter festem Namen (studio-originals/<tabelle>-<id>), bevor
    der Nachlauf es ersetzt; Vesti löscht ersetzte Bilder sonst automatisch. Ohne S3 (lokal) gibt
    es nichts zu sichern."""
    from app import storage

    if not storage.s3_enabled():
        return True
    try:
        settings = storage.get_settings()
        prefix = settings.s3_key_prefix or ""
        if prefix and not prefix.endswith("/"):
            prefix += "/"
        ext, content_type = storage._sniff(data)
        key = f"{prefix}studio-originals/{table}-{entry_id}{ext}"
        storage._client().put_object(Bucket=settings.s3_bucket, Key=key, Body=data, ContentType=content_type)
        return True
    except Exception:  # noqa: BLE001
        log.exception("Original-Studiobild %s-%s konnte nicht gesichert werden", table, entry_id)
        return False


def backfill() -> None:
    """Stellt alle Studiobilder frei, die noch nicht freigestellt sind (Mime nicht WebP).
    Läuft einmal nach dem Start im Hintergrund, eins nach dem anderen; ein Neustart macht weiter,
    wo er aufgehört hat. Was sich nicht freistellen lässt, bleibt wie es ist (und wird beim
    nächsten Start noch einmal versucht)."""
    from sqlalchemy import select

    from app import models
    from app.database import SessionLocal

    classes = [models.ClothingItem, models.Watch, models.Fragrance, models.Accessory]
    done = failed = 0
    started = time.monotonic()
    for cls in classes:
        with SessionLocal() as db:
            ids = db.scalars(
                select(cls.id).where(
                    cls.ai_image_data.isnot(None),
                    (cls.ai_image_mime.is_(None)) | (cls.ai_image_mime != CUT_MIME),
                )
            ).all()
        for entry_id in ids:
            with SessionLocal() as db:
                entry = db.get(cls, entry_id)
                if entry is None or entry.ai_image_data is None:
                    continue
                original = entry.ai_image_data
                cut = studio_cutout(original, keep_session=True)
                if not cut or not _backup_original(cls.__tablename__, entry_id, original):
                    failed += 1
                    continue
                entry.ai_image_data = cut
                entry.ai_image_mime = CUT_MIME
                entry.ai_thumbnail_data = studio_thumbnail(cut)
                db.commit()
                done += 1
    release()
    if done or failed:
        log.info("Studiobilder freigestellt: %d, nicht möglich: %d (%.0f s)", done, failed, time.monotonic() - started)


def start_backfill() -> None:
    threading.Thread(target=backfill, name="cutout-backfill", daemon=True).start()
