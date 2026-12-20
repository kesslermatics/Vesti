from datetime import datetime, timezone

from PIL import Image, ImageOps
from io import BytesIO
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, LargeBinary, String, Text
from sqlalchemy import Float
from sqlalchemy.orm import Mapped, column_property, deferred, mapped_column, relationship

from .database import Base
from .storage import S3Blob, register_cleanup


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _create_thumbnail(image_data: bytes, max_size: int = 400) -> bytes:
    """Erstellt ein verkleinertes Thumbnail: JPEG, bei freigestellten Bildern WebP mit Transparenz."""
    try:
        img = Image.open(BytesIO(image_data))
        # Handyfotos tragen ihre Drehung nur im EXIF; beim Neuspeichern ginge sie verloren
        img = ImageOps.exif_transpose(img)
        # Freigestellt (echte Transparenz): Transparenz behalten statt auf Weiß zu legen
        if img.mode in ("RGBA", "LA") and img.getchannel("A").getextrema()[0] < 255:
            img = img.convert("RGBA")
            img.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
            buf = BytesIO()
            img.save(buf, format="WEBP", quality=82, alpha_quality=90, method=6)
            return buf.getvalue()
        # RGB konvertieren (falls RGBA/PNG)
        if img.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", img.size, (255, 255, 255))
            if img.mode == "P":
                img = img.convert("RGBA")
            bg.paste(img, mask=img.split()[-1] if img.mode in ("RGBA", "LA") else None)
            img = bg
        elif img.mode != "RGB":
            img = img.convert("RGB")
        
        # Proportional verkleinern
        img.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
        
        # Als JPEG mit moderater Qualität
        buf = BytesIO()
        img.save(buf, format="JPEG", quality=75, optimize=True)
        return buf.getvalue()
    except Exception:
        # Falls etwas schiefgeht, Original zurückgeben
        return image_data


def _compress_image(image_data: bytes, max_px: int = 1200, quality: int = 82) -> bytes:
    """Begrenzt die Bildgröße auf max_px und komprimiert als JPEG.

    Verhindert dass riesige Handyfotos (5-10 MB) unverändert gespeichert werden.
    """
    try:
        img = Image.open(BytesIO(image_data))
        # Handyfotos tragen ihre Drehung nur im EXIF; beim Neuspeichern ginge sie verloren
        img = ImageOps.exif_transpose(img)
        # RGB konvertieren
        if img.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", img.size, (255, 255, 255))
            if img.mode == "P":
                img = img.convert("RGBA")
            bg.paste(img, mask=img.split()[-1] if img.mode in ("RGBA", "LA") else None)
            img = bg
        elif img.mode != "RGB":
            img = img.convert("RGB")
        # Nur verkleinern wenn wirklich größer
        if max(img.width, img.height) > max_px:
            img.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)
        buf = BytesIO()
        img.save(buf, format="JPEG", quality=quality, optimize=True)
        compressed = buf.getvalue()
        # Nur nehmen wenn kleiner als Original
        return compressed if len(compressed) < len(image_data) else image_data
    except Exception:
        return image_data


