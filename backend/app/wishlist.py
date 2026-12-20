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
from urllib.parse import parse_qsl, unquote, urljoin, urlparse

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


def category_lists() -> dict[str, list[str]]:
    """Erlaubte Kategorien je Sammlung, dieselben wie in der Sammlung."""
    from .accessories import ACCESSORY_TYPES
    from .categories import CATEGORIES
    from .fragrances import FRAGRANCE_FAMILIES
    from .watches import WATCH_STYLES

    return {"clothing": CATEGORIES, "accessory": ACCESSORY_TYPES, "watch": WATCH_STYLES, "fragrance": FRAGRANCE_FAMILIES}


def clean_category(kind: str, value: str) -> str:
    """Kategorie auf das Vokabular der Sammlung bringen; Unbekanntes wird leer."""
    value = (value or "").strip()
    if not value:
        return ""
    if kind == "clothing":
        from .categories import CATEGORIES, normalize_category

        cat = normalize_category(value)
        if cat in CATEGORIES:
            return cat
        return next((c for c in CATEGORIES if c.lower() == value.lower()), "")
    allowed = category_lists().get(kind, [])
    exact = next((a for a in allowed if a.lower() == value.lower()), None)
    return exact or next((a for a in allowed if value.lower() in a.lower() or a.lower() in value.lower()), "")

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


# Farbe/Variante in der Adresse, z. B. ?colorDisplayCode=09 (Uniqlo), ?variant=123 (Shopify), ?color=navy
_VARIANT_KEY = re.compile(r"colou?r|farbe|variant|swatch|sku|dwvar|style", re.I)
_IMG_URL = re.compile(r"https?://[^\s\"'<>\\]+?\.(?:jpe?g|png|webp)(?:\?[^\s\"'<>\\]*)?", re.I)
_TOKEN_SPLIT = re.compile(r"[_\-.]")


def _variant_values(url: str) -> list[str]:
    return [v for k, v in parse_qsl(urlparse(url).query) if _VARIANT_KEY.search(k) and v and len(v) <= 40]


def _matches_variant(variant: dict, values: list[str]) -> bool:
    """Passt eine JSON-LD-Variante zur Farbe/Variante aus der Adresse?"""
    fields = [str(variant.get(k) or "") for k in ("sku", "productID", "gtin", "gtin13", "mpn", "color", "@id", "url")]
    for value in values:
        v = value.lower()
        for f in fields:
            f = f.lower()
            if f == v or f"variant={v}" in f or f.endswith(f"/{v}") or f.endswith(f"-{v}"):
                return True
    return False


def _variant_image(html: str, default: str, values: list[str]) -> str | None:
    """Bild der gewählten Farbe: viele Shops liefern serverseitig nur das Standardbild und stellen die
    Farbe erst im Browser um, haben die Bilder aller Farben aber im Seitentext. Gesucht wird ein Bild
    wie das Standardbild, das sich nur an einer Stelle unterscheidet und dort den Code trägt
    (…/eugoods_58_465193_3x4.jpg → …/eugoods_09_465193_3x4.jpg)."""
    base = urlparse(default)
    folder, _, name = base.path.rpartition("/")
    tokens = _TOKEN_SPLIT.split(name)
    wanted = {v.lower() for v in values}
    if wanted & {t.lower() for t in tokens}:
        return None  # Standardbild ist schon die gewählte Farbe
    best = None
    for found in _IMG_URL.findall(html.replace("\\/", "/")):
        cand = urlparse(unescape(found))
        if cand.netloc != base.netloc:
            continue
        c_folder, _, c_name = cand.path.rpartition("/")
        c_tokens = _TOKEN_SPLIT.split(c_name)
        if c_folder != folder or len(c_tokens) != len(tokens):
            continue
        diff = [i for i, (a, b) in enumerate(zip(tokens, c_tokens)) if a != b]
        if len(diff) == 1 and c_tokens[diff[0]].lower() in wanted:
            url = f"{cand.scheme}://{cand.netloc}{cand.path}"
            if not cand.query:
                return url
            best = best or url
    return best


