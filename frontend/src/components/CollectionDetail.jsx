import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowLeft, Check, Heart, Loader2, MoreHorizontal, Pencil, RefreshCw, ScanSearch, Sparkles, Trash2 } from "lucide-react";
import { api } from "../api";
import { AccessoryFields, FillLevelSlider, FragranceFields, WatchFields } from "./CollectionForm";
import { Gallery, Menu, fadeUp } from "./ItemDetail";

// Die Produktseiten für Uhren, Düfte und Accessoires – im selben Aufbau wie die Kleidung:
// großes Bild, Name in der Serifenschrift, die Daten auf einer ruhigen Karte, seltene
// Aktionen im Menü oben rechts.

function formatDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  } catch {
    return "";
  }
}

function money(value, currency = "EUR") {
  if (value === null || value === undefined || value === "") return "";
  try {
    return new Intl.NumberFormat("de-DE", { style: "currency", currency: currency || "EUR", maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}

const unit = (value, suffix) => (value || value === 0 ? `${String(value).replace(".", ",")} ${suffix}` : "");
const list = (items) => (items?.length ? items.join(" · ") : "");
const cap = (text) => (text ? String(text).charAt(0).toUpperCase() + String(text).slice(1) : text);

// ── Bausteine ─────────────────────────────────────────────────────────

/** Bis zu drei Kennzahlen unter dem Namen, z. B. Durchmesser, Wasserdichte, Baujahr. */
function Figures({ items }) {
  const shown = items.filter((i) => i.value);
  if (shown.length < 2) return null;
  return (
    <div className="grid divide-x divide-hairline border-y border-hairline" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
      {shown.map((item) => (
        <div key={item.label} className="px-2 py-3.5 text-center">
          <p className="whitespace-nowrap text-[22px] font-semibold leading-none tabular-nums text-ink-900">
            {item.value}{item.unit && <span className="ml-1 text-[13px] font-medium text-ink-700">{item.unit}</span>}
          </p>
          <p className="label-caps mt-1.5 text-muted">{item.label}</p>
        </div>
      ))}
    </div>
  );
}

/** Das Datenblatt: Gruppen mit Überschrift, leere Werte fallen weg. */
function SpecSheet({ groups }) {
  const filled = groups.map((g) => ({ ...g, rows: g.rows.filter(([, v]) => v !== null && v !== undefined && v !== "") })).filter((g) => g.rows.length);
  if (!filled.length) return null;
  return (
    <div className="rounded-[20px] border border-hairline bg-[#fbfaf7] px-5 py-2 shadow-[0_10px_30px_-18px_rgba(28,25,22,0.3)]">
      {filled.map((group, gi) => (
        <section key={group.title} className={gi ? "border-t border-hairline pt-3" : "pt-3"}>
          <h3 className="label-caps text-ink-900">{group.title}</h3>
          <dl className="mt-1 divide-y divide-hairline/70 pb-2">
            {group.rows.map(([key, value]) => (
              <div key={key} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="flex-shrink-0 text-[13px] text-muted">{key}</dt>
                <dd className="text-right text-[14.5px] text-ink-900">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** Ein Hinweis, der Aufmerksamkeit braucht (Service fällig, Duft gekippt). */
function Alert({ title, children }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-clay-500/10 px-4 py-3.5">
      <AlertTriangle size={17} className="mt-0.5 flex-shrink-0 text-clay-600" />
      <div>
        <p className="text-[14px] font-medium text-clay-600">{title}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-ink-800">{children}</p>
      </div>
    </div>
  );
}

/** Die eigene Notiz, wie mit der Hand dazugeschrieben. */
function Note({ text }) {
  if (!text) return null;
  return (
    <figure className="border-l-2 border-ink-900 pl-4">
      <figcaption className="label-caps text-muted">Deine Notiz</figcaption>
      <p className="mt-1 font-display text-[19px] italic leading-snug text-ink-800">{text}</p>
    </figure>
  );
}

/** Eine Einschätzung in Serif, z. B. "An deinem Handgelenk". */
function Remark({ title, text }) {
  if (!text) return null;
  return (
    <div>
      <p className="label-caps text-muted">{title}</p>
      <p className="mt-1 text-[15px] leading-relaxed text-ink-800">{text}</p>
    </div>
  );
}

// ── Gemeinsames Gerüst ────────────────────────────────────────────────

function ProductPage({
  entry, brand, title, subtitle, kindLabel, onClose, onDeleted, onUpdated, editFields: EditFields, meta,
  loadBrands, onSave, onReanalyze, onGenerateImage, onToggleFavorite, onDeleteEntry, children,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [brands, setBrands] = useState({ mine: [], suggestions: [] });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); }, [entry.id, editing]);

  function startEdit() {
    setDraft({ ...entry });
    loadBrands().then(setBrands).catch(() => {});
    setEditing(true);
  }
  const update = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  async function run(action, label) {
    setBusy(label);
    setError("");
    try {
      const updated = await action();
      if (updated) onUpdated(updated);
      return updated;
    } catch (err) {
      setError(err.message || "Das hat gerade nicht geklappt.");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function save() {
    if (await run(() => onSave(draft), "save")) setEditing(false);
  }

  async function remove() {
    if (!confirm(`„${title}“ wirklich aus der Sammlung entfernen?`)) return;
    try {
      await onDeleteEntry();
      onDeleted(entry.id);
    } catch (err) {
      setError(err.message || "Löschen fehlgeschlagen.");
    }
  }

  const working = busy === "shot" ? (entry.has_ai_image ? "Das Studiofoto wird neu erstellt …" : "Das Studiofoto wird erstellt …")
    : busy === "reanalyze" ? "Vesti liest die Fotos neu aus und ergänzt die Angaben …" : "";

  const menu = [
    { label: "Bearbeiten", Icon: Pencil, onClick: startEdit },
    { label: entry.has_ai_image ? "Studiofoto neu erstellen" : "Studiofoto erstellen", Icon: Sparkles, onClick: () => run(onGenerateImage, "shot") },
    { label: "Neu analysieren", Icon: RefreshCw, onClick: () => run(() => onReanalyze(false), "reanalyze") },
    { label: `${kindLabel} entfernen`, Icon: Trash2, onClick: remove, danger: true },
  ];

  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col bg-paper"
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Kopfleiste */}
      <div className="relative z-10 flex-shrink-0 bg-paper/90 backdrop-blur-md" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
        <div className="mx-auto flex max-w-lg items-center gap-2 px-4 py-2">
          <button onClick={editing ? () => setEditing(false) : onClose} aria-label={editing ? "Bearbeiten abbrechen" : "Zurück"} className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
            <ArrowLeft size={20} />
          </button>
          <p className="min-w-0 flex-1 truncate text-center font-display text-[19px] font-semibold text-ink-900">{editing ? "Bearbeiten" : ""}</p>
          {!editing && (
            <>
              <motion.button
                whileTap={{ scale: 0.85 }}
                onClick={() => run(() => onToggleFavorite(!entry.favorite), "fav")}
                disabled={busy === "fav"}
                aria-pressed={Boolean(entry.favorite)}
                aria-label={entry.favorite ? "Aus den Lieblingsstücken nehmen" : "Zu den Lieblingsstücken"}
                className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen"
              >
                <motion.span key={String(Boolean(entry.favorite))} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}>
                  <Heart size={20} className={entry.favorite ? "fill-ink-900" : ""} />
                </motion.span>
              </motion.button>
              <button onClick={() => setMenuOpen((v) => !v)} aria-label="Weitere Aktionen" aria-expanded={menuOpen} className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
                <MoreHorizontal size={20} />
              </button>
            </>
          )}
        </div>
        <AnimatePresence>
          {working && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="relative h-px w-full overflow-hidden bg-hairline">
                <motion.span className="absolute inset-y-0 w-1/3 bg-ink-900" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.3, ease: "easeInOut" }} />
              </div>
              <p className="mx-auto max-w-lg px-5 py-2 text-[12.5px] text-muted">{working}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Menu open={menuOpen} onClose={() => setMenuOpen(false)} entries={menu} />

      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-lg px-5 pb-10 pt-2">
          {error && <p className="mb-4 rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}

          {editing && draft ? (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-9">
              <div className="flex items-center gap-4">
                <div className="h-20 w-20 flex-shrink-0 overflow-hidden rounded-2xl bg-[#efede8]">
                  <img src={entry.has_ai_image ? entry.ai_thumbnail_url || entry.ai_image_url : entry.thumbnail_url || entry.image_url} alt="" className="h-full w-full object-contain" />
                </div>
                <div className="min-w-0">
                  {brand && <p className="label-caps text-muted">{brand}</p>}
                  <p className="truncate font-display text-[24px] font-semibold leading-tight text-ink-900">{title}</p>
                </div>
              </div>
              <EditFields data={draft} update={update} meta={meta} brands={brands} />
              <div className="sticky bottom-0 -mx-5 bg-gradient-to-t from-paper via-paper to-paper/0 px-5 pb-4 pt-6">
                <div className="flex items-center gap-2">
                  <button onClick={() => setEditing(false)} className="h-12 rounded-full px-5 text-[15px] font-medium text-ink-700 hover:bg-linen">Abbrechen</button>
                  <button onClick={save} disabled={busy === "save"} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper disabled:opacity-60">
                    {busy === "save" ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />} Speichern
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div key={entry.id} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }} className="space-y-8">
              <motion.div variants={fadeUp}><Gallery item={entry} /></motion.div>

              <motion.header variants={fadeUp}>
                {brand && <p className="label-caps text-muted">{brand}</p>}
                <h1 className="mt-1.5 font-display text-[34px] font-semibold leading-[1.05] text-ink-900">{title}</h1>
                {subtitle && <p className="mt-2 text-[14px] text-muted">{subtitle}</p>}
                {entry.description && <p className="mt-4 font-display text-[19px] italic leading-snug text-ink-700">{entry.description}</p>}
              </motion.header>

              {/* Aus der Kleidung übernommen: die Fachdaten fehlen noch */}
              {entry.needs_review && (
                <motion.div variants={fadeUp} className="rounded-2xl border border-dashed border-ink-900/25 px-4 py-4">
                  <p className="text-[14px] leading-relaxed text-ink-800">Dieser Eintrag kommt aus deiner Kleidung. Die Fachdaten fehlen noch, weil sie dort nie erfasst wurden.</p>
                  <button onClick={() => run(() => onReanalyze(true), "reanalyze")} disabled={busy === "reanalyze"} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[14px] font-medium text-paper disabled:opacity-60">
                    {busy === "reanalyze" ? <Loader2 size={16} className="animate-spin" /> : <ScanSearch size={16} />} Jetzt erfassen
                  </button>
                </motion.div>
              )}

              {Array.isArray(children)
                ? children.filter(Boolean).map((child, i) => <motion.div key={i} variants={fadeUp}>{child}</motion.div>)
                : <motion.div variants={fadeUp}>{children}</motion.div>}
            </motion.div>
          )}
          <div style={{ height: "env(safe-area-inset-bottom)" }} />
        </div>
      </div>
    </motion.div>
  );
}

// ══════════════════════════════════════════════════════════════
//  Uhr
// ══════════════════════════════════════════════════════════════

export function WatchDetail({ watch, meta, onClose, onDeleted, onUpdated }) {
  return (
    <AnimatePresence>
      {watch && (
        <ProductPage
          key={watch.id}
          entry={watch}
          brand={watch.brand}
          title={watch.name || [watch.brand, watch.model].filter(Boolean).join(" ") || "Uhr"}
          subtitle={[watch.style, watch.movement, watch.reference].filter(Boolean).join(" · ")}
          kindLabel="Uhr"
          meta={meta}
          onClose={onClose}
          onDeleted={onDeleted}
          onUpdated={onUpdated}
          editFields={WatchFields}
          loadBrands={() => api.getWatchBrands()}
          onSave={(draft) => api.updateWatch(watch.id, draft)}
          onReanalyze={(regen) => api.reanalyzeWatch(watch.id, regen)}
          onGenerateImage={() => api.generateWatchImage(watch.id)}
          onToggleFavorite={(fav) => api.toggleWatchFavorite(watch.id, fav)}
          onDeleteEntry={() => api.deleteWatch(watch.id)}
        >
          {watch.service_due && (
            <Alert title="Service ist fällig">
              Berechnet für den {formatDate(watch.service_due_date)}. Bei mechanischen Werken schützt eine Revision vor Folgeschäden.
            </Alert>
          )}

          {[watch.case_diameter, watch.water_resistance, watch.year].filter(Boolean).length >= 2 && <Figures
            items={[
              { label: "Durchmesser", value: watch.case_diameter ? String(watch.case_diameter).replace(".", ",") : "", unit: "mm" },
              { label: "Wasserdicht", value: watch.water_resistance ? String(watch.water_resistance) : "", unit: "m" },
              { label: "Baujahr", value: watch.year ? String(watch.year) : "" },
            ]}
          />}

          {watch.wrist_advice && <Remark title="An deinem Handgelenk" text={watch.wrist_advice} />}

          <SpecSheet
            groups={[
              { title: "Werk und Gehäuse", rows: [["Werk", watch.movement], ["Gehäuse", watch.case_material], ["Höhe", unit(watch.case_thickness, "mm")], ["Glas", watch.crystal], ["Funktionen", list(watch.complications)]] },
              { title: "Zifferblatt und Band", rows: [["Zifferblatt", watch.dial_color], ["Armband", watch.band_type], ["Material", watch.band_material], ["Farbe", watch.band_color], ["Schließe", watch.clasp], ["Bandanstoß", unit(watch.lug_width, "mm")]] },
              { title: "Tragen", rows: [["Uhrentyp", watch.style], ["Passt zu", list(watch.occasions)]] },
              {
                title: "Besitz",
                rows: [
                  ["Zustand", watch.condition], ["Lieferumfang", watch.box_papers], ["Gekauft", formatDate(watch.purchase_date)],
                  ["Kaufpreis", money(watch.purchase_price, watch.currency)], ["Aktueller Wert", money(watch.current_value, watch.currency)],
                  ["Garantie bis", formatDate(watch.warranty_until)], ["Letzter Service", formatDate(watch.serviced_at)], ["Referenz", watch.reference],
                ],
              },
            ]}
          />

          {watch.notes && <Note text={watch.notes} />}
        </ProductPage>
      )}
    </AnimatePresence>
  );
}

// ══════════════════════════════════════════════════════════════
//  Duft
// ══════════════════════════════════════════════════════════════

/** Die Duftpyramide wirklich als Pyramide: Kopf oben schmal, Basis unten breit. */
function Pyramid({ fragrance }) {
  const levels = [
    { label: "Kopf", hint: "die ersten Minuten", notes: fragrance.top_notes, width: "66%", bg: "#f4f0e8" },
    { label: "Herz", hint: "der Kern des Dufts", notes: fragrance.heart_notes, width: "83%", bg: "#ebe4d8" },
    { label: "Basis", hint: "was am Ende bleibt", notes: fragrance.base_notes, width: "100%", bg: "#ddd3c3" },
  ].filter((l) => l.notes?.length);

  if (!levels.length) {
    return <p className="text-[14px] leading-relaxed text-muted">Noch keine Duftnoten hinterlegt. Über „Neu analysieren“ versucht Vesti, den Duft am Etikett zu erkennen.</p>;
  }

  return (
    <section>
      <p className="label-caps mb-3 text-center text-muted">Duftpyramide</p>
      <div className="flex flex-col items-center gap-1.5">
        {levels.map((level, i) => (
          <motion.div
            key={level.label}
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.12, duration: 0.45 }}
            className={`px-4 py-3.5 text-center ${i === 0 ? "rounded-t-[28px] rounded-b-[10px]" : i === levels.length - 1 ? "rounded-b-[20px] rounded-t-[10px]" : "rounded-[10px]"}`}
            style={{ width: level.width, background: level.bg }}
          >
            <p className="label-caps text-ink-700">{level.label} <span className="normal-case tracking-normal text-muted">· {level.hint}</span></p>
            <p className="mt-1 font-display text-[18px] leading-snug text-ink-900">{level.notes.join(" · ")}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

export function FragranceDetail({ fragrance, meta, onClose, onDeleted, onUpdated }) {
  const [fill, setFill] = useState(fragrance?.fill_level ?? 100);
  const [fillSaved, setFillSaved] = useState(false);

  useEffect(() => { setFill(fragrance?.fill_level ?? 100); }, [fragrance?.id, fragrance?.fill_level]);

  async function commitFill(value) {
    if (value === fragrance.fill_level) return;
    try {
      onUpdated(await api.updateFillLevel(fragrance.id, value));
      setFillSaved(true);
      setTimeout(() => setFillSaved(false), 1600);
    } catch {
      setFill(fragrance.fill_level ?? 100);
    }
  }

  return (
    <AnimatePresence>
      {fragrance && (
        <ProductPage
          key={fragrance.id}
          entry={fragrance}
          brand={fragrance.brand}
          title={fragrance.name || "Duft"}
          subtitle={[fragrance.concentration, fragrance.family, fragrance.bottle_size ? `${fragrance.bottle_size} ml` : ""].filter(Boolean).join(" · ")}
          kindLabel="Duft"
          meta={meta}
          onClose={onClose}
          onDeleted={onDeleted}
          onUpdated={onUpdated}
          editFields={FragranceFields}
          loadBrands={() => api.getFragranceBrands()}
          onSave={(draft) => api.updateFragrance(fragrance.id, draft)}
          onReanalyze={(regen) => api.reanalyzeFragrance(fragrance.id, regen)}
          onGenerateImage={() => api.generateFragranceImage(fragrance.id)}
          onToggleFavorite={(fav) => api.toggleFragranceFavorite(fragrance.id, fav)}
          onDeleteEntry={() => api.deleteFragrance(fragrance.id)}
        >
          {fragrance.expired && (
            <Alert title="Haltbarkeit überschritten">
              Geöffnet am {formatDate(fragrance.opened_at)}, vermutlich gekippt seit {formatDate(fragrance.expires_at)}. Riech vor dem Tragen kurz nach – Zitrusnoten kippen zuerst.
            </Alert>
          )}

          <Pyramid fragrance={fragrance} />

          {/* Füllstand direkt hier, ohne Bearbeiten-Modus */}
          <div>
            <FillLevelSlider value={fill} onChange={setFill} onCommit={commitFill} bottleSize={fragrance.bottle_size} />
            <p className={`mt-1.5 text-[12px] transition-opacity ${fillSaved ? "text-muted opacity-100" : "opacity-0"}`}>Gespeichert.</p>
          </div>

          <SpecSheet
            groups={[
              { title: "Wann tragen", rows: [["Jahreszeiten", list(fragrance.seasons)], ["Tageszeit", cap(fragrance.time_of_day)], ["Passt zu", list(fragrance.occasions)]] },
              { title: "Auf der Haut", rows: [["Sillage", cap(fragrance.sillage)], ["Haltbarkeit", cap(fragrance.longevity)]] },
              {
                title: "Der Duft",
                rows: [["Familie", [fragrance.family, fragrance.secondary_family].filter(Boolean).join(", ")], ["Konzentration", fragrance.concentration], ["Linie", fragrance.line], ["Für", fragrance.audience], ["Erschienen", fragrance.year], ["Parfumeur", fragrance.perfumer]],
              },
              {
                title: "Flakon",
                rows: [
                  ["Größe", unit(fragrance.bottle_size, "ml")], ["Anzahl", fragrance.quantity > 1 ? `${fragrance.quantity} Flakons` : ""], ["Geöffnet", formatDate(fragrance.opened_at)],
                  ["Haltbar bis", fragrance.expires_at && !fragrance.expired ? formatDate(fragrance.expires_at) : ""], ["Gekauft", formatDate(fragrance.purchase_date)],
                  ["Kaufpreis", money(fragrance.purchase_price, fragrance.currency)], ["Batch-Code", fragrance.batch_code],
                ],
              },
            ]}
          />

          {fragrance.notes && <Note text={fragrance.notes} />}
        </ProductPage>
      )}
    </AnimatePresence>
  );
}

// ══════════════════════════════════════════════════════════════
//  Accessoire
// ══════════════════════════════════════════════════════════════

export function AccessoryDetail({ accessory, meta, onClose, onDeleted, onUpdated }) {
  return (
    <AnimatePresence>
      {accessory && (
        <ProductPage
          key={accessory.id}
          entry={accessory}
          brand={accessory.brand}
          title={accessory.name || [accessory.brand, accessory.type].filter(Boolean).join(" ") || "Accessoire"}
          subtitle={[accessory.type, accessory.material, accessory.color].filter(Boolean).join(" · ")}
          kindLabel="Accessoire"
          meta={meta}
          onClose={onClose}
          onDeleted={onDeleted}
          onUpdated={onUpdated}
          editFields={AccessoryFields}
          loadBrands={() => api.getAccessoryBrands()}
          onSave={(draft) => api.updateAccessory(accessory.id, draft)}
          onReanalyze={(regen) => api.reanalyzeAccessory(accessory.id, regen)}
          onGenerateImage={() => api.generateAccessoryImage(accessory.id)}
          onToggleFavorite={(fav) => api.toggleAccessoryFavorite(accessory.id, fav)}
          onDeleteEntry={() => api.deleteAccessory(accessory.id)}
        >
          <SpecSheet
            groups={[
              { title: "Beschaffenheit", rows: [["Typ", accessory.type], ["Modell", accessory.model], ["Material", [accessory.material, accessory.secondary_material].filter(Boolean).join(", ")], ["Farbe", accessory.color], ["Stein / Besatz", accessory.stone], ["Baujahr", accessory.year]] },
              { title: "Tragen", rows: [["Stil", cap(accessory.style)], ["Passt zu", list(accessory.occasions)]] },
              {
                title: "Besitz",
                rows: [
                  ["Zustand", cap(accessory.condition)], ["Papiere", accessory.authenticity_card ? "Zertifikat vorhanden" : ""], ["Gekauft", formatDate(accessory.purchase_date)],
                  ["Kaufpreis", money(accessory.purchase_price, accessory.currency)], ["Aktueller Wert", money(accessory.current_value, accessory.currency)],
                  ["Garantie bis", formatDate(accessory.warranty_until)], ["Referenz", accessory.reference],
                ],
              },
            ]}
          />

          {accessory.notes && <Note text={accessory.notes} />}
        </ProductPage>
      )}
    </AnimatePresence>
  );
}
