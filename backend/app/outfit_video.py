"""Outfits aus einem Video oder aus Bildern lesen (z. B. Bildschirmaufnahme eines Reels, Screenshots).

Bilder überspringen Schritt 1 und 2: jedes Bild ist direkt ein Standbild (shots_from_images).

Pipeline:
1. Schnitte finden: höchstens 12 Bilder pro Sekunde werden auf eine kleine Signatur verkleinert.
   Ändern sich einzelne Bildteile stark (Kacheln, nicht der Mittelwert: oft wechselt nur das
   Oberteil), beginnt eine neue Einstellung. Sehr kurze Einstellungen sind Überblendungen.
2. Pro Einstellung ein Standbild (die Mitte). Fast identische Standbilder (Reels laufen oft zweimal
   durch) werden vorab zusammengefasst; gleiche Outfits aus anderem Blickwinkel fasst das Modell
   zusammen, das trennen Pixel nicht sicher.
3. Je 4 Standbilder kommen nummeriert in ein Rasterbild: Gemini rechnet pro Bild einen festen Betrag
   ab, ein Raster kostet so ein Viertel. Das Modell nennt pro Outfit jedes Teil mit Rahmen, daraus
   werden Ausschnitte fürs Anzeigen und für die Wunschliste.

Kosten (gemessen, Gemini 3.8 Flash): ein 5-s-Reel mit 9 Outfits ≈ 1,4 Cent.
PyAV bringt sein eigenes ffmpeg mit, im Docker-Image braucht es kein Systempaket.
"""

from __future__ import annotations

import base64
import io
import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

import numpy as np
from PIL import Image, ImageDraw, ImageFont

log = logging.getLogger("vesti.outfit_video")

MAX_SECONDS = 180          # längere Videos werden nach 3 Minuten abgeschnitten
MAX_SHOTS = 160            # Standbilder höchstens (≈ 100+ Outfits)
SAMPLE_FPS = 12.0          # mehr Bilder pro Sekunde braucht das Finden von Schnitten nicht
SIG_SIZE = (48, 84)        # Signatur fürs Vergleichen (Breite, Höhe), Hochformat
CUT_MIN = 18.0             # Farbdifferenz der stärker veränderten Kacheln (0–255), ab der ein Schnitt zählt
CUT_NOISE = 4.0            # … und mindestens so viel mal das übliche Rauschen (Bewegung im Video)
SAME_SHOT = 8.0            # nur fast identische Standbilder vorab zusammenfassen
MIN_SHOT_SAMPLES = 2       # kürzere Einstellungen sind Überblendungen
FRAME_LONG_SIDE = 960      # gespeichertes Standbild
TILE = (432, 768)          # ein Standbild im Raster fürs Modell
PER_GRID = 4               # Standbilder pro Rasterbild (2 × 2)
PER_CALL = 24              # Standbilder pro Modellaufruf (6 Rasterbilder)

SLOTS = ["Kopfbedeckung", "Brille", "Oberteil", "Mittellage", "Jacke", "Hose", "Rock/Kleid",
         "Schuhe", "Gürtel", "Tasche", "Uhr", "Schmuck", "Sonstiges"]
KIND_CODES = {"c": "clothing", "a": "accessory", "w": "watch"}


def _to_jpeg(img: Image.Image, quality: int = 85) -> bytes:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


@dataclass
class Shot:
    start: float                       # Sekunden
    data: bytes                        # Standbild als JPEG (lange Seite FRAME_LONG_SIDE); spart Speicher
    sig: np.ndarray
    times: list[float] = field(default_factory=list)  # alle Stellen, an denen es vorkommt

    @property
    def image(self) -> Image.Image:
        return Image.open(io.BytesIO(self.data))

    def jpeg(self) -> bytes:
        return self.data