_DIGITS = re.compile(r"\d+")
SIBLING_MAX = 2048  # größte Fassung, die wir aus einer Größenreihe nehmen


def _largest_sibling(html: str, url: str) -> str:
    """Dieselbe Bilddatei in größter Fassung, wenn die Seite mehrere Größen anbietet (srcset, CDN-Pfade wie
    /thumbnails/200/… bis /thumbnails/2048/…). Verwandt sind Adressen, die sich in genau einer Zahl
    unterscheiden, und zwar einer Größe (ab 100); Farbcode und Bildposition bleiben so gleich."""
    base = urlparse(url)
    base_nums = _DIGITS.findall(base.path)
    skeleton = _DIGITS.sub("#", base.path)
    best_url, best_size = url, 0
    for found in set(_IMG_URL.findall(html.replace("\\/", "/"))):
        cand = urlparse(unescape(found))
        if cand.netloc != base.netloc or _DIGITS.sub("#", cand.path) != skeleton:
            continue
        nums = _DIGITS.findall(cand.path)
        diff = [(x, y) for x, y in zip(base_nums, nums) if x != y]
        # Genau eine Zahl anders, und beide sehen nach Größe aus (sonst könnte es eine andere Farbe sein)
        if len(diff) != 1 or not all(100 <= int(v) <= 5000 for v in diff[0]):
            continue
        size = int(diff[0][1])
        if size <= SIBLING_MAX and size > best_size:
            best_url, best_size = cand.geturl(), size
    if best_size:
        # größer als das Original? sonst bleibt es
        orig = max([int(n) for n in base_nums if 100 <= int(n) <= 5000] or [0])
        if best_size > orig:
            return best_url
    return url


_SKIP_IMAGE = re.compile(r"logo|icon|sprite|chip|swatch|badge|banner|placeholder|payment|flag|avatar", re.I)


def _candidates(html: str, images: list[str], base_url: str, limit: int = 9) -> list[str]:
    """Produktbilder der Seite (fürs Raster, wenn die Variante nicht eindeutig zu finden war):
    gleicher Server wie das Hauptbild, keine Logos oder Farbfelder, je Pfad einmal."""
    hosts = {urlparse(u).netloc for u in images} or {urlparse(base_url).netloc}
    seen: set[str] = set()
    out: list[str] = []
    for found in [*images, *_IMG_URL.findall(html.replace("\\/", "/"))]:
        u = urlparse(unescape(found))
        if u.netloc not in hosts or _SKIP_IMAGE.search(u.path) or u.path in seen:
            continue
        seen.add(u.path)
        out.append(f"{u.scheme}://{u.netloc}{u.path}" + (f"?{u.query}" if u.query and "width" not in u.query else ""))
        if len(out) >= limit:
            break
    return out


def _variant_context(html: str, values: list[str], limit: int = 5) -> list[str]:
    """Kurze Stellen der Seite rund um den Code aus der Adresse (z. B. "displayCode":"09","name":"SCHWARZ"),
    damit das Modell den Farbnamen der gewählten Variante lesen kann."""
    text = html.replace("\\/", "/")
    snippets: list[str] = []
    for value in values:
        for m in re.finditer(r'["=\s>]' + re.escape(value) + r'["<\s&]', text):
            chunk = re.sub(r"<[^>]+>", " ", text[max(0, m.start() - 160): m.end() + 120])
            chunk = re.sub(r"\s+", " ", chunk).strip()
            if chunk and chunk not in snippets:
                snippets.append(chunk[:300])
            if len(snippets) >= limit:
                return snippets
    return snippets


