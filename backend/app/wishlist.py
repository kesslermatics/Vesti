"""Wunschliste: Teile aus Shops merken, mit Bild, Marke, Preis und der Prüfung "passt das zu mir?".

Ein Link wird so ausgelesen:
1. Seite laden und die strukturierten Daten lesen, die Shops für Google und Linkvorschauen
   ohnehin einbauen: JSON-LD `Product` (Name, Marke, Bild, Preis) und Open-Graph-Tags.
2. Ein kleines, günstiges Modell (settings.light_model) räumt Titel und Marke auf und ordnet
   den Wunsch einer Sammlung zu. Blockt der Shop den Abruf, rät es aus der Adresse selbst
   (viele Shops haben Marke und Produkt im Pfad).
3. Das Produktbild wird geladen, freigestellt (wie die Studiobilder) und gespeichert, damit es
   nicht verschwindet, wenn der Shop die Adresse ändert.
Die Prüfung gegen den Schrank läuft danach getrennt (POST /api/wishlist/{id}/check), damit die
Karte sofort erscheint.
"""

from __future__ import annotations

import ipaddress
import json
import logging
import re
import socket
import time
from datetime import datetime, timezone
from html import unescape
from html.parser import HTMLParser
from io import BytesIO
from typing import Any
from urllib.parse import unquote, urljoin, urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from PIL import Image, ImageOps
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, openai_service
from .auth import get_current_user
from .collections_api import user_accessories, user_fragrances, user_watches
from .config import get_settings
from .database import get_db
from .shared import api_base, decode_b64, full_wardrobe, img_response, profile_dict

log = logging.getLogger("vesti.wishlist")
router = APIRouter()

KINDS = ("clothing", "watch", "accessory", "fragrance")
KIND_LABEL = {"clothing": "Kleidungsstück", "watch": "Uhr", "accessory": "Accessoire", "fragrance": "Duft"}

MAX_PAGE_BYTES = 3 * 1024 * 1024
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_REDIRECTS = 5
TIMEOUT = httpx.Timeout(8.0, connect=5.0)
DEADLINE = 12.0  # Sekunden für eine ganze Seite; manche Shops tröpfeln an Bots endlos
# Wie ein normaler Browser: viele Shops liefern Bots sonst eine leere oder gesperrte Seite.
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "de-DE,de;q=0.9,en;q=0.7",
}


class FetchError(Exception):
    """Die Seite oder das Bild ließ sich nicht laden (gesperrt, nicht erreichbar, kein HTML)."""


# ══════════════════════════════════════════════════════════════
#  Sicher laden: nur öffentliche Adressen, Weiterleitungen einzeln prüfen
# ══════════════════════════════════════════════════════════════