def _cut_score(a: np.ndarray, b: np.ndarray) -> float:
    """Unterschied der am stärksten veränderten Bildteile (90. Perzentil von 7×6 Kacheln)."""
    d = np.abs(a - b).mean(axis=2)
    h, w = d.shape
    blocks = d[: h // 7 * 7, : w // 6 * 6].reshape(7, h // 7, 6, w // 6).mean(axis=(1, 3))
    return float(np.percentile(blocks, 90))


def _frame_image(frame, width: int, height: int) -> Image.Image:
    scale = min(1.0, FRAME_LONG_SIDE / max(width, height))
    img = frame.to_image(width=max(2, round(width * scale)), height=max(2, round(height * scale)))
    rotation = getattr(frame, "rotation", 0) or 0
    return img.rotate(rotation, expand=True) if rotation else img


def find_shots(path: str) -> tuple[list[Shot], dict]:
    """Einstellungen mit je einem Standbild; fast identische schon zusammengefasst."""
    import av

    container = av.open(path)
    stream = container.streams.video[0]
    stream.thread_type = "AUTO"
    width, height = stream.codec_context.width, stream.codec_context.height

    raw: list[Shot] = []
    current: list[tuple[float, Image.Image, np.ndarray]] = []  # laufende Einstellung
    samples = 0
    last_t = -1.0
    prev = None
    recent: list[float] = []

    def close_shot() -> None:
        if len(current) >= MIN_SHOT_SAMPLES:
            _, img, sig = current[len(current) // 2]
            raw.append(Shot(start=current[0][0], data=_to_jpeg(img), sig=sig, times=[current[0][0]]))

    try:
        for frame in container.decode(stream):
            t = float(frame.time or 0.0)
            if t > MAX_SECONDS or len(raw) >= MAX_SHOTS * 2:
                break
            if last_t >= 0 and t - last_t < 1.0 / SAMPLE_FPS - 1e-3:
                continue
            last_t = t
            samples += 1
            sig = frame.to_ndarray(width=SIG_SIZE[0], height=SIG_SIZE[1], format="rgb24").astype(np.float32)
            if getattr(frame, "rotation", 0):
                sig = np.ascontiguousarray(np.rot90(sig, k=round(frame.rotation / 90) % 4))
            if prev is not None:
                score = _cut_score(sig, prev) if sig.shape == prev.shape else 999.0
                noise = float(np.median(recent)) if recent else 0.0
                if score > max(CUT_MIN, CUT_NOISE * noise):
                    close_shot()
                    current, recent = [], []
                else:
                    recent = (recent + [score])[-15:]
            current.append((t, _frame_image(frame, width, height), sig))
            if len(current) > 32:  # lange Einstellungen ausdünnen, damit der Speicher klein bleibt
                current = current[::2]
            prev = sig
        close_shot()
    finally:
        container.close()

    unique: list[Shot] = []
    for shot in raw:
        same = next((u for u in unique if u.sig.shape == shot.sig.shape and _cut_score(u.sig, shot.sig) < SAME_SHOT), None)
        if same:
            same.times.append(shot.start)
        else:
            unique.append(shot)

    stats = {"seconds": round(max(last_t, 0), 1), "samples": samples, "shots": len(raw), "unique": len(unique)}
    return unique[:MAX_SHOTS], stats


MAX_IMAGES = 30            # Bilder pro Upload


def shots_from_images(paths: list[str]) -> tuple[list[Shot], dict]:
    """Jedes Bild wird ein Standbild. Unlesbare Dateien werden übersprungen."""
    from PIL import ImageOps

    shots: list[Shot] = []
    skipped = 0
    for path in paths[:MAX_IMAGES]:
        try:
            with Image.open(path) as src:
                img = ImageOps.exif_transpose(src).convert("RGB")
        except Exception:  # noqa: BLE001 - z. B. HEIC ohne Umwandlung
            skipped += 1
            continue
        img.thumbnail((FRAME_LONG_SIDE, FRAME_LONG_SIDE), Image.Resampling.LANCZOS)
        sig = np.asarray(img.resize(SIG_SIZE, Image.Resampling.BILINEAR), dtype=np.float32)
        shots.append(Shot(start=0.0, data=_to_jpeg(img), sig=sig, times=[]))
    return shots, {"source": "images", "images": len(shots), "skipped": skipped, "unique": len(shots)}


# ══════════════════════════════════════════════════════════════
#  Outfits erkennen
# ══════════════════════════════════════════════════════════════


def _grid(shots: list[Shot], first_number: int) -> bytes:
    """Bis zu 4 Standbilder im 2×2-Raster, jedes mit seiner Nummer oben links."""
    cols = 2
    rows = (len(shots) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * TILE[0], rows * TILE[1]), "white")
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.load_default(size=44)
    except TypeError:
        font = ImageFont.load_default()
    for i, shot in enumerate(shots):
        tile = shot.image.copy()
        tile.thumbnail(TILE, Image.Resampling.LANCZOS)
        x, y = (i % cols) * TILE[0], (i // cols) * TILE[1]
        sheet.paste(tile, (x + (TILE[0] - tile.width) // 2, y + (TILE[1] - tile.height) // 2))
        draw.rectangle([x, y, x + 96, y + 60], fill="black")
        draw.text((x + 12, y + 6), str(first_number + i), fill="white", font=font)
    buf = io.BytesIO()
    sheet.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def _prompt(first: int, last: int) -> str:
    from .accessories import ACCESSORY_TYPES
    from .categories import CATEGORIES

    return f"""Du bist ein erfahrener Modeexperte. Du siehst Standbilder {first} bis {last} aus einem Outfit-Video oder
Fotos, je mit ihrer Nummer oben links (bis zu vier Standbilder pro Bild, im Raster angeordnet).

1. Fasse Standbilder zusammen, die DASSELBE Outfit zeigen (gleiche Teile, auch bei anderer Pose oder
   anderem Ausschnitt). Unterscheidet sich ein Teil, ist es ein anderes Outfit. Zeigt ein Standbild
   mehrere Personen, ist jede Person ein eigenes Outfit (mit derselben Nummer).
2. Liste für jedes Outfit JEDES sichtbare Teil (Kopfbedeckung, Brille, Oberteil, Mittellage, Jacke, Hose,
   Schuhe, Gürtel, Tasche, Uhr, Schmuck). Nichts erfinden, was nicht zu sehen ist.
3. Standbilder ohne erkennbares Outfit (Text, Logo, Nahaufnahme ohne Kleidung) weglassen.

Jedes Teil als Liste: [slot, kind, category, name, color, material, fit, brand, box]
- slot: {", ".join(SLOTS)}
- kind: c = Kleidung (auch Schuhe, Cap, Mütze, Gürtel), a = Accessoire (Tasche, Brille, Schmuck, Schal), w = Uhr
- category: bei c genau eine von: {", ".join(CATEGORIES)}; bei a einer von: {", ".join(ACCESSORY_TYPES)}; bei w "Armbanduhr"
- name: kurzer präziser deutscher Shop-Name ohne Marke, z. B. "Weite Bundfaltenhose aus Wolle"
- color: genaue Farbe (z. B. Sand, Anthrazit, Ecru); material: vermutet oder ""; fit: Schnitt oder ""
- brand: nur bei klar lesbarem Logo oder Schriftzug, sonst ""
- box: [ymin, xmin, ymax, xmax] des Teils im ERSTEN Standbild des Outfits, als Koordinaten im ganzen
  Bild (dem Raster), in dem dieses Standbild liegt, Werte 0–1000

Nur JSON, kein Markdown:
{{"outfits": [{{"frames": [Nummern], "title": "kurzer Titel", "style": "z. B. Clean Casual", "season": "z. B. Übergang", "pieces": [[...], ...]}}]}}"""


def _call(model: str, grids: list[bytes], prompt: str) -> tuple[dict, dict]:
    from . import openai_service

    content: list[dict] = [
        {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(g).decode()}} for g in grids
    ]
    content.append({"type": "text", "text": prompt})
    response = openai_service._get_client().chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": content}],
        response_format={"type": "json_object"},
        # Sehen und Beschreiben braucht kein langes Nachdenken, das kostet nur Ausgabe-Token
        extra_body={"reasoning": {"effort": "minimal"}, "usage": {"include": True}},
    )
    usage = response.usage
    extra = (usage.model_extra or {}) if usage else {}
    info = {
        "prompt_tokens": getattr(usage, "prompt_tokens", 0) or 0,
        "completion_tokens": getattr(usage, "completion_tokens", 0) or 0,
        "cost": float(extra.get("cost") or 0),
    }
    return _parse_json(response.choices[0].message.content or ""), info


def _parse_json(text: str) -> dict:
    """Das erste vollständige JSON-Objekt; Reste dahinter (das Modell hängt selten ein
    zufälliges Zeichen an) und Markdown-Zäune davor werden ignoriert."""
    import json

    start = text.find("{")
    if start < 0:
        return {}
    try:
        data, _ = json.JSONDecoder().raw_decode(text[start:])
        return data if isinstance(data, dict) else {}
    except ValueError:
        from . import openai_service

        return openai_service._extract_json(text)


def _piece(raw) -> dict | None:
    if isinstance(raw, dict):
        raw = [raw.get(k, "") for k in ("slot", "kind", "category", "name", "color", "material", "fit", "brand", "box")]
    if not isinstance(raw, list) or len(raw) < 4 or not raw[3]:
        return None
    raw = list(raw) + [""] * (9 - len(raw))
    box = None
    if isinstance(raw[8], list) and len(raw[8]) == 4:
        try:
            box = [max(0, min(1000, int(float(v)))) for v in raw[8]]
        except (TypeError, ValueError):
            box = None
    return {
        "slot": str(raw[0]), "kind": KIND_CODES.get(str(raw[1]).strip().lower()[:1], "clothing"),
        "category": str(raw[2]), "name": str(raw[3]), "color": str(raw[4]), "material": str(raw[5]),
        "fit": str(raw[6]), "brand": str(raw[7]), "box": box,
    }


def _frame_box(box: list[int] | None, idx: int, offset: int, count: int, shot: Shot) -> list[int] | None:
    """Rahmen vom Rasterbild (so liefert ihn das Modell) in Koordinaten des einzelnen Standbilds (0–1000)."""
    if not box:
        return None
    local = idx - offset
    grid_start = local // PER_GRID * PER_GRID
    in_grid = min(PER_GRID, count - grid_start)
    grid_w, grid_h = 2 * TILE[0], (in_grid + 1) // 2 * TILE[1]
    pos = local - grid_start
    iw, ih = shot.image.size
    scale = min(1.0, TILE[0] / iw, TILE[1] / ih)  # thumbnail() vergrößert nie
    tw, th = iw * scale, ih * scale
    px = (pos % 2) * TILE[0] + (TILE[0] - tw) / 2
    py = (pos // 2) * TILE[1] + (TILE[1] - th) / 2
    ymin, xmin, ymax, xmax = box
    out = [
        (ymin / 1000 * grid_h - py) / th, (xmin / 1000 * grid_w - px) / tw,
        (ymax / 1000 * grid_h - py) / th, (xmax / 1000 * grid_w - px) / tw,
    ]
    out = [max(0, min(1000, round(v * 1000))) for v in out]
    # Liegt der Rahmen (fast) ganz außerhalb dieses Standbilds, stimmt er nicht
    if out[2] - out[0] < 15 or out[3] - out[1] < 15:
        return None
    return out


def _signature(outfit: dict) -> tuple:
    """Hauptteile eines Outfits, um dasselbe Outfit aus zwei Modellaufrufen zu erkennen."""
    main = {"Oberteil", "Mittellage", "Jacke", "Hose", "Rock/Kleid", "Schuhe"}
    return tuple(sorted((p["slot"], p["category"].lower(), p["color"].lower()) for p in outfit["pieces"] if p["slot"] in main))


def analyze_shots(shots: list[Shot], model: str | None = None, on_progress=None) -> tuple[list[dict], dict]:
    """Outfits mit allen Teilen; `frames` sind Indizes in `shots`, das erste ist das Titelbild."""
    from .config import get_settings

    model = model or get_settings().model
    jobs = []
    for offset in range(0, len(shots), PER_CALL):
        batch = shots[offset: offset + PER_CALL]
        grids = [_grid(batch[i: i + PER_GRID], offset + i + 1) for i in range(0, len(batch), PER_GRID)]
        jobs.append((offset, len(batch), grids))

    totals = {"calls": len(jobs), "prompt_tokens": 0, "completion_tokens": 0, "cost": 0.0}

    def run(job):
        offset, count, grids = job
        return job, _call(model, grids, _prompt(offset + 1, offset + count))

    outfits: list[dict] = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        for done, ((offset, count, _), (data, info)) in enumerate(pool.map(run, jobs), start=1):
            if on_progress:
                on_progress(done, len(jobs))
            for key in ("prompt_tokens", "completion_tokens", "cost"):
                totals[key] += info[key]
            for outfit in data.get("outfits") or []:
                frames: list[int] = []
                for f in outfit.get("frames") or []:
                    try:
                        idx = int(f) - 1
                    except (TypeError, ValueError):
                        continue
                    if offset <= idx < offset + count and idx not in frames:
                        frames.append(idx)
                pieces = [p for p in (_piece(r) for r in outfit.get("pieces") or []) if p]
                if frames:
                    for p in pieces:
                        p["box"] = _frame_box(p["box"], frames[0], offset, count, shots[frames[0]])
                if frames and pieces:
                    outfits.append({
                        "frames": frames, "pieces": pieces, "title": str(outfit.get("title", "")),
                        "style": str(outfit.get("style", "")), "season": str(outfit.get("season", "")),
                    })

    # Dasselbe Outfit aus zwei Aufrufen (Reel läuft zweimal durch) zusammenführen
    merged: dict[tuple, dict] = {}
    result: list[dict] = []
    for outfit in sorted(outfits, key=lambda o: o["frames"][0]):
        sig = _signature(outfit)
        if sig and sig in merged:
            merged[sig]["frames"] += [f for f in outfit["frames"] if f not in merged[sig]["frames"]]
            continue
        merged[sig] = outfit
        result.append(outfit)
    totals["cost"] = round(totals["cost"], 5)
    return result, totals


MIN_CROP = 160  # kleinste Ausschnittbreite/-höhe (0–1000): Uhr und Ring brauchen etwas Umgebung


def crop_piece(shot: Shot, box: list[int] | None, pad: float = 0.06) -> bytes | None:
    """Ausschnitt eines Teils aus dem Standbild (Rahmen 0–1000, etwas Rand dazu)."""
    if not box:
        return None
    ymin, xmin, ymax, xmax = box
    if ymax <= ymin or xmax <= xmin:
        return None
    image = shot.image
    w, h = image.size
    # Kleine Teile auf eine Mindestgröße um ihre Mitte vergrößern (in Pixeln gleich breit wie hoch)
    min_x = MIN_CROP
    min_y = MIN_CROP * w / h
    if xmax - xmin < min_x:
        cx = (xmin + xmax) / 2
        xmin, xmax = cx - min_x / 2, cx + min_x / 2
    if ymax - ymin < min_y:
        cy = (ymin + ymax) / 2
        ymin, ymax = cy - min_y / 2, cy + min_y / 2
    dx, dy = (xmax - xmin) * pad, (ymax - ymin) * pad
    left, top = max(0, (xmin - dx) / 1000 * w), max(0, (ymin - dy) / 1000 * h)
    right, bottom = min(w, (xmax + dx) / 1000 * w), min(h, (ymax + dy) / 1000 * h)
    if right - left < 16 or bottom - top < 16:
        return None
    crop = image.crop((round(left), round(top), round(right), round(bottom)))
    buf = io.BytesIO()
    crop.save(buf, format="JPEG", quality=86)
    return buf.getvalue()


def crop_outfit(shot: Shot, pieces: list[dict], pad: float = 0.08) -> bytes:
    """Titelbild eines Outfits: der Bereich aller seiner Teile (die Person), im Hochformat 9:16.
    Zeigt ein Bild mehrere Personen, bekommt so jedes Outfit die richtige. Ohne Rahmen das ganze Bild."""
    boxes = [p["box"] for p in pieces if p.get("box")]
    if not boxes:
        return shot.jpeg()
    image = shot.image
    w, h = image.size
    top = min(b[0] for b in boxes) / 1000 * h
    left = min(b[1] for b in boxes) / 1000 * w
    bottom = max(b[2] for b in boxes) / 1000 * h
    right = max(b[3] for b in boxes) / 1000 * w
    bw, bh = right - left, bottom - top
    left, right = left - bw * pad, right + bw * pad
    top, bottom = top - bh * pad, bottom + bh * pad
    # Auf 9:16 bringen, damit die Anzeige (Hochformat) nichts mehr abschneidet
    target = 9 / 16
    cw, ch = right - left, bottom - top
    if cw / ch < target:
        grow = ch * target - cw
        left, right = left - grow / 2, right + grow / 2
    else:
        grow = cw / target - ch
        top, bottom = top - grow / 2, bottom + grow / 2
    # In das Bild schieben, wo es geht
    if left < 0:
        right, left = right - left, 0
    if right > w:
        left, right = max(0, left - (right - w)), w
    if top < 0:
        bottom, top = bottom - top, 0
    if bottom > h:
        top, bottom = max(0, top - (bottom - h)), h
    # Fast das ganze Bild: dann lieber das ganze
    if (right - left) * (bottom - top) > 0.85 * w * h:
        return shot.jpeg()
    return _to_jpeg(image.crop((round(left), round(top), round(right), round(bottom))), quality=86)