_PRICE_KEY = re.compile(r'"(?:price|prices|salePrice|currentPrice|finalPrice|priceAmount|amount)"\s*:', re.I)
_NUMBER = re.compile(r"\d{1,5}(?:[.,]\d{1,2})?")
_PRICE_TEXT = re.compile(r"\d{1,5}[.,]\d{2}\s?(?:€|&euro;|EUR)|€\s?\d{1,5}[.,]\d{2}")


def _price_hints(html: str, limit: int = 10) -> list[str]:
    """Preisstellen mit etwas Umgebung, wenn die Produktdaten keinen Preis nennen (Uniqlo, Vagabond …).
    Das Modell wählt daraus den Produktpreis (nicht Versand, nicht Zubehör)."""
    hints: list[str] = []
    # Preis-Schlüssel in eingebetteten Daten zuerst ("price": 160, "prices":{"base":{…"value":24.9}})
    for m in _PRICE_KEY.finditer(html):
        tail = html[m.end(): m.end() + 140]
        if not _NUMBER.search(tail):
            continue
        chunk = re.sub(r"\s+", " ", html[max(0, m.start() - 40): m.end() + 120]).strip()
        if chunk not in hints:
            hints.append(chunk)
        if len(hints) >= limit // 2:
            break
    for m in _PRICE_TEXT.finditer(html):
        chunk = re.sub(r"<[^>]+>", " ", html[max(0, m.start() - 60): m.end() + 20])
        chunk = re.sub(r"\s+", " ", chunk).strip()
        if chunk not in hints:
            hints.append(chunk)
        if len(hints) >= limit:
            break
    return hints


def read_page(html: str, base_url: str) -> dict[str, Any]:
    """Was die Seite über das Produkt verrät."""
    parser = _PageParser()
    try:
        parser.feed(html)
    except Exception:  # noqa: BLE001 - kaputtes HTML: nehmen, was bis dahin gelesen ist
        pass

    out: dict[str, Any] = {"name": "", "brand": "", "images": [], "price": None, "currency": "", "description": ""}
    values = _variant_values(base_url)
    variant_found = False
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
                    if values and _matches_variant(variant, values):
                        # Die Variante aus der Adresse zuerst: ihr Bild, ihr Preis, ihre Farbe
                        out["variant_color"] = _first_str(variant.get("color"))
                        chosen = _images(variant.get("image"))
                        if chosen:
                            out["images"] = chosen + out["images"]
                            variant_found = True
                        price, currency = _offer(variant.get("offers"))
                        if price:
                            out["price"], out["currency"] = price, currency
                    else:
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
    if values and images and not variant_found:
        chosen = _variant_image(html, images[0], values)
        if chosen:
            images = [chosen] + [u for u in images if u != chosen]
            variant_found = True
    # Erstes Bild (das gewünschte, ggf. die gewählte Farbe) in der größten angebotenen Fassung
    if images:
        images[0] = _largest_sibling(html, images[0])
    out["images"] = images[:4]
    if out["price"] is None:
        out["price_hints"] = _price_hints(html)
    out["variant_values"] = values
    out["variant_found"] = variant_found
    out.setdefault("variant_color", "")
    if values:
        out["variant_context"] = _variant_context(html, values)
        if not variant_found:
            out["candidates"] = _candidates(html, images, base_url)
    out["name"] = unescape(out["name"]).strip()[:300]
    out["brand"] = unescape(out["brand"]).strip()[:120]
    out["description"] = unescape(re.sub(r"<[^>]+>", " ", out["description"])).strip()[:2000]
    out["text"] = " ".join(parser.text)[:4000]
    return out


# ══════════════════════════════════════════════════════════════
#  Aufräumen mit dem kleinen Modell
# ══════════════════════════════════════════════════════════════


