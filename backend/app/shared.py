"""Gemeinsame Helfer fuer alle Router.

Liegt bewusst in einem eigenen Modul, damit main.py und die Sammlungs-Router
(collections_api.py) dieselben Bausteine nutzen koennen, ohne sich gegenseitig
zu importieren.
"""

import base64
import hashlib
from typing import Any

from fastapi import HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models

# Cache-Header fuer Bilder: eine Stunde im Browser, danach kurze Rueckfrage per ETag.
# Nicht "immutable": die Adresse eines Bildes bleibt gleich, wenn es ersetzt wird
# (neues Studiofoto, neue Analyse) – sonst zeigte der Browser tagelang das alte Bild.
IMAGE_CACHE = "private, max-age=3600, must-revalidate"


def raise_image_error(exc: Exception) -> None:
    """Wandelt einen Bildgenerierungs-Fehler in eine verstaendliche HTTP-Antwort um."""
    from .openai_service import ImageGenerationUnavailable  # lokaler Import vermeidet Zirkelbezug
    if isinstance(exc, ImageGenerationUnavailable):
        raise HTTPException(
            status_code=501,
            detail="Bildgenerierung ist mit dem aktuellen Provider nicht verfügbar.",
        )
    raise HTTPException(status_code=502, detail=f"Bildgenerierung fehlgeschlagen: {exc}")


def sniff_mime(data: bytes, fallback: str) -> str:
    """Bildtyp aus den ersten Bytes. Vorschaubilder sind JPEG, freigestellte WebP mit Transparenz."""
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    return fallback


def img_response(data: bytes, mime: str) -> Response:
    # Fingerabdruck des Bildes; unveraendert beantwortet die Middleware in main.py mit 304.
    etag = '"' + hashlib.md5(data).hexdigest()[:24] + '"'
    return Response(content=data, media_type=sniff_mime(data, mime), headers={"Cache-Control": IMAGE_CACHE, "ETag": etag})


def api_base(request: Request) -> str:
    return str(request.base_url).rstrip("/")


def decode_b64(value: str, label: str = "Bilddaten") -> bytes:
    """Dekodiert base64 und wirft bei Fehlern eine saubere HTTP-Antwort."""
    try:
        return base64.b64decode(value)
    except Exception:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"{label} ungueltig.")


def decode_image_payload(payload: dict[str, Any]) -> list[tuple[bytes, str]]:
    """Liest `images: [{image_base64, image_mime}]` aus einem Payload.

    Faellt auf die Einzelbild-Felder zurueck, damit aeltere Clients weiter funktionieren.
    """
    raw_images = payload.get("images")
    if not raw_images:
        raw_images = [
            {
                "image_base64": payload.get("image_base64", ""),
                "image_mime": payload.get("image_mime", "image/jpeg"),
            }
        ]

    images: list[tuple[bytes, str]] = []
    for entry in raw_images:
        b64 = (entry or {}).get("image_base64", "")
        if not b64:
            continue
        images.append((decode_b64(b64), entry.get("image_mime") or "image/jpeg"))

    if not images:
        raise HTTPException(status_code=400, detail="Keine Bilddaten empfangen.")
    return images


def profile_dict(user: models.User) -> dict[str, Any]:
    return {
        "measurements": user.measurements or {},
        "sizes": user.sizes or {},
        "fit_preference": user.fit_preference,
        "body_type": user.body_type,
        "style_notes": user.style_notes,
    }


def wrist_cm(user: models.User) -> float | None:
    """Handgelenkumfang aus dem Profil, falls hinterlegt."""
    raw = (user.measurements or {}).get("wrist")
    if not raw:
        return None
    try:
        return float(str(raw).replace(",", "."))
    except (ValueError, TypeError):
        return None


def full_wardrobe(db: Session, user_id: int) -> list[dict]:
    """Komplette Garderobe eines Nutzers inkl. Details und Stueckzahl.

    Verwendet Column-Projection: lädt ausschließlich die benötigten Metadaten-
    Spalten, keine Bild-BLOBs (die sind deferred). Verhindert massiven RAM-Verbrauch.
    """
    ci = models.ClothingItem
    rows = db.execute(
        select(
            ci.id, ci.name, ci.category, ci.color, ci.material,
            ci.pattern, ci.style, ci.occasion, ci.season,
            ci.brand, ci.quantity, ci.details,
        ).where(ci.user_id == user_id)
    ).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "category": r.category,
            "color": r.color,
            "material": r.material,
            "pattern": r.pattern,
            "style": r.style,
            "occasion": r.occasion,
            "season": r.season,
            "brand": r.brand,
            "quantity": r.quantity,
            "details": r.details or {},
        }
        for r in rows
    ]
