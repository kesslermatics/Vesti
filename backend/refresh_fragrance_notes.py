"""Schlägt die Duftnoten aller Düfte (aller Konten) neu nach – auf Parfumo/Fragrantica statt
aus dem Gedächtnis der KI. Ohne Jahresangabe gilt die neueste Version eines Dufts.

    python refresh_fragrance_notes.py            # Probelauf: zählt nur, ruft nichts ab
    python refresh_fragrance_notes.py --apply    # nachschlagen und speichern

Vor jeder Änderung landen die alten Werte in der Tabelle ``fragrance_notes_backup``
(eine Zeile je Duft und Lauf), damit sich jeder Duft wiederherstellen lässt. Düfte, deren
Noten der Nutzer selbst eingetragen hat ("eigene Angabe"), bleiben unberührt. Gibt es keinen
Treffer, bleiben die bisherigen Noten stehen und werden nur als "geschätzt" markiert.
"""

from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Integer, MetaData, Table, Text, select

from app import models
from app.collections_api import _apply_lookup
from app.database import SessionLocal, engine
from app.fragrance_lookup import lookup_fragrance

BACKUP_FIELDS = (
    "top_notes", "heart_notes", "base_notes", "perfumer", "year", "notes_layout", "notes_source",
    "notes_source_url", "notes_verified", "accords", "rating", "rating_count", "production", "versions",
    "community", "longevity", "sillage", "seasons", "occasions", "time_of_day",
)

backup_table = Table(
    "fragrance_notes_backup",
    MetaData(),
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("fragrance_id", Integer, nullable=False, index=True),
    Column("user_id", Integer, nullable=False),
    Column("old_values", Text, nullable=False),
    Column("created_at", DateTime, nullable=False),
)


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def main(apply: bool) -> None:
    backup_table.create(engine, checkfirst=True)
    db = SessionLocal()
    try:
        rows = db.scalars(select(models.Fragrance).order_by(models.Fragrance.user_id, models.Fragrance.id)).all()
        todo = [f for f in rows if f.notes_source != "eigene Angabe" and f.brand and f.name]
        per_user: dict[int, int] = {}
        for f in todo:
            per_user[f.user_id] = per_user.get(f.user_id, 0) + 1
        print(f"Düfte gesamt: {len(rows)} · nachzuschlagen: {len(todo)} · je Konto: {per_user}")
        print(f"Geschätzte Kosten: ca. ${len(todo) * 0.015:.2f}")
        if not apply:
            print("Probelauf – nichts geändert. Mit --apply ausführen.")
            return

        found = missing = 0
        cost = 0.0
        for f in todo:
            t0 = time.time()
            old = {k: getattr(f, k) for k in BACKUP_FIELDS}
            try:
                result = lookup_fragrance(f.brand, f.name, f.concentration, None, f.line)
            except Exception as exc:  # noqa: BLE001
                print(f"[{f.id}] FEHLER {f.brand} {f.name}: {exc}")
                continue
            cost += result.get("cost") or 0

            db.execute(backup_table.insert().values(
                fragrance_id=f.id, user_id=f.user_id, old_values=json.dumps(old, default=str, ensure_ascii=False), created_at=now()
            ))
            if result.get("found"):
                update: dict = {}
                _apply_lookup(update, result)
                for key, value in update.items():
                    setattr(f, key, int(value) if key == "notes_verified" else value)
                f.notes_checked_at = now()
                found += 1
                print(f"[{f.id}] ✓ {f.brand} {f.name} → {result['source']} ({result.get('year')}) "
                      f"{len(result['top_notes'])}/{len(result['heart_notes'])}/{len(result['base_notes'])} Noten, {time.time() - t0:.0f}s")
            else:
                f.notes_source = ""
                f.notes_source_url = ""
                f.notes_verified = 0
                missing += 1
                print(f"[{f.id}] – {f.brand} {f.name}: nicht gefunden ({result.get('reason', '')})")
            db.commit()

        print(f"Fertig: {found} nachgeschlagen, {missing} nicht gefunden. Kosten: ${cost:.3f}")
    finally:
        db.close()


if __name__ == "__main__":
    main(apply="--apply" in sys.argv)