def tidy_with_llm(facts: dict[str, Any], kind_hint: str, image: bytes | None = None, grid: int = 0) -> dict[str, Any]:
    """Titel ohne Shopnamen, Marke, Sammlung und Farbe. Mit `image` sieht das Modell das Produktbild;
    ist `grid` > 0, ist es ein Raster mit so vielen nummerierten Bildern, aus denen es das der
    gewählten Variante aussucht. Wirft bei Fehlern; der Aufrufer fällt zurück."""
    image_rules = ""
    if image and grid:
        image_rules = f"""
- "image": Das Bild zeigt {grid} nummerierte Produktbilder der Seite. Gib die Nummer des Bildes, das die
  gewählte Variante zeigt (Farbe laut Adresse und "variante_auf_der_seite"); passt keins sicher, 0.
- "color": die Farbe der gewählten Variante."""
    elif image:
        image_rules = """
- "color": die Farbe des Produkts, wie sie auf dem Bild zu sehen ist."""
    lists = category_lists()
    prompt = f"""Du bekommst Angaben zu einem Produkt, das jemand auf seine Wunschliste setzen will.
Bestimme daraus:
- "name": ein kurzer, sauberer Produktname auf Deutsch oder wie im Shop, OHNE Marke, OHNE Shopnamen,
  OHNE Farbe, ohne "kaufen", Größen, Preise oder Artikelnummern. Beispiel: "Air Max 90 Sneaker" statt
  "Nike Air Max 90 Sneaker low - white | ZALANDO".
- "brand": die Marke des Produkts (nicht der Shop!), in der üblichen Schreibweise, sonst "".
- "color": die Farbe der gewählten Variante, kurz auf Deutsch (z. B. "Schwarz", "Dunkelblau", "Ecru").
  Steht in der Adresse eine Farbe oder ein Farbcode (z. B. colorDisplayCode=09), gilt diese Variante;
  den Namen dazu findest du oft in "variante_auf_der_seite" (z. B. "displayCode":"09","name":"SCHWARZ").
  Sonst aus Name, Text oder Bild; unbekannt: "".
- "kind": genau eins von "clothing" (Kleidung, Schuhe, Gürtel), "watch" (Armbanduhr),
  "accessory" (Schmuck, Taschen, Brillen, Mützen, Schals, Krawatten), "fragrance" (Parfum, Duft).
  Wenn es unklar ist, nimm "{kind_hint}".
- "category": genau ein Eintrag aus der Liste zu "kind":
  clothing: {", ".join(lists["clothing"])}
  accessory: {", ".join(lists["accessory"])}
  watch (Stil): {", ".join(lists["watch"])}
  fragrance (Duftfamilie): {", ".join(lists["fragrance"])}
- "price": der aktuelle Preis des Produkts als Zahl (z. B. 24.9), aus "preise_auf_der_seite" oder dem Text;
  nicht Versandkosten, Gutscheine oder andere Produkte. Unbekannt: null.
- "is_product": false, wenn das offensichtlich kein einzelnes Produkt ist (Startseite,
  Kategorieseite, Fehlerseite, Captcha), sonst true.{image_rules}

Wenn nur die Adresse da ist, lies Marke und Produkt aus dem Pfad der Adresse.

Angaben:
{json.dumps(facts, ensure_ascii=False, indent=1)}

Antworte AUSSCHLIESSLICH mit JSON: {{"name": "...", "brand": "...", "color": "...", "kind": "...", "category": "...", "price": null, "is_product": true{', "image": 0' if grid else ''}}}"""
    contents: list[Any] = []
    if image:
        contents.extend(openai_service._image_parts([(image, "image/jpeg")]))
    contents.append(prompt)
    response = openai_service._call_with_retry(model=get_settings().light_model, contents=contents)
    data = openai_service._extract_json(response.text or "{}")
    kind = str(data.get("kind", "")).strip()
    kind = kind if kind in KINDS else kind_hint
    try:
        picked = int(data.get("image") or 0)
    except (TypeError, ValueError):
        picked = 0
    return {
        "name": str(data.get("name", "")).strip()[:200],
        "brand": str(data.get("brand", "")).strip()[:120],
        "color": str(data.get("color", "")).strip()[:80],
        "kind": kind,
        "category": clean_category(kind, str(data.get("category", ""))),
        "price": parse_price(data.get("price")),
        "is_product": "false" if data.get("is_product") is False else "true",
        "image": picked if 0 < picked <= grid else 0,
    }


