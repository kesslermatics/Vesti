"""Schreibende MCP-Endpunkte (X-API-Key), für Agenten wie Brains Vesti-Agent.

Ergänzt den lesenden Router in mcp_api.py. Alles läuft über dieselben Funktionen wie die App
(Markennormalisierung, Kategorien, Vorschaubilder, Wunschliste), nur ohne Fotos:

    GET   /mcp/meta                       – erlaubte Werte (Kategorien, Stile, Anlässe …)
    GET   /mcp/profile                    – Profil mit Maßen, Größen und den Feld-Definitionen
    PATCH /mcp/profile                    – Maße/Größen einzeln setzen (null löscht einen Wert)
    POST  /mcp/{clothing|watches|fragrances|accessories}       – Teil per Text anlegen
    PATCH /mcp/{clothing|watches|fragrances|accessories}/{id}  – Felder eines Teils ändern
    GET   /mcp/wishlist                   – Wunschliste (Filter: kind)
    POST  /mcp/wishlist                   – Wunsch per Link oder Name/Marke
    POST  /mcp/wishlist/{id}/check        – Wunsch gegen den Schrank prüfen
    DELETE /mcp/wishlist/{id}             – Wunsch entfernen

Teile ohne Foto bekommen ein Studiobild, das das Bildmodell aus den Angaben malt (freigestellt
wie die übrigen). Klappt das nicht oder ist studio_image=false, ein schlichtes Platzhalterbild.
"""

from __future__ import annotations

import base64
import logging
from io import BytesIO
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel
from sqlalchemy.orm import Session

from . import models, openai_service
from .database import get_db
from .mcp_api import _api_key_user
from .measurements import BODY_TYPES, FIT_PREFERENCES, MEASUREMENT_FIELDS, SIZE_FIELDS
from .schemas import (
    AccessoryCreate,
    AccessoryMetadata,
    FragranceCreate,
    FragranceMetadata,
    ItemCreate,
    ItemMetadata,
    WatchCreate,
    WatchMetadata,
)
from . import wishlist as wishlist_api

log = logging.getLogger("vesti.mcp_write")
router = APIRouter(prefix="/mcp", tags=["mcp"])


# ══════════════════════════════════════════════════════════════
#  Erlaubte Werte und Profil
# ══════════════════════════════════════════════════════════════


@router.get("/meta", summary="Erlaubte Werte für Kategorien, Stile, Anlässe usw.")
def mcp_meta():
    from .main import meta  # lokaler Import: main importiert diesen Router

    return meta()


def _profile_out(user: models.User) -> dict[str, Any]:
    return {
        "name": user.name,
        "measurements": user.measurements or {},
        "sizes": user.sizes or {},
        "fit_preference": user.fit_preference,
        "body_type": user.body_type,
        "style_notes": user.style_notes,
        "fields": {
            "measurements": [{"key": f["key"], "label": f["label"], "unit": f.get("unit", "")} for f in MEASUREMENT_FIELDS],
            "sizes": [{"key": f["key"], "label": f["label"], **({"options": f["options"]} if f.get("options") else {})} for f in SIZE_FIELDS],
            "fit_preferences": FIT_PREFERENCES,
            "body_types": BODY_TYPES,
        },
    }


@router.get("/profile", summary="Profil mit Körpermaßen, Größen und Feld-Definitionen")
def mcp_get_profile(user: models.User = Depends(_api_key_user)):
    return _profile_out(user)


class ProfilePatch(BaseModel):
    name: str | None = None
    # Nur die genannten Werte ändern sich; null entfernt einen Wert
    measurements: dict[str, float | None] | None = None
    sizes: dict[str, str | None] | None = None
    fit_preference: str | None = None
    body_type: str | None = None
    style_notes: str | None = None


def _merge(current: dict | None, changes: dict, allowed: set[str], label: str) -> dict:
    unknown = sorted(set(changes) - allowed)
    if unknown:
        raise HTTPException(status_code=400, detail=f"Unbekannte {label}: {', '.join(unknown)}. Erlaubt: {', '.join(sorted(allowed))}.")
    merged = dict(current or {})
    for key, value in changes.items():
        if value is None or value == "":
            merged.pop(key, None)
        else:
            merged[key] = value
    return merged