class ApiKey(Base):
    """Unveraenderlicher API-Key fuer MCP-Zugriff. Pro User maximal ein Key."""

    __tablename__ = "api_keys"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, unique=True
    )
    key: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)

    owner: Mapped["User"] = relationship(back_populates="api_key")


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="")
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)

    # Profil: Koerpermasse (z.B. {"height": 178, "chest": 98})
    measurements: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    # Profil: Konfektionsgroessen (z.B. {"size_top": "M", "size_shoe": "43"})
    sizes: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    # Profil: Vorlieben
    fit_preference: Mapped[str] = mapped_column(String(60), default="")
    body_type: Mapped[str] = mapped_column(String(60), default="")
    style_notes: Mapped[str] = mapped_column(Text, default="")

    api_key: Mapped["ApiKey | None"] = relationship(
        back_populates="owner", cascade="all, delete-orphan", uselist=False
    )
    items: Mapped[list["ClothingItem"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )
    watches: Mapped[list["Watch"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )
    fragrances: Mapped[list["Fragrance"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )
    accessories: Mapped[list["Accessory"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )


class ClothingItem(Base):
    __tablename__ = "clothing_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )

    name: Mapped[str] = mapped_column(String(120), default="")
    category: Mapped[str] = mapped_column(String(60), index=True)
    color: Mapped[str] = mapped_column(String(120), default="")
    material: Mapped[str] = mapped_column(String(255), default="")
    pattern: Mapped[str] = mapped_column(String(255), default="")
    style: Mapped[str] = mapped_column(String(120), default="")
    occasion: Mapped[str] = mapped_column(String(120), default="")
    season: Mapped[str] = mapped_column(String(120), default="")
    description: Mapped[str] = mapped_column(Text, default="")

    # Kategorienspezifische Details (z.B. {"schnitt": "slim", "waschung": "dark"})
    details: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    # Wie viele Exemplare dieses Teils der Nutzer besitzt
    quantity: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    # Marke (optional, hilft der KI)
    brand: Mapped[str] = mapped_column(String(120), default="")
    # Favorit-Flag — Integer (0/1), nicht bool, fuer Postgres-Kompatibilitaet
    favorite: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Bild direkt in der DB gespeichert – deferred: wird nur bei explizitem Zugriff geladen,
    # nicht bei Listenabfragen. Verhindert massiven RAM-Verbrauch bei großen Garderoben.
    image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("clothing")))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    # Thumbnail für schnelleres Laden in Übersichten
    thumbnail_data: Mapped[bytes | None] = deferred(mapped_column(S3Blob("clothing"), nullable=True))

    # KI-generiertes Produktfoto (optional) + dessen Thumbnail
    ai_image_data: Mapped[bytes | None] = deferred(mapped_column(S3Blob("clothing"), nullable=True))
    ai_image_mime: Mapped[str] = mapped_column(String(60), default="image/png")
    ai_thumbnail_data: Mapped[bytes | None] = deferred(mapped_column(S3Blob("clothing"), nullable=True))
    # Boolean-Flag: wurde ein KI-Produktfoto generiert? Vermeidet Blob-Zugriff in Listenabfragen.
    has_ai_image: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)

    owner: Mapped["User"] = relationship(back_populates="items")

    # Weitere Bilder (Futter, Etikett, Detailaufnahmen ...)
    extra_images: Mapped[list["ItemImage"]] = relationship(
        back_populates="item",
        cascade="all, delete-orphan",
        order_by="ItemImage.position",
    )


class ItemImage(Base):
    """Zusatzbilder zu einem Kleidungsstueck (das erste Bild liegt auf dem Item selbst)."""

    __tablename__ = "item_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    item_id: Mapped[int] = mapped_column(
        ForeignKey("clothing_items.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("clothing")))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    # Thumbnail für schnelleres Laden
    thumbnail_data: Mapped[bytes | None] = deferred(mapped_column(S3Blob("clothing"), nullable=True))

    item: Mapped["ClothingItem"] = relationship(back_populates="extra_images")


class Watch(Base):
    """Eine Uhr der Sammlung.

    Uhren haben mit Kleidung kaum gemeinsame Attribute (kein Schnitt, keine
    Konfektionsgroesse), deshalb eine eigene Tabelle statt einer Kategorie in
    `clothing_items`.
    """

    __tablename__ = "watches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )

    # --- Identifikation ---
    name: Mapped[str] = mapped_column(String(160), default="")
    brand: Mapped[str] = mapped_column(String(120), default="", index=True)
    model: Mapped[str] = mapped_column(String(160), default="")
    reference: Mapped[str] = mapped_column(String(80), default="")
    year: Mapped[int] = mapped_column(Integer, nullable=True)

    # --- Technik ---
    movement: Mapped[str] = mapped_column(String(60), default="")
    case_material: Mapped[str] = mapped_column(String(60), default="")
    case_diameter: Mapped[float] = mapped_column(Float, nullable=True)   # mm
    case_thickness: Mapped[float] = mapped_column(Float, nullable=True)  # mm
    lug_width: Mapped[float] = mapped_column(Float, nullable=True)       # mm
    crystal: Mapped[str] = mapped_column(String(60), default="")
    water_resistance: Mapped[int] = mapped_column(Integer, nullable=True)  # Meter
    complications: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    # --- Optik ---
    dial_color: Mapped[str] = mapped_column(String(60), default="")
    band_type: Mapped[str] = mapped_column(String(60), default="")
    band_material: Mapped[str] = mapped_column(String(60), default="")
    band_color: Mapped[str] = mapped_column(String(60), default="")
    clasp: Mapped[str] = mapped_column(String(60), default="")

    # --- Einsatz ---
    style: Mapped[str] = mapped_column(String(60), default="")
    occasions: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    # --- Sammler-Infos ---
    condition: Mapped[str] = mapped_column(String(60), default="")
    box_papers: Mapped[str] = mapped_column(String(60), default="")
    purchase_date: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    purchase_price: Mapped[float] = mapped_column(Float, nullable=True)
    current_value: Mapped[float] = mapped_column(Float, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="EUR")
    serviced_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    service_interval_years: Mapped[int] = mapped_column(Integer, nullable=True)
    warranty_until: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    # --- Freitext ---
    description: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")

    favorite: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    # Aus der Kleidungs-Garderobe migriert und noch nicht per KI neu erfasst
    needs_review: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # --- Bilder ---
    image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("watches")))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("watches"), nullable=True))
    ai_image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("watches"), nullable=True))
    ai_image_mime: Mapped[str] = mapped_column(String(60), default="image/png")
    ai_thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("watches"), nullable=True))

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)

    owner: Mapped["User"] = relationship(back_populates="watches")
    extra_images: Mapped[list["WatchImage"]] = relationship(
        back_populates="watch",
        cascade="all, delete-orphan",
        order_by="WatchImage.position",
    )


