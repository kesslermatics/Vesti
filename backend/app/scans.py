"""Outfits aus Videos und Bildern: hochladen, im Hintergrund auslesen (outfit_video.py), Teile auf die Merkliste.

Die Merkliste sammelt Teile, die in einem Video gefallen haben (Inspiration). Findet man ein
passendes Stück im Shop, kommt das auf die Wunschliste und das gemerkte Teil wird entfernt.

Ablauf: POST /api/scans speichert das Video in eine temporäre Datei und startet die Pipeline in
einem Thread. Die App fragt GET /api/scans/{id} ab, bis status "done" oder "error" ist. Das Video
selbst wird danach gelöscht; es bleiben ein Standbild je Outfit und ein Ausschnitt je Teil.
"""

from __future__ import annotations

import logging
import os
import tempfile
import threading
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote_plus

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models
from .auth import get_current_user
from .database import SessionLocal, get_db
from .shared import api_base, img_response

log = logging.getLogger("vesti.scans")
router = APIRouter()

MAX_UPLOAD = 300 * 1024 * 1024  # Bildschirmaufnahmen vom Handy sind schnell 100 MB groß
_slots = threading.Semaphore(2)  # höchstens zwei Videos gleichzeitig dekodieren


def _iso(dt: datetime | None) -> str | None:
    if not dt:
        return None
    return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).isoformat()


def _img_url(request: Request, image_id: int | None) -> str | None:
    return f"{api_base(request)}/api/scan-images/{image_id}" if image_id else None


def _search_url(piece: dict) -> str:
    return "https://www.google.com/search?tbm=shop&q=" + quote_plus(
        " ".join(x for x in (piece.get("brand"), piece.get("name"), piece.get("color")) if x)
    )


def _out(request: Request, scan: models.OutfitScan, full: bool = True) -> dict[str, Any]:
    outfits = scan.outfits or []
    out: dict[str, Any] = {
        "id": scan.id,
        "title": scan.title,
        "status": scan.status,
        "progress": scan.progress,
        "error": scan.error,
        "stats": scan.stats or {},
        "cost": scan.cost,
        "outfit_count": len(outfits),
        "piece_count": sum(len(o.get("pieces") or []) for o in outfits),
        "cover_url": _img_url(request, outfits[0].get("image_id")) if outfits else None,
        "created_at": _iso(scan.created_at),
    }
    if full:
        out["outfits"] = [
            {
                **{k: v for k, v in o.items() if k not in ("image_id", "pieces")},
                "image_url": _img_url(request, o.get("image_id")),
                "pieces": [
                    {
                        **{k: v for k, v in p.items() if k not in ("image_id", "box")},
                        "image_url": _img_url(request, p.get("image_id")),
                        "search_url": _search_url(p),
                    }
                    for p in o.get("pieces") or []
                ],
            }
            for o in outfits
        ]
    return out


def _own(db: Session, user: models.User, scan_id: int) -> models.OutfitScan:
    scan = db.get(models.OutfitScan, scan_id)
    if not scan or scan.user_id != user.id:
        raise HTTPException(status_code=404, detail="Video nicht gefunden.")
    return scan


# ══════════════════════════════════════════════════════════════
#  Pipeline im Hintergrund
# ══════════════════════════════════════════════════════════════


def _set(scan_id: int, **fields) -> None:
    with SessionLocal() as db:
        scan = db.get(models.OutfitScan, scan_id)
        if scan is None:
            return
        for key, value in fields.items():
            setattr(scan, key, value)
        db.commit()