@router.patch("/profile", summary="Körpermaße, Größen, Passform, Figur oder Stilnotizen setzen")
def mcp_patch_profile(payload: ProfilePatch, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    if payload.measurements:
        for key, value in payload.measurements.items():
            if value is not None and not (0 < value < 400):
                raise HTTPException(status_code=400, detail=f"Unplausibler Wert für {key}: {value}")
        user.measurements = _merge(user.measurements, payload.measurements, {f["key"] for f in MEASUREMENT_FIELDS}, "Maße")
    if payload.sizes:
        options = {f["key"]: f.get("options") for f in SIZE_FIELDS}
        for key, value in payload.sizes.items():
            if value and options.get(key) and value not in options[key]:
                raise HTTPException(status_code=400, detail=f"{key} muss eins von {', '.join(options[key])} sein.")
        user.sizes = _merge(user.sizes, payload.sizes, set(options), "Größen")
    if payload.fit_preference is not None:
        if payload.fit_preference and payload.fit_preference not in FIT_PREFERENCES:
            raise HTTPException(status_code=400, detail=f"fit_preference muss eins von {', '.join(FIT_PREFERENCES)} sein.")
        user.fit_preference = payload.fit_preference
    if payload.body_type is not None:
        if payload.body_type and payload.body_type not in BODY_TYPES:
            raise HTTPException(status_code=400, detail=f"body_type muss eins von {', '.join(BODY_TYPES)} sein.")
        user.body_type = payload.body_type
    if payload.style_notes is not None:
        user.style_notes = payload.style_notes.strip()
    if payload.name is not None and payload.name.strip():
        user.name = payload.name.strip()
    db.commit()
    db.refresh(user)
    return _profile_out(user)


# ══════════════════════════════════════════════════════════════
#  Teile per Text anlegen und ändern
# ══════════════════════════════════════════════════════════════


def _placeholder(title: str) -> bytes:
    """Ruhige Fläche mit dem Anfangsbuchstaben, wenn es kein Bild gibt."""
    side = 800
    img = Image.new("RGB", (side, side), (239, 237, 232))
    draw = ImageDraw.Draw(img)
    letter = (title.strip()[:1] or "?").upper()
    try:
        font = ImageFont.load_default(size=320)
    except TypeError:  # sehr altes Pillow ohne skalierbare Standardschrift
        font = ImageFont.load_default()
    box = draw.textbbox((0, 0), letter, font=font)
    draw.text(((side - (box[2] - box[0])) / 2 - box[0], (side - (box[3] - box[1])) / 2 - box[1]), letter, font=font, fill=(196, 190, 180))
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def _describe(kind: str, data: dict[str, Any]) -> tuple[str, str]:
    """(Motiv, Details) für das Bildmodell."""
    pick = lambda *keys: ", ".join(str(data[k]) for k in keys if data.get(k))  # noqa: E731
    if kind == "watches":
        subject = "Armbanduhr " + " ".join(x for x in (data.get("brand"), data.get("model") or data.get("name")) if x)
        details = pick("reference", "dial_color", "case_material", "band_material", "band_color")
        if data.get("case_diameter"):
            details += f", {data['case_diameter']} mm"
    elif kind == "fragrances":
        subject = "Parfumflakon " + " ".join(x for x in (data.get("brand"), data.get("name"), data.get("concentration")) if x)
        details = pick("line", "bottle_size")
    elif kind == "accessories":
        subject = " ".join(x for x in (data.get("type") or "Accessoire", data.get("brand"), data.get("model") or data.get("name")) if x)
        details = pick("color", "material", "secondary_material", "stone")
    else:
        subject = " ".join(x for x in (data.get("category"), data.get("brand"), data.get("name")) if x) or "Kleidungsstück"
        details = pick("color", "material", "pattern", "description")
    return subject.strip(), details.strip(", ")


def _images_for(kind: str, data: dict[str, Any], studio: bool) -> tuple[str, str, str, str]:
    """(image_base64, image_mime, ai_image_base64, ai_image_mime)."""
    title = data.get("name") or data.get("brand") or data.get("category") or data.get("type") or "?"
    if studio:
        try:
            shot = openai_service.generate_text_shot(*_describe(kind, data))
        except Exception:  # noqa: BLE001
            log.warning("Studiobild aus Text fehlgeschlagen", exc_info=True)
            shot = None
        if shot:
            b64 = base64.b64encode(shot[0]).decode()
            return b64, shot[1], b64, shot[1]
    return base64.b64encode(_placeholder(str(title))).decode(), "image/jpeg", "", "image/png"


class ClothingIn(ItemMetadata):
    details: dict = {}
    studio_image: bool = True


class WatchIn(WatchMetadata):
    studio_image: bool = True


class FragranceIn(FragranceMetadata):
    studio_image: bool = True


class AccessoryIn(AccessoryMetadata):
    studio_image: bool = True


def _prepare(kind: str, payload: BaseModel) -> dict[str, Any]:
    data = payload.model_dump(exclude={"studio_image"})
    given = {k for k in payload.model_fields_set if data.get(k)}  # Standardwerte (Kategorie „Sonstiges“) zählen nicht
    if not given & {"name", "brand", "model", "category", "type"}:
        raise HTTPException(status_code=400, detail="Mindestens Name, Marke oder Kategorie angeben.")
    image, mime, ai_image, ai_mime = _images_for(kind, data, payload.studio_image)  # type: ignore[attr-defined]
    data.update(image_base64=image, image_mime=mime, ai_image_base64=ai_image, ai_image_mime=ai_mime)
    return data


@router.post("/clothing", summary="Kleidungsstück per Text anlegen (ohne Foto)")
def mcp_create_clothing(payload: ClothingIn, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    from .main import create_item

    return create_item(ItemCreate(**_prepare("clothing", payload)), request, db, user)


@router.post("/watches", summary="Uhr per Text anlegen (ohne Foto)")
def mcp_create_watch(payload: WatchIn, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    from .collections_api import create_watch

    return create_watch(WatchCreate(**_prepare("watches", payload)), request, db, user)


@router.post("/fragrances", summary="Duft per Text anlegen (ohne Foto)")
def mcp_create_fragrance(payload: FragranceIn, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    from .collections_api import create_fragrance

    return create_fragrance(FragranceCreate(**_prepare("fragrances", payload)), request, db, user)


@router.post("/accessories", summary="Accessoire per Text anlegen (ohne Foto)")
def mcp_create_accessory(payload: AccessoryIn, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    from .collections_api import create_accessory

    return create_accessory(AccessoryCreate(**_prepare("accessories", payload)), request, db, user)


@router.patch("/clothing/{item_id}", summary="Felder eines Kleidungsstücks ändern")
def mcp_update_clothing(item_id: int, payload: dict, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    from .main import update_item

    return update_item(item_id, payload, request, db, user)


@router.patch("/watches/{watch_id}", summary="Felder einer Uhr ändern")
def mcp_update_watch(watch_id: int, payload: dict, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    from .collections_api import update_watch

    return update_watch(watch_id, payload, request, db, user)


@router.patch("/fragrances/{fragrance_id}", summary="Felder eines Dufts ändern")
def mcp_update_fragrance(fragrance_id: int, payload: dict, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    from .collections_api import update_fragrance

    return update_fragrance(fragrance_id, payload, request, db, user)


@router.patch("/accessories/{acc_id}", summary="Felder eines Accessoires ändern")
def mcp_update_accessory(acc_id: int, payload: dict, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    from .collections_api import update_accessory

    return update_accessory(acc_id, payload, request, db, user)


# ══════════════════════════════════════════════════════════════
#  Wunschliste
# ══════════════════════════════════════════════════════════════


class WishIn(BaseModel):
    url: str = ""
    name: str = ""
    brand: str = ""
    color: str = ""
    kind: str = ""
    check: bool = False  # gleich gegen den Schrank prüfen (dauert 20–40 s)


@router.get("/wishlist", summary="Wunschliste (Filter: kind = clothing, watch, accessory, fragrance)")
def mcp_wishlist(request: Request, kind: str = "", db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    wishes = wishlist_api.list_wishes(request, db, user)
    return [w for w in wishes if not kind or w["kind"] == kind]


@router.post("/wishlist", summary="Wunsch per Link (liest Bild, Marke, Preis) oder per Name/Marke anlegen")
def mcp_add_wish(payload: WishIn, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    if not payload.url.strip() and not payload.name.strip():
        raise HTTPException(status_code=400, detail="url oder name angeben.")
    wish = wishlist_api.create_wish(
        wishlist_api.WishCreate(url=payload.url, name=payload.name, brand=payload.brand, color=payload.color, kind=payload.kind),
        request, db, user,
    )
    if payload.check:
        try:
            checked = wishlist_api.check_wish(wish["id"], request, db, user)
            checked["notice"] = wish.get("notice", "")
            return checked
        except HTTPException as exc:
            wish["check_error"] = exc.detail
    return wish


@router.post("/wishlist/{wish_id}/check", summary="Wunsch gegen Schrank und Profil prüfen")
def mcp_check_wish(wish_id: int, request: Request, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    return wishlist_api.check_wish(wish_id, request, db, user)


@router.delete("/wishlist/{wish_id}", summary="Wunsch entfernen")
def mcp_delete_wish(wish_id: int, db: Session = Depends(get_db), user: models.User = Depends(_api_key_user)):
    return wishlist_api.delete_wish(wish_id, db, user)
