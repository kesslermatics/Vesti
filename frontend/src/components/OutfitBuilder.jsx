/**
 * OutfitBuilder – einen Look zusammenstellen, bearbeiten oder einen Vorschlag des Stylisten übernehmen.
 * Vollbild-Seite: oben wächst der Flat-Lay mit, darunter Teile, Uhr/Duft/Accessoire, Anlass,
 * Name und das Urteil des Stylisten.
 *
 * Props:
 *   open, onClose
 *   onSaved(outfit)   – nach dem Speichern
 *   onDeleted(id)     – nach dem Löschen (nur beim Bearbeiten)
 *   items, watches, fragrances, accessories – die Sammlungen des Nutzers
 *   meta              – /api/meta (occasions, seasons, category_groups)
 *   useAiImages
 *   prefill           – { _editId?, item_ids, watch_id, fragrance_id, accessory_id, occasion, season, weather, title, why, ai_rating? }
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Gem, Loader2, Plus, Search, Sparkles, Trash2, Watch as WatchIcon, Droplets, X } from "lucide-react";
import { api } from "../api";
import Picker, { Dropdown } from "./boutique/Picker";
import FlatLay, { layerSort } from "./boutique/FlatLay";
import { imageBox, pickThumb } from "./boutique/GarmentCard";
import ScoreRing from "./boutique/ScoreRing";
import PinnedPhoto from "./boutique/PinnedPhoto";
import { confirmDialog } from "./ConfirmDialog";
import { useLayer } from "./layers";

const WEATHER = ["warm und sonnig", "angenehm", "kühl", "kalt", "regnerisch"];
const nameOf = (entry) => {
  if (!entry) return "";
  const joined = [entry.brand, entry.name || entry.model || entry.type].filter(Boolean).join(" ");
  return joined.replace(/^(.+) \1/, "$1");
};

// ── Das Urteil des Stylisten ─────────────────────────────────────────
function RatingSheet({ rating, onClose }) {
  const layerRef = useLayer(true, onClose);
  return createPortal(
    <motion.div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-ink-900/35 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <motion.div
        ref={layerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Urteil des Stylisten"
        className="relative max-h-[86dvh] w-full overflow-y-auto overscroll-contain rounded-t-[28px] outline-none bg-[#fbfaf7] p-6 sm:max-w-md sm:rounded-[28px]"
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1.5rem)" }}
        initial={{ y: 40 }}
        animate={{ y: 0 }}
        exit={{ y: 40 }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
      >
        <div className="flex items-start gap-4">
          <ScoreRing score={rating.score ?? 0} size={56} />
          <div className="min-w-0 flex-1">
            <p className="label-caps text-muted">Urteil des Stylisten</p>
            <p className="mt-1 font-display text-[22px] font-semibold leading-snug text-ink-900">{rating.verdict}</p>
          </div>
          <button onClick={onClose} aria-label="Schließen" className="-mr-2 -mt-1 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-ink-900 hover:bg-linen"><X size={19} /></button>
        </div>
        {rating.strengths?.length > 0 && (
          <div className="mt-6">
            <p className="label-caps mb-2 text-muted">Was funktioniert</p>
            <ul className="space-y-2">
              {rating.strengths.map((s) => (
                <li key={s} className="flex gap-2.5 text-[14.5px] leading-relaxed text-ink-800"><Check size={15} className="mt-1 flex-shrink-0 text-ink-900" />{s}</li>
              ))}
            </ul>
          </div>
        )}
        {rating.suggestions?.length > 0 && (
          <div className="mt-5">
            <p className="label-caps mb-2 text-muted">Hinweise</p>
            <ul className="space-y-2">
              {rating.suggestions.map((s) => (
                <li key={s} className="flex gap-2.5 text-[14.5px] leading-relaxed text-ink-800"><span className="mt-0.5 flex-shrink-0 text-muted">→</span>{s}</li>
              ))}
            </ul>
          </div>
        )}
        {rating.summary && <p className="mt-6 border-t border-hairline pt-5 font-display text-[18px] italic leading-snug text-ink-700">{rating.summary}</p>}
      </motion.div>
    </motion.div>,
    document.body
  );
}

// ── Teile aus der Garderobe wählen ───────────────────────────────────
function ItemPickerSheet({ open, onClose, items, selectedIds, onToggle, useAiImages }) {
  const layerRef = useLayer(open, onClose);
  const [q, setQ] = useState("");
  useEffect(() => { if (open) setQ(""); }, [open]);
  const filtered = q.trim()
    ? items.filter((it) => {
        const s = [it.name, it.category, it.color, it.brand, it.material].filter(Boolean).join(" ").toLowerCase();
        return q.toLowerCase().split(/\s+/).every((t) => s.includes(t));
      })
    : items;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={layerRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label="Teile wählen"
          className="fixed inset-0 z-[70] flex flex-col bg-paper outline-none"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", stiffness: 320, damping: 34 }}
        >
          <div className="flex-shrink-0 px-5" style={{ paddingTop: "max(env(safe-area-inset-top), 0.75rem)" }}>
            <div className="flex items-center gap-3 py-2">
              <button onClick={onClose} aria-label="Schließen" className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen"><X size={20} /></button>
              <h2 className="min-w-0 flex-1 font-display text-[26px] font-semibold text-ink-900">Teile wählen</h2>
              <span className="text-[13px] tabular-nums text-muted">{selectedIds.length} gewählt</span>
            </div>
            <label className="mb-3 flex items-center gap-2.5 border-b border-ink-900/25 pb-2">
              <Search size={16} className="text-muted" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Farbe, Kategorie, Marke …" className="min-w-0 flex-1 bg-transparent text-[16px] text-ink-900 placeholder:text-muted/70 outline-none [&::-webkit-search-cancel-button]:appearance-none" />
            </label>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {filtered.map((item) => {
                const on = selectedIds.includes(item.id);
                return (
                  <button key={item.id} onClick={() => onToggle(item.id)} aria-pressed={on} className="text-left">
                    <div className={`relative aspect-square overflow-hidden rounded-2xl ${imageBox(pickThumb(item, useAiImages))} transition ${on ? "ring-2 ring-ink-900 ring-offset-2 ring-offset-paper" : ""}`}>
                      <img src={pickThumb(item, useAiImages)} alt={item.name} className="h-full w-full object-contain" />
                      {on && <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink-900 text-paper"><Check size={14} /></span>}
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[12px] leading-tight text-ink-800">{item.name || item.category}</p>
                  </button>
                );
              })}
            </div>
            {filtered.length === 0 && <p className="py-10 text-center text-[14px] text-muted">Nichts gefunden.</p>}
          </div>
          <div className="flex-shrink-0 border-t border-hairline px-5 py-3">
            <button onClick={onClose} className="h-12 w-full rounded-full bg-ink-900 text-[15px] font-medium text-paper">
              {selectedIds.length ? `${selectedIds.length} ${selectedIds.length === 1 ? "Teil" : "Teile"} übernehmen` : "Fertig"}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

// ── Uhr, Duft oder Accessoire ────────────────────────────────────────
function ExtraRow({ title, Icon, entries, current, onPick, useAiImages, divider }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  return (
    <div className={`flex items-center gap-3 py-3 ${divider ? "border-t border-hairline" : ""}`}>
      {current ? (
        <img src={pickThumb(current, useAiImages)} alt="" className={`h-12 w-12 flex-shrink-0 rounded-xl object-contain ${imageBox(pickThumb(current, useAiImages))}`} />
      ) : (
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl border border-dashed border-ink-900/20 text-muted"><Icon size={18} strokeWidth={1.5} /></span>
      )}
      <button ref={anchorRef} type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="min-w-0 flex-1 text-left">
        <span className="label-caps block text-muted">{title}</span>
        <span className={`block truncate text-[15px] ${current ? "text-ink-900" : "text-muted"}`}>{current ? nameOf(current) : `${title} wählen`}</span>
      </button>
      {current && (
        <button type="button" onClick={() => onPick(null)} aria-label={`${title} entfernen`} className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-linen hover:text-ink-900"><X size={16} /></button>
      )}
      <Dropdown
        anchorRef={anchorRef}
        open={open}
        label={title}
        minWidth={280}
        options={entries.map((e) => ({ value: e.id, label: nameOf(e) || title, image: pickThumb(e, useAiImages) }))}
        selected={current?.id ?? ""}
        allowEmpty={false}
        onPick={(id) => { setOpen(false); onPick(id); }}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

function Section({ title, action, children }) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between border-b border-hairline pb-2">
        <h3 className="label-caps text-ink-900">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

// ── Haupt-Komponente ─────────────────────────────────────────────────
export default function OutfitBuilder({
  open,
  onClose,
  onSaved,
  onDeleted,
  items = [],
  watches = [],
  fragrances = [],
  accessories = [],
  meta,
  useAiImages = true,
  prefill = null,
}) {
  const [selectedItemIds, setSelectedItemIds] = useState([]);
  const [watchId, setWatchId] = useState(null);
  const [fragranceId, setFragranceId] = useState(null);
  const [accessoryId, setAccessoryId] = useState(null);
  const [occasion, setOccasion] = useState("");
  const [season, setSeason] = useState("");
  const [weather, setWeather] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [savedId, setSavedId] = useState(null); // gesetzt beim Bearbeiten: Speichern aktualisiert statt neu anzulegen
  const [tryonUrl, setTryonUrl] = useState("");      // gespeicherte Anprobe
  const [pendingTryon, setPendingTryon] = useState(null); // Anprobe vom Stylisten, wird beim Speichern übernommen
  const [tryonBusy, setTryonBusy] = useState(false);
  const [tryonFresh, setTryonFresh] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [rating, setRating] = useState(null);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [ratingLoading, setRatingLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const p = prefill || {};
    setSelectedItemIds(p.item_ids || []);
    setWatchId(p.watch_id || null);
    setFragranceId(p.fragrance_id || null);
    setAccessoryId(p.accessory_id || null);
    setOccasion(p.occasion || "");
    setSeason(p.season || "");
    setWeather(p.weather || "");
    setTitle(p.title || "");
    setDescription(p.why || p.description || "");
    setSavedId(p._editId || null);
    setRating(p.ai_rating || null);
    setTryonUrl(p.tryon_url || "");
    setPendingTryon(p.tryon || null);
    setTryonFresh(false);
    setRatingOpen(false);
    setError("");
  }, [open, prefill]);

  const toggleItem = (id) => setSelectedItemIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  const selectedItems = useMemo(
    () => layerSort(selectedItemIds.map((id) => items.find((it) => it.id === id)).filter(Boolean), meta?.category_groups),
    [selectedItemIds, items, meta]
  );
  const currentWatch = watches.find((w) => w.id === watchId) || null;
  const currentFragrance = fragrances.find((f) => f.id === fragranceId) || null;
  const currentAccessory = accessories.find((a) => a.id === accessoryId) || null;

  const payload = {
    item_ids: selectedItemIds,
    watch_id: watchId,
    fragrance_id: fragranceId,
    accessory_id: accessoryId,
    occasion,
    season,
    weather,
    title: title.trim(),
    description: description.trim(),
  };

  async function persist() {
    let saved = savedId ? await api.updateSavedOutfit(savedId, payload) : await api.createSavedOutfit(payload);
    setSavedId(saved.id);
    if (!title) setTitle(saved.title);
    if (!description) setDescription(saved.description || "");
    // Eine Anprobe aus den Vorschlägen des Stylisten wird mit dem Look gespeichert, ohne neu zu generieren
    if (pendingTryon && !tryonUrl) {
      saved = await api.saveOutfitTryon(saved.id, { image_base64: pendingTryon.base64, image_mime: pendingTryon.mime });
      setTryonUrl(saved.tryon_url);
      setPendingTryon(null);
    }
    onSaved?.(saved);
    return saved;
  }

  // Neue Anprobe zum Look: wird gespeichert und ersetzt die vorige
  async function makeTryon() {
    if (!selectedItemIds.length) return setError("Wähle mindestens ein Teil aus.");
    setTryonBusy(true);
    setError("");
    try {
      const saved = await persist();
      const updated = await api.saveOutfitTryon(saved.id);
      setTryonFresh(true);
      setTryonUrl(updated.tryon_url);
      setPendingTryon(null);
      onSaved?.(updated);
    } catch (e) {
      setError(e.message || "Anprobe fehlgeschlagen.");
    } finally {
      setTryonBusy(false);
    }
  }

  async function save() {
    if (!selectedItemIds.length) return setError("Wähle mindestens ein Teil aus.");
    setSaving(true);
    setError("");
    try {
      await persist();
      onClose();
    } catch (e) {
      setError(e.message || "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  async function rate() {
    if (!selectedItemIds.length) return setError("Wähle mindestens ein Teil aus.");
    setRatingLoading(true);
    setError("");
    try {
      // Bewertet wird der gespeicherte Stand
      const saved = await persist();
      setRating(await api.rateSavedOutfit(saved.id));
      setRatingOpen(true);
    } catch (e) {
      setError(e.message || "Bewertung fehlgeschlagen.");
    } finally {
      setRatingLoading(false);
    }
  }

  async function remove() {
    if (!savedId || !(await confirmDialog({ title: `„${title || "Dieser Look"}“ löschen?`, confirmLabel: "Löschen" }))) return;
    setDeleting(true);
    try {
      await api.deleteSavedOutfit(savedId);
      onDeleted?.(savedId);
      onClose();
    } catch (e) {
      setError(e.message || "Löschen fehlgeschlagen.");
    } finally {
      setDeleting(false);
    }
  }

  const editing = Boolean(prefill?._editId);
  const layerRef = useLayer(open, onClose);

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={layerRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={editing ? "Look bearbeiten" : "Neuer Look"}
            className="fixed inset-0 z-50 flex flex-col bg-paper outline-none"
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 40 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Kopfleiste */}
            <div className="flex-shrink-0 bg-paper/90 backdrop-blur-md" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
              <div className="mx-auto flex max-w-lg items-center gap-2 px-4 py-2">
                <button onClick={onClose} aria-label="Zurück" className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen"><ArrowLeft size={20} /></button>
                <p className="min-w-0 flex-1 truncate text-center font-display text-[19px] font-semibold text-ink-900">{editing ? "Look bearbeiten" : "Neuer Look"}</p>
                {editing ? (
                  <button onClick={remove} disabled={deleting} aria-label="Look löschen" className="flex h-11 w-11 items-center justify-center rounded-full text-clay-600 hover:bg-linen disabled:opacity-40">
                    {deleting ? <Loader2 size={18} className="animate-spin" /> : <Trash2 size={18} />}
                  </button>
                ) : <span className="w-11" />}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain">
              <div className="mx-auto max-w-lg space-y-9 px-5 pb-6 pt-2">
                {error && <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}

                {/* Der Look wächst mit */}
                <FlatLay
                  pieces={selectedItems}
                  useAiImages={useAiImages}
                  animate
                  empty={
                    <button onClick={() => setPickerOpen(true)} className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-[24px] border border-dashed border-ink-900/20 text-muted hover:border-ink-900/40 hover:text-ink-900">
                      <Plus size={22} strokeWidth={1.5} />
                      <span className="text-[14px]">Teile aus deiner Garderobe wählen</span>
                    </button>
                  }
                />

                {/* Die gespeicherte Anprobe des Looks */}
                {selectedItems.length > 0 && (
                  <Section
                    title="Anprobe"
                    action={
                      <button onClick={makeTryon} disabled={tryonBusy} className="flex items-center gap-1.5 text-[13px] font-medium text-ink-900 disabled:opacity-40">
                        {tryonBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                        {tryonUrl || pendingTryon ? "Neu anprobieren" : "Anprobe erstellen"}
                      </button>
                    }
                  >
                    {tryonUrl || pendingTryon || tryonBusy ? (
                      <PinnedPhoto
                        src={pendingTryon && !tryonUrl ? `data:${pendingTryon.mime};base64,${pendingTryon.base64}` : tryonUrl || null}
                        loading={tryonBusy}
                        caption={title || "Dein Look"}
                        arrive={tryonFresh}
                      />
                    ) : (
                      <p className="text-[14px] leading-relaxed text-muted">So sähe der Look getragen aus. Die Anprobe wird mit dem Look gespeichert; du kannst sie jederzeit neu erstellen.</p>
                    )}
                  </Section>
                )}

                <Section
                  title={`Teile${selectedItems.length ? ` · ${selectedItems.length}` : ""}`}
                  action={<button onClick={() => setPickerOpen(true)} className="flex items-center gap-1 text-[13px] font-medium text-ink-900"><Plus size={14} />Hinzufügen</button>}
                >
                  {selectedItems.length > 0 ? (
                    <ul className="divide-y divide-hairline">
                      {selectedItems.map((item) => (
                        <li key={item.id} className="flex items-center gap-3 py-2.5">
                          <img src={pickThumb(item, useAiImages)} alt="" className={`h-12 w-12 flex-shrink-0 rounded-xl object-contain ${imageBox(pickThumb(item, useAiImages))}`} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-display text-[17px] font-semibold text-ink-900">{item.name || item.category}</p>
                            <p className="label-caps truncate text-muted">{[item.brand, item.category].filter(Boolean).join(" · ")}</p>
                          </div>
                          <button onClick={() => toggleItem(item.id)} aria-label={`${item.name} entfernen`} className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-linen hover:text-ink-900"><X size={16} /></button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[14px] text-muted">Noch keine Teile gewählt.</p>
                  )}
                </Section>

                {(watches.length > 0 || fragrances.length > 0 || accessories.length > 0) && (
                  <Section title="Dazu">
                    {watches.length > 0 && <ExtraRow title="Uhr" Icon={WatchIcon} entries={watches} current={currentWatch} onPick={setWatchId} useAiImages={useAiImages} />}
                    {fragrances.length > 0 && <ExtraRow title="Duft" Icon={Droplets} entries={fragrances} current={currentFragrance} onPick={setFragranceId} useAiImages={useAiImages} divider />}
                    {accessories.length > 0 && <ExtraRow title="Accessoire" Icon={Gem} entries={accessories} current={currentAccessory} onPick={setAccessoryId} useAiImages={useAiImages} divider />}
                  </Section>
                )}

                <Section title="Anlass & Wetter">
                  <div className="grid grid-cols-2 gap-x-5 gap-y-6">
                    <Picker label="Anlass" value={occasion} onChange={setOccasion} options={meta?.occasions || []} />
                    <Picker label="Saison" value={season} onChange={setSeason} options={meta?.seasons || []} />
                    <div className="col-span-2">
                      <Picker label="Wetter" value={weather} onChange={setWeather} options={WEATHER} placeholder="Egal" emptyLabel="Egal" />
                    </div>
                  </div>
                </Section>

                <Section title="Name">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Leer lassen, dann benennt ihn der Stylist"
                    className="w-full border-b border-ink-900/25 bg-transparent py-1.5 font-display text-[24px] font-semibold text-ink-900 placeholder:font-sans placeholder:text-[15px] placeholder:font-normal placeholder:text-muted/60 outline-none focus:border-ink-900"
                  />
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    placeholder="Beschreibung (optional)"
                    className="mt-4 w-full resize-none border-b border-ink-900/25 bg-transparent py-2 font-display text-[17px] italic leading-snug text-ink-700 placeholder:font-sans placeholder:text-[15px] placeholder:not-italic placeholder:text-muted/60 outline-none focus:border-ink-900"
                  />
                </Section>

                {/* Das Urteil des Stylisten */}
                <section className="flex items-center gap-4 rounded-[22px] border border-hairline bg-[#fbfaf7] p-4">
                  {rating ? <ScoreRing score={rating.score ?? 0} size={46} /> : <span className="flex h-[46px] w-[46px] items-center justify-center rounded-full border border-dashed border-ink-900/25 text-muted"><Sparkles size={18} strokeWidth={1.5} /></span>}
                  <button type="button" onClick={() => rating && setRatingOpen(true)} disabled={!rating} className="min-w-0 flex-1 text-left">
                    <span className="label-caps block text-muted">Urteil des Stylisten</span>
                    <span className="mt-0.5 line-clamp-2 block text-[14px] leading-snug text-ink-800">{rating ? rating.verdict : "Was funktioniert, was fehlt noch?"}</span>
                  </button>
                  <button onClick={rate} disabled={ratingLoading || !selectedItemIds.length} className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-full border border-ink-900 px-4 text-[13px] font-medium text-ink-900 disabled:opacity-40">
                    {ratingLoading && <Loader2 size={14} className="animate-spin" />}{rating ? "Neu" : "Bewerten"}
                  </button>
                </section>
              </div>
            </div>

            {/* Speichern bleibt in Reichweite */}
            <div className="flex-shrink-0 border-t border-hairline bg-paper px-5 py-3" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.75rem)" }}>
              <div className="mx-auto flex max-w-lg items-center gap-2">
                <button onClick={onClose} className="h-12 rounded-full px-5 text-[15px] font-medium text-ink-700 hover:bg-linen">Abbrechen</button>
                <button onClick={save} disabled={saving || !selectedItemIds.length} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper disabled:opacity-40">
                  {saving ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />} {editing ? "Änderungen speichern" : "Look speichern"}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ItemPickerSheet open={pickerOpen} onClose={() => setPickerOpen(false)} items={items} selectedIds={selectedItemIds} onToggle={toggleItem} useAiImages={useAiImages} />

      <AnimatePresence>
        {ratingOpen && rating && <RatingSheet rating={rating} onClose={() => setRatingOpen(false)} />}
      </AnimatePresence>
    </>
  );
}