class WatchImage(Base):
    """Zusatzaufnahmen einer Uhr (Gehaeuseboden, Armband, Box ...)."""

    __tablename__ = "watch_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    watch_id: Mapped[int] = mapped_column(
        ForeignKey("watches.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("watches")))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("watches"), nullable=True))

    watch: Mapped["Watch"] = relationship(back_populates="extra_images")


class Fragrance(Base):
    """Ein Duft der Sammlung."""

    __tablename__ = "fragrances"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )

    # --- Identifikation ---
    name: Mapped[str] = mapped_column(String(160), default="")
    brand: Mapped[str] = mapped_column(String(120), default="", index=True)
    line: Mapped[str] = mapped_column(String(160), default="")
    concentration: Mapped[str] = mapped_column(String(60), default="")
    year: Mapped[int] = mapped_column(Integer, nullable=True)
    perfumer: Mapped[str] = mapped_column(String(160), default="")
    audience: Mapped[str] = mapped_column(String(30), default="")

    # --- Duftprofil ---
    family: Mapped[str] = mapped_column(String(60), default="", index=True)
    secondary_family: Mapped[str] = mapped_column(String(60), default="")
    top_notes: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    heart_notes: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    base_notes: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    sillage: Mapped[str] = mapped_column(String(60), default="")
    longevity: Mapped[str] = mapped_column(String(60), default="")

    # Nachgeschlagen statt geschätzt: woher die Noten stammen, plus Eckdaten der Quelle
    notes_layout: Mapped[str] = mapped_column(String(12), default="pyramid")  # "pyramid" | "linear"
    notes_source: Mapped[str] = mapped_column(String(60), default="")         # "parfumo.de", "eigene Angabe", "" = KI-Schätzung
    notes_source_url: Mapped[str] = mapped_column(String(400), default="")
    notes_verified: Mapped[int] = mapped_column(Integer, default=0, nullable=False)  # Quelle "geprüft"
    notes_checked_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    accords: Mapped[list] = mapped_column(JSON, default=list, nullable=False)      # Duftrichtung
    rating: Mapped[float] = mapped_column(Float, nullable=True)                    # Community, von 10
    rating_count: Mapped[int] = mapped_column(Integer, nullable=True)
    production: Mapped[str] = mapped_column(String(30), default="")                # "noch erhältlich" | "eingestellt"
    versions: Mapped[list] = mapped_column(JSON, default=list, nullable=False)     # [{label, year, url}]
    # Community-Werte der Quelle: {longevity|sillage|bottle|value: {score, votes}, wear: {summary, ...}}
    community: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    # --- Einsatz ---
    occasions: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    seasons: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    time_of_day: Mapped[str] = mapped_column(String(30), default="")

    # --- Bestand ---
    bottle_size: Mapped[int] = mapped_column(Integer, nullable=True)   # ml
    fill_level: Mapped[int] = mapped_column(Integer, nullable=True)    # Prozent 0-100
    quantity: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    batch_code: Mapped[str] = mapped_column(String(60), default="")
    purchase_date: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    purchase_price: Mapped[float] = mapped_column(Float, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="EUR")
    opened_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    # --- Freitext ---
    description: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")

    favorite: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    needs_review: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # --- Bilder ---
    image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("fragrances")))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("fragrances"), nullable=True))
    ai_image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("fragrances"), nullable=True))
    ai_image_mime: Mapped[str] = mapped_column(String(60), default="image/png")
    ai_thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("fragrances"), nullable=True))

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)

    owner: Mapped["User"] = relationship(back_populates="fragrances")
    extra_images: Mapped[list["FragranceImage"]] = relationship(
        back_populates="fragrance",
        cascade="all, delete-orphan",
        order_by="FragranceImage.position",
    )