def _run(scan_id: int, paths: list[str], source: str) -> None:
    from . import outfit_video as ov

    try:
        with _slots:
            if source == "images":
                _set(scan_id, status="reading", progress="Bereitet die Bilder vor")
                shots, stats = ov.shots_from_images(paths)
                if not shots:
                    _set(scan_id, status="error", stats=stats,
                         error="Die Bilder ließen sich nicht lesen. Am besten als JPEG oder PNG hochladen (Screenshots gehen immer).")
                    return
                label = "1 Bild" if len(shots) == 1 else f"{len(shots)} Bilder"
            else:
                _set(scan_id, status="reading", progress="Sucht die Schnitte im Video")
                shots, stats = ov.find_shots(paths[0])
                stats = {**stats, "source": "video"}
                if not shots:
                    _set(scan_id, status="error", error="In dem Video hat Vesti keine Einstellungen gefunden.", stats=stats)
                    return
                label = f"{stats['unique']} Standbilder"
            _set(scan_id, status="analyzing", stats=stats, progress=f"{label}, erkennt die Outfits")

            def progress(done: int, total: int) -> None:
                if total > 1:
                    _set(scan_id, progress=f"Erkennt die Outfits ({done} von {total})")

            outfits, usage = ov.analyze_shots(shots, on_progress=progress)

        # Standbild je Outfit und Ausschnitt je Teil speichern
        with SessionLocal() as db:
            scan = db.get(models.OutfitScan, scan_id)
            if scan is None:  # inzwischen gelöscht
                return
            stored: list[dict] = []
            for outfit in outfits:
                cover_shot = shots[outfit["frames"][0]]
                cover = models.ScanImage(scan=scan, data=ov.crop_outfit(cover_shot, outfit["pieces"]))
                db.add(cover)
                pieces = []
                for piece in outfit["pieces"]:
                    crop = ov.crop_piece(cover_shot, piece.get("box"))
                    image = models.ScanImage(scan=scan, data=crop) if crop else None
                    if image is not None:
                        db.add(image)
                    pieces.append((piece, image))
                db.flush()
                times = sorted({round(t, 1) for f in outfit["frames"] for t in shots[f].times})
                stored.append({
                    "title": outfit["title"], "style": outfit["style"], "season": outfit["season"],
                    "times": times, "image_id": cover.id,
                    "pieces": [{**p, "image_id": img.id if img is not None else None, "saved_id": None} for p, img in pieces],
                })
            scan.outfits = stored
            scan.stats = {**stats, **usage, "outfits": len(stored)}
            scan.cost = usage["cost"]
            scan.status = "done"
            scan.progress = ""
            db.commit()
        log.info("Scan %s: %d Outfits, %.4f USD", scan_id, len(outfits), usage["cost"])
    except Exception as exc:  # noqa: BLE001
        log.exception("Scan %s fehlgeschlagen", scan_id)
        message = "Das Video ließ sich nicht lesen." if "av." in type(exc).__module__ or "Invalid data" in str(exc) else f"Das Auslesen hat nicht geklappt: {exc}"
        _set(scan_id, status="error", error=message[:500], progress="")
    finally:
        for path in paths:
            try:
                os.unlink(path)
            except OSError:
                pass


def resume_stuck() -> None:
    """Scans, die bei einem Neustart mittendrin waren, als abgebrochen markieren (das Video ist weg)."""
    with SessionLocal() as db:
        for scan in db.scalars(select(models.OutfitScan).where(models.OutfitScan.status.in_(("reading", "analyzing")))):
            scan.status = "error"
            scan.error = "Vesti wurde neu gestartet, während das Video gelesen wurde. Lade es bitte noch einmal hoch."
        db.commit()


# ══════════════════════════════════════════════════════════════
#  API
# ══════════════════════════════════════════════════════════════


MAX_IMAGE_UPLOAD = 40 * 1024 * 1024