def _small_jpeg(raw: bytes, long_side: int = 768) -> bytes | None:
    try:
        with Image.open(BytesIO(raw)) as img:
            img = ImageOps.exif_transpose(img).convert("RGB")
            img.thumbnail((long_side, long_side), Image.Resampling.LANCZOS)
            buf = BytesIO()
            img.save(buf, format="JPEG", quality=82)
            return buf.getvalue()
    except Exception:  # noqa: BLE001
        return None


def _candidate_grid(raws: list[bytes]) -> bytes:
    """Bis zu 9 Bilder nummeriert im 3×3-Raster: ein Bild fürs Modell statt neun."""
    from PIL import ImageDraw, ImageFont

    tile = (256, 341)
    cols = 3
    rows = (len(raws) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tile[0], rows * tile[1]), "white")
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.load_default(size=30)
    except TypeError:
        font = ImageFont.load_default()
    for i, raw in enumerate(raws):
        with Image.open(BytesIO(raw)) as img:
            img = img.convert("RGB")
            img.thumbnail(tile, Image.Resampling.LANCZOS)
            x, y = (i % cols) * tile[0], (i // cols) * tile[1]
            sheet.paste(img, (x + (tile[0] - img.width) // 2, y + (tile[1] - img.height) // 2))
        draw.rectangle([x, y, x + 46, y + 40], fill="black")
        draw.text((x + 10, y + 3), str(i + 1), fill="white", font=font)
    buf = BytesIO()
    sheet.save(buf, format="JPEG", quality=82)
    return buf.getvalue()


def _download_many(urls: list[str]) -> list[tuple[str, bytes]]:
    """Mehrere Bilder parallel laden; was nicht klappt oder zu klein ist, fällt weg."""
    from concurrent.futures import ThreadPoolExecutor

    def one(url: str):
        data = _download_image([url])
        return (url, data) if data else None

    with ThreadPoolExecutor(max_workers=6) as pool:
        return [r for r in pool.map(one, urls) if r]


# ══════════════════════════════════════════════════════════════
#  Bild: laden, freistellen, verkleinern
# ══════════════════════════════════════════════════════════════


LARGE = 1200          # so groß fragen wir Bilder an, wenn der Shop die Größe in der Adresse trägt
GOOD_ENOUGH = 600     # ab hier lohnt kein weiteres Suchen
TOO_SMALL = 300       # darunter ist ein Bild nur ein Vorschaubild: weitere Bilder der Seite prüfen

# Größenangaben in Bildadressen (Shopify, Cloudinary, Scene7, Salesforce, imgix, eigene CDNs)
_SIZE_PARAMS_W = {"w", "width", "imwidth", "wid", "sw", "maxwidth", "imagewidth", "size", "resize", "fit-width"}
_SIZE_PARAMS_DROP = {"h", "height", "hei", "sh", "maxheight", "imageheight", "crop", "fit"}


def upsize_url(url: str) -> str:
    """Dieselbe Bildadresse mit großer statt kleiner Größe. Viele Shops legen in og:image nur ein
    Vorschaubild ab (z. B. ?sw=140&sh=140, /w_140/, _140x140.jpg) und liefern dieselbe Datei
    auch groß aus. Ändert nichts, wenn keine Größe zu erkennen ist."""
    from urllib.parse import urlencode

    parsed = urlparse(url)
    path = parsed.path
    # Cloudinary & Co.: /w_140,h_140,c_fill/ → /w_1200/
    path = re.sub(r"(?<=[/,])w_\d+", f"w_{LARGE}", path)
    path = re.sub(r",?h_\d+(?=[,/])", "", path)
    # Shopify: name_140x140.jpg, name_small.jpg, name_140x.jpg → name.jpg (Original)
    path = re.sub(r"_(\d{2,}x\d*|x\d{2,}|pico|icon|thumb|small|compact|medium|large|grande)(@\dx)?(?=\.(?:jpe?g|png|webp|gif)$)", "", path, flags=re.I)
    query = []
    changed_query = False
    for key, value in parse_qsl(parsed.query, keep_blank_values=True):
        k = key.lower()
        if k in _SIZE_PARAMS_W and value.isdigit():
            query.append((key, str(max(LARGE, int(value)))))
            changed_query = changed_query or int(value) < LARGE
        elif k in _SIZE_PARAMS_DROP and (value.isdigit() or k in {"crop", "fit"}):
            changed_query = True
        else:
            query.append((key, value))
    new_query = urlencode(query) if changed_query else parsed.query
    return parsed._replace(path=path, query=new_query).geturl()


def _load_image(url: str) -> tuple[bytes, int] | None:
    """Ein Bild laden; gibt (Daten, längste Seite) zurück oder None."""
    try:
        # Kein AVIF anfragen: das kann Pillow 11.1 nicht lesen
        data, _, _ = _fetch(url, MAX_IMAGE_BYTES, accept="image/webp,image/jpeg,image/png,image/*;q=0.5")
        with Image.open(BytesIO(data)) as img:
            img.load()
            if min(img.size) < 120:  # Logo oder Platzhalter, kein Produktbild
                return None
            return data, max(img.size)
    except Exception:  # noqa: BLE001
        log.info("Bild nicht ladbar: %s", url, exc_info=False)
        return None


def _download_image(urls: list[str]) -> bytes | None:
    """Das Bild in möglichst großer Fassung. Die erste Adresse ist das gewünschte Bild (z. B. die
    gewählte Farbe): von ihr wird zuerst eine große Fassung versucht. Ist es danach immer noch nur
    ein Vorschaubild, werden die weiteren Bilder der Seite geprüft und das größte genommen."""
    best: tuple[bytes, int] | None = None
    for url in urls:
        versions = [u for u in dict.fromkeys([upsize_url(url), url])]
        for version in versions:
            got = _load_image(version)
            if got and (best is None or got[1] > best[1]):
                best = got
            if got and got[1] >= GOOD_ENOUGH:
                break  # groß genug, die kleine Fassung braucht es nicht mehr
        if best and best[1] >= TOO_SMALL:
            return best[0]
    return best[0] if best else None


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
    color: str = ""
    kind: str = ""          # Bereich, in dem der Nutzer gerade ist (Hinweis, wenn unklar)
    text: str = ""          # eingefügte Produktbeschreibung oder Begründung eines Vorschlags
    image_base64: str = ""
    image_mime: str = ""
    fit: dict | None = None  # Ergebnis einer bereits gelaufenen Prüfung


class WishUpdate(BaseModel):
    image_base64: str = ""  # eigenes Bild, z. B. ein Screenshot, wenn der Shop keins hergab
    name: str | None = None
    brand: str | None = None
    color: str | None = None
    category: str | None = None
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
        "color": w.color or "",
        "category": w.category or "",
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
        "farbe_vom_nutzer": payload.color.strip(),
        "gewählte_variante_laut_adresse": page.get("variant_values") or [],
        "farbe_laut_seite": page.get("variant_color", ""),
        "variante_auf_der_seite": page.get("variant_context") or [],
        "preise_auf_der_seite": page.get("price_hints") or [],
    }
    facts = {k: v for k, v in facts.items() if v}
    if not facts:
        raise HTTPException(status_code=400, detail="Gib einen Link oder einen Namen ein.")

    # Bild vorab laden, damit das Modell die Farbe sieht. Ist die Variante aus der Adresse nicht
    # sicher gefunden, sieht es die Bilder der Seite als nummeriertes Raster und wählt eins.
    raw_image = None
    choices: list[tuple[str, bytes]] = []
    if payload.image_base64:
        raw_image = decode_b64(payload.image_base64, "Bilddaten")
    elif page.get("candidates") and len(page["candidates"]) > 1:
        choices = _download_many(page["candidates"])
        raw_image = choices[0][1] if choices else _download_image(page.get("images") or [])
    elif page.get("images"):
        raw_image = _download_image(page["images"])

    model_image, grid = None, 0
    if len(choices) > 1:
        model_image, grid = _candidate_grid([c[1] for c in choices]), len(choices)
    elif raw_image:
        model_image = _small_jpeg(raw_image)

    try:
        tidy = tidy_with_llm(facts, kind_hint, image=model_image, grid=grid)
    except Exception:  # noqa: BLE001 - ohne Modell: die Rohdaten nehmen
        log.warning("Wunschliste: Aufräumen fehlgeschlagen", exc_info=True)
        tidy = {"name": "", "brand": "", "color": "", "kind": kind_hint, "category": "", "is_product": "true", "image": 0}
    if grid and tidy.get("image"):
        raw_image = choices[tidy["image"] - 1][1]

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

    wish = models.WishlistItem(
        user_id=user.id,
        kind=tidy["kind"],
        name=final_name[:200],
        brand=final_brand[:120],
        color=(payload.color.strip() or tidy.get("color") or page.get("variant_color") or "")[:80],
        category=tidy.get("category", "")[:80],
        url=url[:1000],
        shop=(page.get("site") or (_shop_name(url) if url else ""))[:120],
        price=page.get("price") or tidy.get("price"),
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
        f"Art: {KIND_LABEL.get(wish.kind, 'Produkt')}" + (f" ({wish.category})" if wish.category else ""),
        f"Marke: {wish.brand}" if wish.brand else "",
        f"Produkt: {wish.name}",
        f"Farbe: {wish.color}" if wish.color else "",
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
    if payload.color is not None:
        wish.color = payload.color.strip()[:80]
    if payload.category is not None:
        wish.category = clean_category(payload.kind if payload.kind in KINDS else wish.kind, payload.category)[:80]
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


def backfill_categories() -> None:
    """Wünsche ohne Kategorie (vor der Kategorie angelegt) einmal einordnen: ein kurzer Textaufruf
    des kleinen Modells für alle zusammen. Läuft im Hintergrund nach dem Start."""
    from .database import SessionLocal

    try:
        with SessionLocal() as db:
            rows = db.scalars(select(models.WishlistItem).where(models.WishlistItem.category == "")).all()
            if not rows:
                return
            lists = category_lists()
            listing = "\n".join(f'{w.id}: [{w.kind}] {w.brand} {w.name} {w.color}'.strip() for w in rows)
            prompt = f"""Ordne jedes Produkt genau einer Kategorie aus der Liste seiner Sammlung zu.
clothing: {", ".join(lists["clothing"])}
accessory: {", ".join(lists["accessory"])}
watch (Stil): {", ".join(lists["watch"])}
fragrance (Duftfamilie): {", ".join(lists["fragrance"])}

Produkte (id: [Sammlung] Marke Name Farbe):
{listing}

Antworte AUSSCHLIESSLICH mit JSON: {{"<id>": "<Kategorie>", ...}}"""
            response = openai_service._call_with_retry(model=get_settings().light_model, contents=[prompt])
            data = openai_service._extract_json(response.text or "{}")
            done = 0
            for w in rows:
                cat = clean_category(w.kind, str(data.get(str(w.id), "")))
                if cat:
                    w.category = cat
                    done += 1
            db.commit()
            log.info("Wunschliste: %d von %d Wünschen eingeordnet", done, len(rows))
    except Exception:  # noqa: BLE001
        log.warning("Wunschliste: Einordnen älterer Wünsche fehlgeschlagen", exc_info=True)


def refresh_small_images() -> None:
    """Wünsche, deren Bild klein ist (unter GOOD_ENOUGH), einmal in großer Fassung
    neu laden. Läuft nach dem Start im Hintergrund; was sich nicht verbessern lässt, bleibt."""
    from .database import SessionLocal

    fixed = 0
    try:
        with SessionLocal() as db:
            ids = db.scalars(select(models.WishlistItem.id).where(models.WishlistItem.url != "")).all()
        for wish_id in ids:
            with SessionLocal() as db:
                wish = db.get(models.WishlistItem, wish_id)
                if wish is None:
                    continue
                current = 0
                if wish.image_data:
                    try:
                        with Image.open(BytesIO(bytes(wish.image_data))) as img:
                            current = max(img.size)
                    except Exception:  # noqa: BLE001
                        current = 0
                if current >= GOOD_ENOUGH:
                    continue
                try:
                    body, _, final_url = _fetch(wish.url, MAX_PAGE_BYTES)
                    page = read_page(body.decode("utf-8", errors="replace"), final_url)
                    raw = _download_image(page.get("images") or [])
                except Exception:  # noqa: BLE001
                    continue
                if not raw:
                    continue
                with Image.open(BytesIO(raw)) as img:
                    if max(img.size) <= current * 1.2:
                        continue
                wish.image_data, wish.image_mime, wish.thumbnail_data = store_image(raw)
                db.commit()
                fixed += 1
        if fixed:
            log.info("Wunschliste: %d kleine Bilder durch große ersetzt", fixed)
    except Exception:  # noqa: BLE001
        log.warning("Wunschliste: Bilder auffrischen fehlgeschlagen", exc_info=True)


def backfill_prices() -> None:
    """Wünsche mit Link, aber ohne Preis: Seite neu lesen; nennt sie keinen Preis in den Produktdaten,
    wählt das kleine Modell ihn aus den Preisstellen (ein kurzer Textaufruf je Wunsch)."""
    from .database import SessionLocal

    done = 0
    try:
        with SessionLocal() as db:
            ids = db.scalars(select(models.WishlistItem.id).where(
                models.WishlistItem.url != "", models.WishlistItem.price.is_(None))).all()
        for wish_id in ids:
            with SessionLocal() as db:
                wish = db.get(models.WishlistItem, wish_id)
                try:
                    body, _, final_url = _fetch(wish.url, MAX_PAGE_BYTES)
                    page = read_page(body.decode("utf-8", errors="replace"), final_url)
                except Exception:  # noqa: BLE001
                    continue
                price, currency = page.get("price"), page.get("currency") or "EUR"
                if price is None and page.get("price_hints"):
                    prompt = f"""Produkt: {wish.brand} {wish.name} ({wish.color}). Adresse: {wish.url}
Preisstellen auf der Seite:
{json.dumps(page["price_hints"], ensure_ascii=False, indent=1)}
Welcher ist der aktuelle Preis dieses Produkts (nicht Versand, nicht andere Produkte)?
Antworte AUSSCHLIESSLICH mit JSON: {{"price": 24.9}} oder {{"price": null}}"""
                    try:
                        response = openai_service._call_with_retry(model=get_settings().light_model, contents=[prompt])
                        price = parse_price((openai_service._extract_json(response.text or "{}")).get("price"))
                    except Exception:  # noqa: BLE001
                        price = None
                if price:
                    wish.price, wish.currency = price, currency[:10]
                    db.commit()
                    done += 1
        if done:
            log.info("Wunschliste: %d Preise nachgetragen", done)
    except Exception:  # noqa: BLE001
        log.warning("Wunschliste: Preise nachtragen fehlgeschlagen", exc_info=True)


def startup_maintenance() -> None:
    backfill_categories()
    refresh_small_images()
    backfill_prices()