class FragranceImage(Base):
    """Zusatzaufnahmen eines Dufts (Etikett, Verpackung, Batch-Code ...)."""

    __tablename__ = "fragrance_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    fragrance_id: Mapped[int] = mapped_column(
        ForeignKey("fragrances.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("fragrances")))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("fragrances"), nullable=True))

    fragrance: Mapped["Fragrance"] = relationship(back_populates="extra_images")


class Accessory(Base):
    """Schmuck, Taschen und Brillen – alles was kein Kleidungsstück, keine Uhr und kein Duft ist.

    Ein gemeinsames Modell mit `type`-Feld ist ausreichend, weil die Attribute sich
    stark überschneiden. Spezifische Felder (Ringweite, Linseneigenschaften, Schliesse)
    werden in dem JSON-Feld `details` gespeichert, damit das Modell schlank bleibt.
    """

    __tablename__ = "accessories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )

    # --- Identifikation ---
    name: Mapped[str] = mapped_column(String(160), default="")
    brand: Mapped[str] = mapped_column(String(120), default="", index=True)
    # Typ aus ACCESSORY_TYPES, z.B. "Ring", "Handtasche", "Sonnenbrille"
    type: Mapped[str] = mapped_column(String(80), default="", index=True)
    model: Mapped[str] = mapped_column(String(160), default="")
    reference: Mapped[str] = mapped_column(String(80), default="")
    year: Mapped[int] = mapped_column(Integer, nullable=True)

    # --- Material & Optik ---
    material: Mapped[str] = mapped_column(String(80), default="")
    secondary_material: Mapped[str] = mapped_column(String(80), default="")
    color: Mapped[str] = mapped_column(String(60), default="")
    stone: Mapped[str] = mapped_column(String(80), default="")
    # Freie Angaben je nach Typ: Ringweite, Kettenlänge, Glasfarbe, Bügelmaterial…
    details: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    # --- Stil & Einsatz ---
    style: Mapped[str] = mapped_column(String(60), default="")
    occasions: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    # --- Zustand & Kauf ---
    condition: Mapped[str] = mapped_column(String(60), default="")
    authenticity_card: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    purchase_date: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    purchase_price: Mapped[float] = mapped_column(Float, nullable=True)
    current_value: Mapped[float] = mapped_column(Float, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="EUR")
    warranty_until: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    # --- Freitext ---
    description: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")

    favorite: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    needs_review: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # --- Bilder ---
    image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("accessories")))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("accessories"), nullable=True))
    ai_image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("accessories"), nullable=True))
    ai_image_mime: Mapped[str] = mapped_column(String(60), default="image/png")
    ai_thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("accessories"), nullable=True))

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)

    owner: Mapped["User"] = relationship(back_populates="accessories")
    extra_images: Mapped[list["AccessoryImage"]] = relationship(
        back_populates="accessory",
        cascade="all, delete-orphan",
        order_by="AccessoryImage.position",
    )