def _check_public(url: str) -> None:
    """Der Server lädt nur öffentliche http(s)-Adressen, nie etwas aus dem eigenen Netz."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise FetchError("Nur http- und https-Links.")
    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise FetchError("Adresse nicht gefunden.") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise FetchError("Diese Adresse ist nicht öffentlich.")


def _fetch(url: str, max_bytes: int, accept: str | None = None) -> tuple[bytes, str, str]:
    """Lädt `url` (höchstens max_bytes). Gibt (Daten, Content-Type, endgültige Adresse) zurück."""
    headers = dict(HEADERS)
    if accept:
        headers["Accept"] = accept
    started = time.monotonic()
    with httpx.Client(timeout=TIMEOUT, headers=headers, follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            _check_public(url)
            with client.stream("GET", url) as resp:
                if resp.is_redirect:
                    location = resp.headers.get("location")
                    if not location:
                        raise FetchError("Weiterleitung ohne Ziel.")
                    url = urljoin(url, location)
                    continue
                if resp.status_code >= 400:
                    raise FetchError(f"Der Shop antwortet mit {resp.status_code}.")
                chunks: list[bytes] = []
                size = 0
                for chunk in resp.iter_bytes():
                    if time.monotonic() - started > DEADLINE:
                        raise FetchError("Der Shop antwortet nicht.")
                    size += len(chunk)
                    if size > max_bytes:
                        break
                    chunks.append(chunk)
                return b"".join(chunks), resp.headers.get("content-type", ""), url
    raise FetchError("Zu viele Weiterleitungen.")


# ══════════════════════════════════════════════════════════════
#  Seite lesen: JSON-LD, Open Graph, Titel, sichtbarer Text
# ══════════════════════════════════════════════════════════════


class _PageParser(HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "template", "head"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.meta: dict[str, str] = {}
        self.jsonld: list[str] = []
        self.title = ""
        self.text: list[str] = []
        self._stack: list[str] = []
        self._in_jsonld = False
        self._in_title = False
        self._buf: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "meta":
            key = (a.get("property") or a.get("name") or a.get("itemprop") or "").lower()
            if key and a.get("content") and key not in self.meta:
                self.meta[key] = a["content"].strip()
            return
        if tag == "link" and a.get("rel", "").lower() == "image_src" and a.get("href"):
            self.meta.setdefault("image_src", a["href"])
            return
        if tag == "script" and "ld+json" in a.get("type", "").lower():
            self._in_jsonld = True
            self._buf = []
        if tag == "title":
            self._in_title = True
        if tag in self.SKIP:
            self._stack.append(tag)

    def handle_endtag(self, tag):
        if tag == "script" and self._in_jsonld:
            self.jsonld.append("".join(self._buf))
            self._in_jsonld = False
        if tag == "title":
            self._in_title = False
        if self._stack and self._stack[-1] == tag:
            self._stack.pop()

    def handle_data(self, data):
        if self._in_jsonld:
            self._buf.append(data)
        elif self._in_title:
            self.title += data
        elif not self._stack:
            t = data.strip()
            if t:
                self.text.append(t)


def _types(node: dict) -> set[str]:
    t = node.get("@type", "")
    return {str(x).lower() for x in (t if isinstance(t, list) else [t])}


def _walk(node: Any):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from _walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v)


def _first_str(value: Any) -> str:
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, list):
        for v in value:
            s = _first_str(v)
            if s:
                return s
    if isinstance(value, dict):
        return _first_str(value.get("name") or value.get("url") or value.get("contentUrl") or "")
    return ""


def _images(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [u for v in value for u in _images(v)]
    if isinstance(value, dict):
        return _images(value.get("contentUrl") or value.get("url") or "")
    return []


def parse_price(value: Any) -> float | None:
    """129.95, "129,95", "1.299,00 €", "1,299.00" → Zahl."""
    if isinstance(value, (int, float)):
        return float(value) if value > 0 else None
    s = re.sub(r"[^\d.,]", "", str(value or ""))
    if not s:
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".") if len(s.rsplit(",", 1)[1]) <= 2 else s.replace(",", "")
    elif s.count(".") > 1 or (s.count(".") == 1 and len(s.rsplit(".", 1)[1]) == 3):
        s = s.replace(".", "")
    try:
        v = float(s)
    except ValueError:
        return None
    return v if v > 0 else None


def _offer(offers: Any) -> tuple[float | None, str]:
    for o in _walk(offers):
        price = o.get("price") or o.get("lowPrice")
        spec = o.get("priceSpecification")
        if price is None and isinstance(spec, (dict, list)):
            for s in _walk(spec):
                if s.get("price") is not None:
                    price, o = s.get("price"), {**o, "priceCurrency": s.get("priceCurrency") or o.get("priceCurrency")}
                    break
        p = parse_price(price)
        if p:
            return p, str(o.get("priceCurrency") or "").upper()[:10]
    return None, ""


def read_page(html: str, base_url: str) -> dict[str, Any]:
    """Was die Seite über das Produkt verrät."""
    parser = _PageParser()
    try:
        parser.feed(html)
    except Exception:  # noqa: BLE001 - kaputtes HTML: nehmen, was bis dahin gelesen ist
        pass

    out: dict[str, Any] = {"name": "", "brand": "", "images": [], "price": None, "currency": "", "description": ""}
    for raw in parser.jsonld:
        try:
            data = json.loads(raw.strip())
        except (ValueError, TypeError):
            continue
        for node in _walk(data):
            if not (_types(node) & {"product", "productgroup", "individualproduct"}):
                continue
            out["name"] = out["name"] or _first_str(node.get("name"))
            out["brand"] = out["brand"] or _first_str(node.get("brand") or node.get("manufacturer"))
            out["images"] += _images(node.get("image"))
            if out["price"] is None:
                out["price"], out["currency"] = _offer(node.get("offers"))
            out["description"] = out["description"] or _first_str(node.get("description"))
            for variant in node.get("hasVariant") or []:
                if isinstance(variant, dict):
                    out["images"] += _images(variant.get("image"))
                    if out["price"] is None:
                        out["price"], out["currency"] = _offer(variant.get("offers"))

    m = parser.meta
    out["name"] = out["name"] or m.get("og:title") or m.get("twitter:title") or parser.title.strip()
    out["brand"] = out["brand"] or m.get("product:brand") or m.get("og:brand") or ""
    out["images"] += [m[k] for k in ("og:image", "og:image:secure_url", "og:image:url", "twitter:image", "image_src") if m.get(k)]
    if out["price"] is None:
        out["price"] = parse_price(m.get("product:price:amount") or m.get("og:price:amount"))
        out["currency"] = (m.get("product:price:currency") or m.get("og:price:currency") or "").upper()[:10]
    out["description"] = out["description"] or m.get("og:description") or m.get("description") or ""
    out["site"] = m.get("og:site_name", "")

    seen: set[str] = set()
    images = []
    for u in out["images"]:
        full = urljoin(base_url, unescape(u.strip()))
        if full.startswith("http") and full not in seen:
            seen.add(full)
            images.append(full)
    out["images"] = images[:4]
    out["name"] = unescape(out["name"]).strip()[:300]
    out["brand"] = unescape(out["brand"]).strip()[:120]
    out["description"] = unescape(re.sub(r"<[^>]+>", " ", out["description"])).strip()[:2000]
    out["text"] = " ".join(parser.text)[:4000]
    return out


# ══════════════════════════════════════════════════════════════
#  Aufräumen mit dem kleinen Modell
# ══════════════════════════════════════════════════════════════


def tidy_with_llm(facts: dict[str, Any], kind_hint: str) -> dict[str, str]:
    """Titel ohne Shopnamen, Marke, Sammlung. Wirft bei Fehlern; der Aufrufer fällt zurück."""
    prompt = f"""Du bekommst Angaben zu einem Produkt, das jemand auf seine Wunschliste setzen will.
