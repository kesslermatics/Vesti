"""Duftpyramide aus einer echten Quelle statt aus dem Gedächtnis des Modells.

Ein Sprachmodell "kennt" viele Düfte nur ungefähr und füllt Lücken mit plausiblen, aber
falschen Noten. Darum schlagen wir nach: Über die Websuche von OpenRouter (Exa, beschränkt
auf Parfumo und Fragrantica) bekommt das Modell Auszüge der passenden Duftseite und zieht
daraus Pyramide, Duftrichtung und Eckdaten. Parfumo erlaubt das ausdrücklich
(robots.txt: ``Content-Signal: ai-input=yes``); wir rufen einzelne Seiten ab, wenn ein Duft
erfasst oder neu nachgeschlagen wird, und bauen keine Kopie der Datenbank.

Zur Sicherheit wird jede Note gegen den Text der Quellseite geprüft. Was dort nicht steht,
fliegt raus; bleibt zu wenig übrig, gilt der Duft als nicht gefunden.
"""

from __future__ import annotations

import json
import re
import unicodedata
from typing import Any
from urllib.parse import unquote, urlparse

from .config import get_settings
from .fragrances import FRAGRANCE_LONGEVITIES, FRAGRANCE_OCCASIONS, FRAGRANCE_SEASONS, FRAGRANCE_SILLAGES, FRAGRANCE_TIMES

SOURCE_DOMAINS = ["parfumo.de", "fragrantica.de", "fragrantica.com"]
MIN_VERIFIED_SHARE = 0.75


def _norm(text: str) -> str:
    """Kleinbuchstaben, ohne Akzente und Sonderzeichen – für den Abgleich mit der Quelle."""
    text = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def _url_key(url: str) -> str:
    """Vergleichbare Form einer URL: dekodiert, ohne Protokoll/www, ohne Schrägstrich am Ende."""
    u = unquote(unquote(str(url or ""))).strip().lower()
    u = re.sub(r"^https?://(www\.)?", "", u)
    return u.rstrip("/")


def _domain(url: str) -> str:
    host = urlparse(url or "").netloc.lower()
    return host[4:] if host.startswith("www.") else host


def _citations(message: Any) -> list[dict[str, str]]:
    """Die von der Suche gelieferten Seiten (URL, Titel, Auszug) aus der Antwort."""
    raw = getattr(message, "annotations", None) or (getattr(message, "model_extra", None) or {}).get("annotations") or []
    pages = []
    for ann in raw:
        data = ann.model_dump() if hasattr(ann, "model_dump") else dict(ann)
        cite = data.get("url_citation") or {}
        if cite.get("url"):
            pages.append({"url": cite["url"], "title": cite.get("title") or "", "content": cite.get("content") or ""})
    return pages


def _extract_json(text: str) -> dict[str, Any]:
    match = re.search(r"\{.*\}", text or "", re.S)
    if not match:
        return {}
    try:
        return json.loads(match.group(0))
    except json.JSONDecodeError:
        return {}


def _str_list(value: Any) -> list[str]:
    if isinstance(value, str):
        value = [v for v in value.split(",")]
    if not isinstance(value, list):
        return []
    seen, out = set(), []
    for v in value:
        s = str(v).strip()
        if s and _norm(s) not in seen:
            seen.add(_norm(s))
            out.append(s)
    return out


def _float(value: Any) -> float | None:
    try:
        return round(float(str(value).replace(",", ".")), 2) if value not in (None, "") else None
    except ValueError:
        return None


def _int(value: Any) -> int | None:
    digits = re.sub(r"[^\d]", "", str(value or ""))
    return int(digits) if digits else None


COMMUNITY_KEYS = {"longevity": "haltbarkeit", "sillage": "sillage", "bottle": "flakon", "value": "preis leistung"}


def longevity_level(score: float) -> str:
    """Parfumo-Haltbarkeit (0–10) auf Vestis Stufen."""
    if score >= 8:
        return FRAGRANCE_LONGEVITIES[3]
    if score >= 7:
        return FRAGRANCE_LONGEVITIES[2]
    if score >= 5:
        return FRAGRANCE_LONGEVITIES[1]
    return FRAGRANCE_LONGEVITIES[0]


def sillage_level(score: float) -> str:
    """Parfumo-Sillage (0–10) auf Vestis Stufen."""
    if score >= 8.5:
        return FRAGRANCE_SILLAGES[4]
    if score >= 7.5:
        return FRAGRANCE_SILLAGES[3]
    if score >= 6:
        return FRAGRANCE_SILLAGES[2]
    if score >= 4:
        return FRAGRANCE_SILLAGES[1]
    return FRAGRANCE_SILLAGES[0]