class AccessoryImage(Base):
    """Zusatzaufnahmen eines Accessoires."""

    __tablename__ = "accessory_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    accessory_id: Mapped[int] = mapped_column(
        ForeignKey("accessories.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    image_data: Mapped[bytes] = deferred(mapped_column(S3Blob("accessories")))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    thumbnail_data: Mapped[bytes] = deferred(mapped_column(S3Blob("accessories"), nullable=True))

    accessory: Mapped["Accessory"] = relationship(back_populates="extra_images")


# ══════════════════════════════════════════════════════════════════════
#  Gespeicherte Outfits
# ══════════════════════════════════════════════════════════════════════

class SavedOutfit(Base):
    """Ein vom Nutzer gespeichertes oder exportiertes Outfit.

    item_ids, watch_id, fragrance_id, accessory_id verweisen auf die
    jeweiligen Sammlungs-Einträge. Werden die gelöscht, bleibt das Outfit
    erhalten – die IDs werden dann einfach nicht mehr aufgelöst.
    """

    __tablename__ = "saved_outfits"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )

    title: Mapped[str] = mapped_column(String(160), default="")
    description: Mapped[str] = mapped_column(Text, default="")

    # Kleidungsstücke (Liste von IDs)
    item_ids: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    # Optionale Extras aus den Sammlungen
    watch_id: Mapped[int] = mapped_column(Integer, nullable=True)
    fragrance_id: Mapped[int] = mapped_column(Integer, nullable=True)
    accessory_id: Mapped[int] = mapped_column(Integer, nullable=True)

    # Anlass + weitere Tags für Filter
    occasion: Mapped[str] = mapped_column(String(120), default="")
    season: Mapped[str] = mapped_column(String(120), default="")
    weather: Mapped[str] = mapped_column(String(120), default="")
    tags: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    # KI-generiertes Bewertungs-Ergebnis (gecacht, wird bei Bedarf neu erzeugt)
    ai_rating: Mapped[dict] = mapped_column(JSON, nullable=True)

    # Die gespeicherte Anprobe des Looks (KI-Bild). "Neu anprobieren" ersetzt sie;
    # das alte Bild raeumt register_cleanup in S3 auf.
    tryon_image_data: Mapped[bytes | None] = deferred(mapped_column(S3Blob("outfits"), nullable=True))
    tryon_image_mime: Mapped[str] = mapped_column(String(60), default="image/png")
    has_tryon: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    tryon_updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)

    owner: Mapped["User"] = relationship(back_populates="saved_outfits")


# User bekommt die neue Relation
User.saved_outfits = relationship(  # type: ignore[attr-defined]
    "SavedOutfit",
    back_populates="owner",
    cascade="all, delete-orphan",
    order_by="SavedOutfit.created_at.desc()",
)


class WishlistItem(Base):
    """Ein Wunsch: ein Teil aus einem Shop (per Link) oder nur Name und Marke.

    kind ordnet ihn der Sammlung zu (clothing, watch, accessory, fragrance). fit ist das
    gespeicherte Ergebnis der Prüfung "passt das zu mir?" (wie /api/shopping/fitcheck),
    fit_checked_at sagt, auf welchem Stand des Schranks es beruht.
    """

    __tablename__ = "wishlist_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)

    kind: Mapped[str] = mapped_column(String(20), default="clothing")
    name: Mapped[str] = mapped_column(String(200), default="")
    brand: Mapped[str] = mapped_column(String(120), default="")
    # Farbe der gewählten Variante (aus Seite und Bild), z. B. "Schwarz"
    color: Mapped[str] = mapped_column(String(80), default="")
    # Kategorie wie in der Sammlung: Kleidung → Kategorie, Accessoire → Typ, Uhr → Stil, Duft → Familie
    category: Mapped[str] = mapped_column(String(80), default="")
    url: Mapped[str] = mapped_column(String(1000), default="")
    shop: Mapped[str] = mapped_column(String(120), default="")
    price: Mapped[float | None] = mapped_column(Float, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="EUR")
    # Produktbeschreibung aus dem Shop oder die Begründung eines Vorschlags
    description: Mapped[str] = mapped_column(Text, default="")

    image_data: Mapped[bytes | None] = deferred(mapped_column(S3Blob("wishlist"), nullable=True))
    image_mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    thumbnail_data: Mapped[bytes | None] = deferred(mapped_column(S3Blob("wishlist-thumbs"), nullable=True))

    fit: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    fit_checked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