def _spool(upload: UploadFile, limit: int, default_suffix: str, too_big: str) -> str:
    """Upload in eine temporäre Datei schreiben (Videos können groß sein). Gibt den Pfad zurück."""
    suffix = os.path.splitext(upload.filename or "")[1][:8] or default_suffix
    fd, path = tempfile.mkstemp(prefix="vesti-scan-", suffix=suffix)
    size = 0
    try:
        with os.fdopen(fd, "wb") as out:
            while chunk := upload.file.read(1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise HTTPException(status_code=413, detail=too_big)
                out.write(chunk)
    except BaseException:
        os.unlink(path)
        raise
    if size == 0:
        os.unlink(path)
        raise HTTPException(status_code=400, detail="Die Datei ist leer.")
    return path


@router.post("/api/scans")
def create_scan(
    request: Request,
    video: UploadFile | None = File(None),
    images: list[UploadFile] | None = File(None),
    title: str = Form(""),
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    """Nimmt ein Video oder Bilder an und startet das Auslesen im Hintergrund."""
    from .outfit_video import MAX_IMAGES

    images = [i for i in images or [] if i and i.filename]
    if video is not None and video.filename:
        paths = [_spool(video, MAX_UPLOAD, ".mp4", "Das Video ist zu groß (höchstens 300 MB).")]
        source, first_name, fallback = "video", video.filename, "Video"
    elif images:
        if len(images) > MAX_IMAGES:
            raise HTTPException(status_code=400, detail=f"Höchstens {MAX_IMAGES} Bilder auf einmal.")
        paths = []
        try:
            for image in images:
                paths.append(_spool(image, MAX_IMAGE_UPLOAD, ".jpg", "Ein Bild ist zu groß (höchstens 40 MB)."))
        except BaseException:
            for path in paths:
                os.unlink(path)
            raise
        source, first_name = "images", images[0].filename
        fallback = "Foto" if len(images) == 1 else f"{len(images)} Fotos"
    else:
        raise HTTPException(status_code=400, detail="Lade ein Video oder Bilder hoch.")

    name = title.strip() or (os.path.splitext(first_name or "")[0].strip() if source == "video" or len(paths) == 1 else "") or fallback
    scan = models.OutfitScan(
        user_id=user.id, title=name[:200], status="reading",
        progress="Video ist angekommen" if source == "video" else "Bilder sind angekommen",
        stats={"source": source, **({"images": len(paths)} if source == "images" else {})},
    )
    db.add(scan)
    db.commit()
    db.refresh(scan)
    threading.Thread(target=_run, args=(scan.id, paths, source), name=f"scan-{scan.id}", daemon=True).start()
    return _out(request, scan)


@router.get("/api/scans")
def list_scans(request: Request, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    rows = db.scalars(
        select(models.OutfitScan).where(models.OutfitScan.user_id == user.id).order_by(models.OutfitScan.created_at.desc())
    ).all()
    return [_out(request, s, full=False) for s in rows]


@router.get("/api/scans/{scan_id}")
def get_scan(scan_id: int, request: Request, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    return _out(request, _own(db, user, scan_id))


@router.delete("/api/scans/{scan_id}")
def delete_scan(scan_id: int, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    db.delete(_own(db, user, scan_id))
    db.commit()
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Merkliste
# ══════════════════════════════════════════════════════════════

PIECE_FIELDS = ("slot", "kind", "category", "name", "color", "material", "fit", "brand")


def _saved_out(request: Request, saved: models.SavedPiece) -> dict[str, Any]:
    data = saved.data or {}
    return {
        "id": saved.id,
        "kind": saved.kind,
        **{k: data.get(k, "") for k in PIECE_FIELDS},
        "outfit": data.get("outfit", ""),
        "source": data.get("source", ""),
        "scan_id": saved.scan_id,
        "image_url": f"{api_base(request)}/api/saved-pieces/{saved.id}/image" if getattr(saved, "has_image", False) else None,
        "search_url": _search_url(data),
        "created_at": _iso(saved.created_at),
    }


@router.post("/api/scans/{scan_id}/outfits/{outfit_idx}/pieces/{piece_idx}/save")
def save_piece(
    scan_id: int, outfit_idx: int, piece_idx: int, request: Request,
    db: Session = Depends(get_db), user: models.User = Depends(get_current_user),
):
    """Ein erkanntes Teil auf die Merkliste, mit allen Angaben und seinem Ausschnitt. Kein Modellaufruf."""
    from .wishlist import KINDS

    scan = _own(db, user, scan_id)
    outfits = scan.outfits or []
    try:
        outfit = outfits[outfit_idx]
        piece = outfit["pieces"][piece_idx]
    except (IndexError, KeyError, TypeError):
        raise HTTPException(status_code=404, detail="Teil nicht gefunden.")

    existing = db.get(models.SavedPiece, piece.get("saved_id")) if piece.get("saved_id") else None
    if existing and existing.user_id == user.id:
        return {"saved": _saved_out(request, existing), "scan": _out(request, scan)}

    saved = models.SavedPiece(
        user_id=user.id,
        scan_id=scan.id,
        kind=piece.get("kind") if piece.get("kind") in KINDS else "clothing",
        data={**{k: piece.get(k, "") for k in PIECE_FIELDS}, "outfit": outfit.get("title", ""), "source": scan.title},
    )
    if piece.get("image_id"):
        image = db.get(models.ScanImage, piece["image_id"])
        if image is not None and image.data:
            saved.image_data = bytes(image.data)  # eigene Kopie: bleibt, wenn das Video gelöscht wird
    db.add(saved)
    db.flush()

    # JSON-Spalte neu zuweisen, damit SQLAlchemy die Änderung sieht
    new_outfits = [dict(o) for o in outfits]
    new_pieces = [dict(p) for p in new_outfits[outfit_idx]["pieces"]]
    new_pieces[piece_idx]["saved_id"] = saved.id
    new_outfits[outfit_idx]["pieces"] = new_pieces
    scan.outfits = new_outfits
    db.commit()
    db.refresh(saved)
    return {"saved": _saved_out(request, saved), "scan": _out(request, scan)}


@router.get("/api/saved-pieces")
def list_saved(request: Request, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    rows = db.scalars(
        select(models.SavedPiece).where(models.SavedPiece.user_id == user.id).order_by(models.SavedPiece.created_at.desc())
    ).all()
    return [_saved_out(request, r) for r in rows]


@router.delete("/api/saved-pieces/{saved_id}")
def delete_saved(saved_id: int, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    saved = db.get(models.SavedPiece, saved_id)
    if not saved or saved.user_id != user.id:
        raise HTTPException(status_code=404, detail="Teil nicht gefunden.")
    db.delete(saved)
    db.commit()
    return {"ok": True}


@router.get("/api/saved-pieces/{saved_id}/image")
def saved_image(saved_id: int, db: Session = Depends(get_db)):
    """Öffentlich per ID wie die übrigen Bilder, damit <img> es ohne Token laden kann."""
    saved = db.get(models.SavedPiece, saved_id)
    if not saved or not saved.image_data:
        raise HTTPException(status_code=404, detail="Bild nicht gefunden.")
    return img_response(saved.image_data, "image/jpeg")


@router.get("/api/scan-images/{image_id}")
def scan_image(image_id: int, db: Session = Depends(get_db)):
    """Öffentlich per ID wie die übrigen Bilder, damit <img> es ohne Token laden kann."""
    image = db.get(models.ScanImage, image_id)
    if not image or not image.data:
        raise HTTPException(status_code=404, detail="Bild nicht gefunden.")
    return img_response(image.data, image.mime or "image/jpeg")