Bestimme daraus:
- "name": ein kurzer, sauberer Produktname auf Deutsch oder wie im Shop, OHNE Marke, OHNE Shopnamen,
  ohne "kaufen", Größen, Preise oder Artikelnummern. Beispiel: "Air Max 90 Sneaker" statt
  "Nike Air Max 90 Sneaker low - white | ZALANDO".
- "brand": die Marke des Produkts (nicht der Shop!), in der üblichen Schreibweise, sonst "".
- "kind": genau eins von "clothing" (Kleidung, Schuhe, Gürtel), "watch" (Armbanduhr),
  "accessory" (Schmuck, Taschen, Brillen, Mützen, Schals, Krawatten), "fragrance" (Parfum, Duft).
  Wenn es unklar ist, nimm "{kind_hint}".
- "is_product": false, wenn das offensichtlich kein einzelnes Produkt ist (Startseite,
  Kategorieseite, Fehlerseite, Captcha), sonst true.

Wenn nur die Adresse da ist, lies Marke und Produkt aus dem Pfad der Adresse.

Angaben:
{json.dumps(facts, ensure_ascii=False, indent=1)}

Antworte AUSSCHLIESSLICH mit JSON: {{"name": "...", "brand": "...", "kind": "...", "is_product": true}}"""
    response = openai_service._call_with_retry(model=get_settings().light_model, contents=[prompt])
    data = openai_service._extract_json(response.text or "{}")
    kind = str(data.get("kind", "")).strip()
    return {
        "name": str(data.get("name", "")).strip()[:200],
        "brand": str(data.get("brand", "")).strip()[:120],
        "kind": kind if kind in KINDS else kind_hint,
        "is_product": "false" if data.get("is_product") is False else "true",
    }


# ══════════════════════════════════════════════════════════════
#  Bild: laden, freistellen, verkleinern
# ══════════════════════════════════════════════════════════════


def _download_image(urls: list[str]) -> bytes | None:
    for url in urls:
        try:
            # Kein AVIF anfragen: das kann Pillow 11.1 nicht lesen
            data, ctype, _ = _fetch(url, MAX_IMAGE_BYTES, accept="image/webp,image/jpeg,image/png,image/*;q=0.5")
            with Image.open(BytesIO(data)) as img:
                img.load()
                if min(img.size) < 120:  # Logo oder Platzhalter, kein Produktbild
                    continue
            return data
        except Exception:  # noqa: BLE001
            log.info("Bild nicht ladbar: %s", url, exc_info=False)
    return None


def store_image(raw: bytes) -> tuple[bytes, str, bytes]:
    """Freigestellt wie die Studiobilder; klappt das nicht, das Foto verkleinert."""
    from .cutout import CUT_MIME, studio_cutout, studio_thumbnail
    from .models import _compress_image, _create_thumbnail

    # Fotos aus Shops (WebP, PNG mit Palette, CMYK-JPEG) einmal als PNG normalisieren, damit alle Wege sie lesen können
    try:
        with Image.open(BytesIO(raw)) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGBA")
            if max(img.size) > 1600:
                img.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            buf = BytesIO()
            img.save(buf, format="PNG")
            raw = buf.getvalue()
    except Exception:  # noqa: BLE001
        pass

    cut = studio_cutout(raw)
    if cut:
        return cut, CUT_MIME, studio_thumbnail(cut)
    photo = _compress_image(raw)
    return photo, "image/jpeg", _create_thumbnail(photo)


# ══════════════════════════════════════════════════════════════
#  API
# ══════════════════════════════════════════════════════════════


class WishCreate(BaseModel):
    url: str = ""
    name: str = ""
    brand: str = ""
    kind: str = ""          # Bereich, in dem der Nutzer gerade ist (Hinweis, wenn unklar)
    text: str = ""          # eingefügte Produktbeschreibung oder Begründung eines Vorschlags
    image_base64: str = ""
    image_mime: str = ""
    fit: dict | None = None  # Ergebnis einer bereits gelaufenen Prüfung


class WishUpdate(BaseModel):
    image_base64: str = ""  # eigenes Bild, z. B. ein Screenshot, wenn der Shop keins hergab
    name: str | None = None
    brand: str | None = None
    kind: str | None = None
    price: float | None = None


def _iso(dt: datetime | None) -> str | None:
    return dt.replace(tzinfo=timezone.utc).isoformat() if dt and dt.tzinfo is None else (dt.isoformat() if dt else None)


def _out(request: Request, w: models.WishlistItem) -> dict[str, Any]:
    base = api_base(request)
    stamp = int((w.updated_at or w.created_at or datetime.now()).timestamp())
    has_image = bool(getattr(w, "has_image", False))
    return {
        "id": w.id,
        "kind": w.kind,
        "name": w.name,
        "brand": w.brand,
        "url": w.url,
        "shop": w.shop,
        "price": w.price,
        "currency": w.currency or "EUR",
        "description": w.description,
        "has_image": has_image,
        "image_url": f"{base}/api/wishlist/{w.id}/image?v={stamp}" if has_image else None,
        "thumbnail_url": f"{base}/api/wishlist/{w.id}/thumbnail?v={stamp}" if has_image else None,
        "image_cut": (w.image_mime or "") == "image/webp",
        "fit": w.fit,
        "fit_checked_at": _iso(w.fit_checked_at),
        "created_at": _iso(w.created_at),
    }


def _own(db: Session, user: models.User, wish_id: int) -> models.WishlistItem:
    w = db.get(models.WishlistItem, wish_id)
    if not w or w.user_id != user.id:
        raise HTTPException(status_code=404, detail="Wunsch nicht gefunden.")
    return w


def _shop_name(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    host = re.sub(r"^(www\d?|m|shop|de|en)\.", "", host)
    return host[:120]


URL_RE = re.compile(r"https?://\S+", re.I)


@router.get("/api/wishlist")
def list_wishes(request: Request, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    rows = db.scalars(
        select(models.WishlistItem)
        .where(models.WishlistItem.user_id == user.id)
        .order_by(models.WishlistItem.created_at.desc())
    ).all()
    return [_out(request, w) for w in rows]


@router.post("/api/wishlist")
def create_wish(
    payload: WishCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    """Legt einen Wunsch an: aus einem Link, aus Name und Marke oder aus einer geprüften Beschreibung."""
    kind_hint = payload.kind if payload.kind in KINDS else "clothing"
    url = payload.url.strip()
    if not url:
        found = URL_RE.search(payload.name) or URL_RE.search(payload.text)
        if found and not payload.name.replace(found.group(0), "").strip():
            url = found.group(0)
    if url and not re.match(r"^https?://", url, re.I):
        url = "https://" + url

    page: dict[str, Any] = {}
    blocked = ""
    if url:
        try:
            body, ctype, final_url = _fetch(url, MAX_PAGE_BYTES)
            if "html" not in ctype.lower() and not body.lstrip()[:200].lower().startswith((b"<!doctype", b"<html")):
                raise FetchError("Der Link führt nicht zu einer Webseite.")
            page = read_page(body.decode("utf-8", errors="replace"), final_url)
            url = final_url
        except FetchError as exc:
            blocked = str(exc)
        except httpx.TimeoutException:
            blocked = "Der Shop antwortet nicht."
        except httpx.HTTPError as exc:
            blocked = "Der Shop war nicht erreichbar."
            log.info("Seite nicht ladbar %s: %s", url, exc)

    description = (page.get("description") or payload.text.strip())[:4000]
    name = payload.name.strip() if not URL_RE.fullmatch(payload.name.strip()) else ""
    brand = payload.brand.strip()

    facts = {
        "adresse": unquote(url) if url else "",
        "titel_der_seite": page.get("name", ""),
        "marke_laut_seite": page.get("brand", ""),
        "shop": page.get("site", "") or (_shop_name(url) if url else ""),
        "beschreibung": description[:1500],
        "text_der_seite": page.get("text", "")[:2500],
        "name_vom_nutzer": name,
        "marke_vom_nutzer": brand,
    }
    facts = {k: v for k, v in facts.items() if v}
    if not facts:
        raise HTTPException(status_code=400, detail="Gib einen Link oder einen Namen ein.")

    try:
        tidy = tidy_with_llm(facts, kind_hint)
    except Exception:  # noqa: BLE001 - ohne Modell: die Rohdaten nehmen
        log.warning("Wunschliste: Aufräumen fehlgeschlagen", exc_info=True)
        tidy = {"name": "", "brand": "", "kind": kind_hint, "is_product": "true"}

    final_name = name or tidy["name"] or page.get("name", "")
    final_brand = brand or tidy["brand"] or page.get("brand", "")
    if not final_name and payload.text.strip() and not url:
        # Modell nicht erreichbar: der Anfang der eingefügten Beschreibung als Name
        final_name = re.split(r"[\n.,|]", payload.text.strip())[0][:80].strip()
    if url and page and tidy["is_product"] == "false" and not name:
        raise HTTPException(status_code=422, detail="Auf dieser Seite hat Vesti kein einzelnes Produkt gefunden. Öffne das Teil selbst im Shop und kopier diesen Link.")
    if not final_name:
        raise HTTPException(
            status_code=422,
            detail=(f"{blocked} Gib Name und Marke selbst ein." if blocked else "Vesti hat keinen Namen gefunden. Gib ihn bitte selbst ein."),
        )

    raw_image = None
    if payload.image_base64:
        raw_image = decode_b64(payload.image_base64, "Bilddaten")
    elif page.get("images"):
        raw_image = _download_image(page["images"])

    wish = models.WishlistItem(
        user_id=user.id,
        kind=tidy["kind"],
        name=final_name[:200],
        brand=final_brand[:120],
        url=url[:1000],
        shop=(page.get("site") or (_shop_name(url) if url else ""))[:120],
        price=page.get("price"),
        currency=(page.get("currency") or "EUR")[:10],
        description=description,
    )
    if raw_image:
        try:
            data, mime, thumb = store_image(raw_image)
            wish.image_data, wish.image_mime, wish.thumbnail_data = data, mime, thumb
        except Exception:  # noqa: BLE001
            log.warning("Wunschliste: Bild nicht verwendbar", exc_info=True)
    if payload.fit and isinstance(payload.fit.get("score"), (int, float)):
        wish.fit = payload.fit
        wish.fit_checked_at = datetime.now(timezone.utc).replace(tzinfo=None)

    db.add(wish)
    db.commit()
    db.refresh(wish)
    out = _out(request, wish)
    out["notice"] = f"{blocked} Daten aus der Adresse geschätzt, prüf sie kurz." if blocked else ""
    return out


@router.post("/api/wishlist/{wish_id}/check")
def check_wish(wish_id: int, request: Request, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    """Hält den Wunsch gegen Schrank, Sammlungen und Profil (dieselbe Prüfung wie im Shopping-Feld)."""
    wish = _own(db, user, wish_id)
    lines = [
        f"Art: {KIND_LABEL.get(wish.kind, 'Produkt')}",
        f"Marke: {wish.brand}" if wish.brand else "",
        f"Produkt: {wish.name}",
        f"Preis: {wish.price:.2f} {wish.currency}".replace(".", ",") if wish.price else "",
        f"Shop: {wish.shop}" if wish.shop else "",
        f"Beschreibung: {wish.description}" if wish.description else "",
    ]
    image = wish.image_data
    try:
        result = openai_service.fit_check(
            product_text="\n".join(l for l in lines if l),
            wardrobe=full_wardrobe(db, user.id),
            profile=profile_dict(user),
            image_bytes=bytes(image) if image else None,
            image_mime=wish.image_mime or "image/jpeg",
            watches=user_watches(db, user.id),
            fragrances=user_fragrances(db, user.id),
            accessories=user_accessories(db, user.id),
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Die Prüfung hat nicht geklappt: {exc}")
    wish.fit = result
    wish.fit_checked_at = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()
    db.refresh(wish)
    return _out(request, wish)


@router.patch("/api/wishlist/{wish_id}")
def update_wish(wish_id: int, payload: WishUpdate, request: Request, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    wish = _own(db, user, wish_id)
    if payload.name is not None and payload.name.strip():
        wish.name = payload.name.strip()[:200]
    if payload.brand is not None:
        wish.brand = payload.brand.strip()[:120]
    if payload.kind in KINDS:
        wish.kind = payload.kind
    if payload.price is not None:
        wish.price = payload.price if payload.price > 0 else None
    if payload.image_base64:
        try:
            wish.image_data, wish.image_mime, wish.thumbnail_data = store_image(decode_b64(payload.image_base64, "Bilddaten"))
        except HTTPException:
            raise
        except Exception:  # noqa: BLE001
            raise HTTPException(status_code=400, detail="Mit diesem Bild kann Vesti nichts anfangen.")
    db.commit()
    db.refresh(wish)
    return _out(request, wish)


@router.delete("/api/wishlist/{wish_id}")
def delete_wish(wish_id: int, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    db.delete(_own(db, user, wish_id))
    db.commit()
    return {"ok": True}


@router.get("/api/wishlist/{wish_id}/image")
def wish_image(wish_id: int, db: Session = Depends(get_db)):
    """Öffentlich per ID wie die übrigen Bilder, damit <img> es ohne Token laden kann."""
    wish = db.get(models.WishlistItem, wish_id)
    if not wish or not wish.image_data:
        raise HTTPException(status_code=404, detail="Bild nicht gefunden.")
    return img_response(wish.image_data, wish.image_mime or "image/jpeg")


@router.get("/api/wishlist/{wish_id}/thumbnail")
def wish_thumbnail(wish_id: int, db: Session = Depends(get_db)):
    wish = db.get(models.WishlistItem, wish_id)
    data = wish and (wish.thumbnail_data or wish.image_data)
    if not data:
        raise HTTPException(status_code=404, detail="Bild nicht gefunden.")
    return img_response(data, wish.image_mime or "image/jpeg")