def _score_on_page(label: str, score: float, text: str) -> bool:
    """Steht "Haltbarkeit 8.4" (bzw. 8,4) so auf der Seite?"""
    shown = f"{score:.1f}".rstrip("0").rstrip(".")
    return f"{label} {_norm(shown)}" in text


VERIFIED_MARKERS = ("quellenbasiert & gepruft", "source backed & verified", "quellenbasiert gepruft", "source backed verified")


def _version_year(title: str) -> int | None:
    years = re.findall(r"\b(19[5-9]\d|20[0-4]\d)\b", title or "")
    return int(years[0]) if years else None


def _lookup_once(brand: str, name: str, concentration: str = "", year: int | None = None, line: str = "") -> dict[str, Any]:
    """Schlägt einen Duft nach. Liefert immer ein Dict mit ``found``; bei Erfolg zusätzlich
    Noten, Duftrichtung, Eckdaten, die Quelle und – falls es den Duft in mehreren Versionen
    gibt – alle Versionen, damit der Nutzer seine wählen kann. ``year`` ist das Jahr der
    Version, die der Nutzer besitzt (falls bekannt)."""
    from .openai_service import _get_client  # spät importieren: vermeidet Zyklen

    if not (brand or "").strip() or not (name or "").strip():
        return {"found": False, "reason": "Haus oder Name fehlt."}

    wanted = " ".join(p for p in [brand, name, line, concentration] if p).strip()
    year_hint = f"\nGesucht ist die Version von {year}." if year else ""
    prompt = f"""Gesucht ist die Duftseite für: "{wanted}".{year_hint}

Nutze NUR die Suchergebnisse, nicht dein Vorwissen.
- Wähle die Seite, deren Name und Konzentration genau passen. Flanker mit Zusatz im Namen
  (z. B. "Intense", "Elixir", "Extreme", "Eau Fraîche", "Collector") sind ANDERE Düfte.
- Gibt es denselben Duft in mehreren Versionen (verschiedene Jahre/Neuauflagen), liste ALLE
  in "versions" auf. Wähle die Version des genannten Jahres; ohne Jahr die NEUESTE Version.
- Bevorzuge parfumo.de vor parfumo.com vor Fragrantica. Übernimm die Noten WÖRTLICH so, wie
  sie auf der gewählten Seite stehen – nicht übersetzen, nichts ergänzen, nichts weglassen.
- Nennt die Seite die Noten ohne Kopf/Herz/Basis, trage sie in "notes_without_pyramid" ein.
- Steht keine passende Seite in den Ergebnissen, setze "found" auf false.
- "community": NUR die Werte aus dem Bewertungsblock der gewählten Parfumo-Seite
  (Haltbarkeit, Sillage, Flakon, Preis-Leistung, jeweils Wert von 10 und Anzahl Bewertungen).
  Bei Fragrantica oder ohne diesen Block: alles null.
- "wear": Wann man den Duft trägt – NUR aus Rezensionen und Beschreibungen GENAU DIESES Dufts
  in den Suchergebnissen, und nur was mindestens zwei Stimmen klar sagen. Nichts aus Vorwissen.
  seasons aus: {", ".join(FRAGRANCE_SEASONS)}
  time_of_day einer aus: {", ".join(FRAGRANCE_TIMES)} (oder leer)
  occasions aus: {", ".join(FRAGRANCE_OCCASIONS)}
  summary: ein Satz auf Deutsch (höchstens 140 Zeichen), was die Rezensionen dazu sagen.
  reviews_used: wie viele Rezensionen du dafür gelesen hast. Ohne Rezensionen: alles leer, 0.

Antworte NUR mit JSON:
{{
  "found": true/false,
  "source_url": "URL der gewählten Seite aus den Suchergebnissen",
  "matched_name": "Name wie auf der Seite",
  "concentration": "",
  "year": null,
  "perfumer": "",
  "top_notes": [], "heart_notes": [], "base_notes": [],
  "notes_without_pyramid": [],
  "accords": ["Duftrichtung / Hauptakkorde wie auf der Seite"],
  "rating": null, "rating_scale": 10, "rating_count": null,
  "production": "noch erhältlich | eingestellt | unbekannt",
  "community": {{
    "longevity": {{"score": null, "votes": null}},
    "sillage": {{"score": null, "votes": null}},
    "bottle": {{"score": null, "votes": null}},
    "value": {{"score": null, "votes": null}}
  }},
  "wear": {{
    "seasons": [], "time_of_day": "", "occasions": [],
    "summary": "", "reviews_used": 0
  }},
  "versions": [{{"label": "z. B. Dior Homme Sport (2008) Eau de Toilette", "year": 2008, "url": "..."}}]
}}"""

    response = _get_client().chat.completions.create(
        model=get_settings().model,
        # Die Websuche nimmt die Nutzer-Nachricht als Suchanfrage: darum dort nur die kurze
        # Suchzeile, die Anweisungen stehen in der System-Nachricht.
        messages=[
            {"role": "system", "content": prompt},
            {"role": "user", "content": f"{wanted} {year or ''} Duftnoten Haltbarkeit Sillage Rezensionen".replace("  ", " ")},
        ],
        extra_body={"plugins": [{"id": "web", "engine": "exa", "max_results": 6, "include_domains": SOURCE_DOMAINS}]},
    )
    message = response.choices[0].message if response.choices else None
    pages = _citations(message) if message else []
    data = _extract_json(message.content if message else "")
    cost = getattr(response.usage, "cost", None) if response.usage else None
    urls = {_url_key(p["url"]) for p in pages}

    # Versionen nur aus tatsächlich gelieferten Seiten; je Jahr eine, die deutsche Seite zuerst.
    versions: dict[int, dict[str, Any]] = {}
    for v in data.get("versions") or []:
        if not isinstance(v, dict) or _url_key(v.get("url", "")) not in urls:
            continue
        v_year = _int(v.get("year")) or _version_year(v.get("label", ""))
        if not v_year:
            continue
        if v_year not in versions or "parfumo.de" in str(v.get("url")):
            versions[v_year] = {"label": str(v.get("label") or "").strip(), "year": v_year, "url": next((p["url"] for p in pages if _url_key(p["url"]) == _url_key(v["url"])), v["url"])}
    version_list = sorted(versions.values(), key=lambda v: v["year"])

    if not data.get("found"):
        return {"found": False, "reason": "Keine passende Seite gefunden.", "versions": version_list, "cost": cost}

    # Die Quelle muss eine der tatsächlich gelieferten Seiten sein – keine erfundene URL.
    source = next((p for p in pages if _url_key(p["url"]) == _url_key(data.get("source_url", ""))), None)
    if source is None:
        return {"found": False, "reason": "Die genannte Quelle war nicht unter den Suchergebnissen.", "versions": version_list, "cost": cost}

    page_text = _norm(source["title"] + " " + source["content"])

    def verified(notes: list[str]) -> tuple[list[str], list[str]]:
        ok, dropped = [], []
        for n in notes:
            (ok if _norm(n) and _norm(n) in page_text else dropped).append(n)
        return ok, dropped

    keys = ("top_notes", "heart_notes", "base_notes", "notes_without_pyramid")

    def check(source_data: dict[str, Any]) -> tuple[dict, int, int]:
        tiers = {k: _str_list(source_data.get(k)) for k in keys}
        result = {k: verified(v) for k, v in tiers.items()}
        return result, sum(len(v) for v in tiers.values()), sum(len(ok) for ok, _ in result.values())

    checked, total, kept = check(data)
    if (total == 0 or kept / total < MIN_VERIFIED_SHARE) and source["content"]:
        # Zweiter Versuch ohne Suche: die Seite liegt vor, nur wörtlich abschreiben lassen.
        # (Passiert, wenn das Modell z. B. englische Noten eigenmächtig übersetzt hat.)
        retry = _get_client().chat.completions.create(
            model=get_settings().model,
            messages=[{"role": "user", "content": f"""Hier ist der Text einer Duftseite. Kopiere die Duftnoten
ZEICHENGENAU so, wie sie dort stehen (gleiche Sprache, nicht übersetzen, nichts ergänzen).
Antworte NUR mit JSON: {{"top_notes": [], "heart_notes": [], "base_notes": [], "notes_without_pyramid": []}}

--- Seitentext ---
{source["content"][:6000]}"""}],
        )
        retry_data = _extract_json(retry.choices[0].message.content if retry.choices else "")
        if retry.usage and getattr(retry.usage, "cost", None) and cost is not None:
            cost += retry.usage.cost
        checked, total, kept = check(retry_data)
    if total == 0 or kept / total < MIN_VERIFIED_SHARE:
        return {"found": False, "reason": "Die Noten ließen sich auf der Quellseite nicht bestätigen.", "source_url": source["url"], "versions": version_list, "cost": cost}

    def tidy(notes: list[str]) -> list[str]:
        return [n[:1].upper() + n[1:] for n in notes]

    top, heart, base = (tidy(checked[k][0]) for k in ("top_notes", "heart_notes", "base_notes"))
    flat = tidy(checked["notes_without_pyramid"][0])
    layout = "pyramid"
    if flat and not (top or heart or base):
        # Die Quelle kennt keine Pyramide: als Liste speichern (in heart_notes, Layout "linear").
        layout, heart = "linear", flat

    rating = _float(data.get("rating"))
    scale = _float(data.get("rating_scale")) or 10
    if rating is not None and scale and scale != 10:
        rating = round(rating * 10 / scale, 1)
    if rating is not None and not 0 < rating <= 10:
        rating = None

    accords, _ = verified(_str_list(data.get("accords")))

    # Community-Werte: nur übernehmen, was wörtlich auf der Quellseite steht.
    community: dict[str, Any] = {}
    raw_comm = data.get("community") if isinstance(data.get("community"), dict) else {}
    for key, label in COMMUNITY_KEYS.items():
        entry = raw_comm.get(key) if isinstance(raw_comm.get(key), dict) else {}
        score = _float(entry.get("score"))
        if score is not None and 0 < score <= 10 and _score_on_page(label, score, page_text):
            community[key] = {"score": score, "votes": _int(entry.get("votes"))}

    # "Wann tragen" aus Rezensionen: nur Werte aus Vestis Listen, nur mit Rezensionen als Grundlage.
    raw_wear = data.get("wear") if isinstance(data.get("wear"), dict) else {}
    source_path = _url_key(source["url"])
    reviews = [p for p in pages if "rezension" in p["url"].lower() and source_path.split("/rezension")[0] in _url_key(p["url"])]
    wear: dict[str, Any] = {}
    if reviews or (_int(raw_wear.get("reviews_used")) or 0) >= 2:
        seasons = [x for x in _str_list(raw_wear.get("seasons")) if x in FRAGRANCE_SEASONS]
        occasions = [x for x in _str_list(raw_wear.get("occasions")) if x in FRAGRANCE_OCCASIONS]
        time_of_day = str(raw_wear.get("time_of_day") or "").strip()
        wear = {
            "seasons": seasons,
            "occasions": occasions[:5],
            "time_of_day": time_of_day if time_of_day in FRAGRANCE_TIMES else "",
            "summary": str(raw_wear.get("summary") or "").strip()[:180],
            "reviews_used": max(len(reviews), _int(raw_wear.get("reviews_used")) or 0),
        }
        if not (wear["seasons"] or wear["occasions"] or wear["time_of_day"] or wear["summary"]):
            wear = {}
    production = str(data.get("production") or "").strip().lower()
    found_year = _int(data.get("year")) or _version_year(source["title"])

    return {
        "found": True,
        "source": _domain(source["url"]),
        "source_url": source["url"],
        "source_verified": any(m in page_text for m in (_norm(x) for x in VERIFIED_MARKERS)),
        "matched_name": str(data.get("matched_name") or ""),
        "concentration": str(data.get("concentration") or ""),
        "year": found_year,
        "perfumer": str(data.get("perfumer") or ""),
        "notes_layout": layout,
        "top_notes": top,
        "heart_notes": heart,
        "base_notes": base,
        "accords": accords[:8],
        "rating": rating,
        "rating_count": _int(data.get("rating_count")),
        "production": production if production in {"noch erhältlich", "eingestellt"} else "",
        "community": {**community, **({"wear": wear} if wear else {})},
        # Abgeleitet für Vestis Felder (nur wenn die Quelle etwas hergibt)
        "longevity": longevity_level(community["longevity"]["score"]) if "longevity" in community else "",
        "sillage": sillage_level(community["sillage"]["score"]) if "sillage" in community else "",
        "seasons": wear.get("seasons", []),
        "occasions": wear.get("occasions", []),
        "time_of_day": wear.get("time_of_day", ""),
        # Mehrere Versionen und keine passt sicher zum Jahr des Nutzers: nachfragen.
        "versions": version_list if len(version_list) > 1 else [],
        "dropped_notes": [n for _, d in checked.values() for n in d],
        "cost": cost,
    }


def lookup_fragrance(brand: str, name: str, concentration: str = "", year: int | None = None, line: str = "") -> dict[str, Any]:
    """Wie ``_lookup_once`` – ohne Jahr gilt aber immer die NEUESTE Version eines Dufts.
    Hat die erste Suche eine ältere Version gegriffen, wird die neueste gezielt nachgeladen.
    Die übrigen Versionen bleiben in ``versions``, damit man umstellen kann."""
    first = _lookup_once(brand, name, concentration, year, line)
    if year or not first.get("versions"):
        return first
    newest = max(v["year"] for v in first["versions"])
    if first.get("found") and first.get("year") == newest:
        return first
    second = _lookup_once(brand, name, concentration, newest, line)
    if not second.get("found"):
        return first
    known = {v["year"]: v for v in first["versions"]}
    known.update({v["year"]: v for v in second.get("versions") or []})
    second["versions"] = sorted(known.values(), key=lambda v: v["year"])
    second["cost"] = (first.get("cost") or 0) + (second.get("cost") or 0)
    return second