class OutfitScan(Base):
    """Ein hochgeladenes Outfit-Video und was daraus erkannt wurde (siehe outfit_video.py).

    status: reading → analyzing → done | error. outfits ist die Liste der Outfits mit ihren Teilen;
    Bilder (Standbild je Outfit, Ausschnitt je Teil) liegen in ScanImage und werden über ihre id
    verknüpft. Ein Teil, das auf die Merkliste kam, trägt dort saved_id.
    """

    __tablename__ = "outfit_scans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200), default="")
    status: Mapped[str] = mapped_column(String(20), default="reading")
    progress: Mapped[str] = mapped_column(String(120), default="")
    error: Mapped[str] = mapped_column(Text, default="")
    stats: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    outfits: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    cost: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)

    images: Mapped[list["ScanImage"]] = relationship(back_populates="scan", cascade="all, delete-orphan")


class ScanImage(Base):
    """Standbild oder Ausschnitt eines Scans (JPEG in S3)."""

    __tablename__ = "scan_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scan_id: Mapped[int] = mapped_column(ForeignKey("outfit_scans.id", ondelete="CASCADE"), index=True)
    data: Mapped[bytes] = deferred(mapped_column(S3Blob("scans")))
    mime: Mapped[str] = mapped_column(String(60), default="image/jpeg")

    scan: Mapped["OutfitScan"] = relationship(back_populates="images")


class SavedPiece(Base):
    """Merkliste: ein Teil, das in einem Video-Outfit gefallen hat (Inspiration, noch kein Kaufwunsch).

    data hält die erkannten Angaben (slot, kind, category, name, color, material, fit, brand) und
    woher es stammt (outfit, scan). Das Bild ist eine eigene Kopie des Ausschnitts, damit das Stück
    bleibt, auch wenn das Video gelöscht wird.
    """

    __tablename__ = "saved_pieces"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scan_id: Mapped[int | None] = mapped_column(ForeignKey("outfit_scans.id", ondelete="SET NULL"), nullable=True)
    kind: Mapped[str] = mapped_column(String(20), default="clothing")
    data: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    image_data: Mapped[bytes | None] = deferred(mapped_column(S3Blob("saved-pieces"), nullable=True))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


# ══════════════════════════════════════════════════════════════════════
#  S3-Bildspeicher: Hilfsattribute und Aufräumen
# ══════════════════════════════════════════════════════════════════════

# Boolean-Flag "hat KI-Produktfoto" für Uhren/Düfte/Accessoires – rein SQL
# (IS NOT NULL), damit Listen keinen Bild-Download aus S3 auslösen.
for _cls in (Watch, Fragrance, Accessory):
    _cls.has_ai_image = column_property(_cls.ai_image_data.isnot(None))  # type: ignore[attr-defined]
WishlistItem.has_image = column_property(WishlistItem.image_data.isnot(None))  # type: ignore[attr-defined]
SavedPiece.has_image = column_property(SavedPiece.image_data.isnot(None))  # type: ignore[attr-defined]

# Löscht S3-Objekte, wenn Zeilen gelöscht oder Bilder ersetzt werden.
register_cleanup(
    [
        ClothingItem, ItemImage,
        Watch, WatchImage,
        Fragrance, FragranceImage,
        Accessory, AccessoryImage,
        SavedOutfit,
        WishlistItem,
        ScanImage,
        SavedPiece,
    ]
)
