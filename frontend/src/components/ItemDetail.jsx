import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, Check, Flame, FlaskConical, Heart, ImageOff, ImagePlus, Info, Loader2, Minus, MoreHorizontal,
  Pencil, Plus, RefreshCw, Shirt, Sparkles, Trash2, WashingMachine, Wind,
} from "lucide-react";
import { api, fileToBase64 } from "../api";
import { GroupedSelectField, SelectField, TextField } from "./Field";
import BrandField from "./BrandField";
import Picker from "./boutique/Picker";
import freshImages from "./boutique/freshImages";
import PinnedPhoto from "./boutique/PinnedPhoto";
import { confirmDialog } from "./ConfirmDialog";
import { useLayer } from "./layers";
import { imageBox } from "./boutique/GarmentCard";

// ── Bezeichnungen für die Detail-Schlüssel der KI ─────────────────────
const DETAIL_LABELS = {
  aermellänge: "Ärmel", kragenform: "Kragen", passform: "Passform", verschluss: "Verschluss", schnitt: "Schnitt",
  länge: "Länge", futter: "Futter", kapuze: "Kapuze", bund: "Bund", bundart: "Bund", trägerart: "Träger",
  bügelfalte: "Bügelfalte", strickart: "Strick", breite: "Breite", sohlenart: "Sohle", absatzhöhe: "Absatz",
  knöpfe: "Knöpfe", art: "Art", taschen: "Taschen", ausschnitt: "Ausschnitt", stretch: "Stretch", waschung: "Waschung",
  obermaterial: "Obermaterial", profil: "Profil", schafthöhe: "Schaft", kragen: "Kragen", besonderheiten: "Besonderheiten",
  anzahl_taschen: "Taschen", lederart: "Leder", wasserabweisend: "Wasserabweisend", füllung: "Füllung",
};
export const MATERIAL_LABELS = { composition: "Zusammensetzung", leather_type: "Leder", lining: "Futter", sole: "Sohle", origin: "Herkunft" };
const CARE = [
  ["wash_temp", "Waschen", WashingMachine],
  ["dry", "Trocknen", Wind],
  ["iron", "Bügeln", Flame],
  ["bleach", "Bleichen", FlaskConical],
  ["dry_clean", "Reinigung", Sparkles],
  ["special", "Hinweis", Info],
];
export const detailLabel = (key) => DETAIL_LABELS[key] || key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const capitalize = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

// Erst das Vorschaubild, das große Bild legt sich darüber. Ist es geladen, verschwindet das
// Vorschaubild: Bei freigestellten Bildern schimmerte es sonst unscharf am Rand durch.
function Slide({ slide, alt, lazy }) {
  const fullRef = useRef(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (fullRef.current?.complete && fullRef.current.naturalWidth) setLoaded(true);
  }, []);
  return (
    <div className={`relative aspect-square w-full flex-shrink-0 snap-center ${slide.studio ? "" : "bg-[#efede8]"}`}>
      {!loaded && <img src={slide.thumb} alt="" className="absolute inset-0 h-full w-full object-contain" draggable={false} />}
      <img ref={fullRef} src={slide.full} alt={alt} loading={lazy ? "lazy" : "eager"} onLoad={() => setLoaded(true)} className="absolute inset-0 h-full w-full object-contain" draggable={false} />
    </div>
  );
}

// ── Galerie: Studiobild zuerst, dann die eigenen Fotos; wischbar, nichts abgeschnitten ──
export function Gallery({ item }) {
  const own = item.image_urls?.length ? item.image_urls : [item.image_url];
  const ownThumbs = item.thumbnail_urls?.length ? item.thumbnail_urls : [item.thumbnail_url || item.image_url];
  const slides = [
    ...(item.has_ai_image ? [{ full: item.ai_image_url, thumb: item.ai_thumbnail_url || item.ai_image_url, studio: true }] : []),
    ...own.map((full, i) => ({ full, thumb: ownThumbs[i] || full, studio: false })),
  ];
  const ref = useRef(null);
  const [active, setActive] = useState(0);
  useEffect(() => { setActive(0); ref.current?.scrollTo({ left: 0 }); }, [item.id]);

  const go = (index) => {
    const el = ref.current;
    if (el) el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" });
  };

  return (
    <div>
      <div
        ref={ref}
        onScroll={(e) => setActive(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="rail flex snap-x snap-mandatory overflow-x-auto rounded-[26px]"
      >
        {slides.map((slide, i) => (
          <Slide key={slide.full} slide={slide} alt={i === 0 ? item.name : ""} lazy={i > 0} />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between">
        <p className="label-caps text-muted">{slides[active]?.studio ? "Studio" : "Eigenes Foto"}</p>
        {slides.length > 1 && (
          <div className="flex items-center gap-2">
            {slides.map((slide, i) => (
              <button
                key={slide.full}
                onClick={() => go(i)}
                aria-label={`Bild ${i + 1} von ${slides.length}`}
                aria-current={i === active ? "true" : undefined}
                className="hit flex h-6 items-center"
              >
                <span className={`block h-1.5 rounded-full transition-[width,background-color] duration-300 ${i === active ? "w-5 bg-ink-900" : "w-1.5 bg-ink-900/20"}`} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Das Hängeetikett: alle Eigenschaften eines Teils, mit Loch und Faden ──
function HangTag({ rows, quantity, onQuantity, qtyBusy }) {
  return (
    <div className="relative pt-7">
      <svg className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2" width="60" height="34" viewBox="0 0 60 34" fill="none" aria-hidden="true">
        <path d="M30 33 C 30 18, 12 14, 6 2" stroke="#b9a98f" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
      <div className="relative rounded-[20px] border border-hairline bg-[#fbfaf7] px-5 pb-4 pt-8 shadow-[0_10px_30px_-18px_rgba(28,25,22,0.35)]">
        <span className="absolute left-1/2 top-3 h-3.5 w-3.5 -translate-x-1/2 rounded-full border border-hairline bg-paper" aria-hidden="true" />
        <dl className="divide-y divide-hairline">
          {rows.map(([key, value]) => (
            <div key={key} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="label-caps flex-shrink-0 text-muted">{key}</dt>
              <dd className="text-right text-[14.5px] text-ink-900">{value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 pt-3">
            <dt className="label-caps text-muted">Im Schrank</dt>
            <dd className="flex items-center gap-1">
              <button onClick={() => onQuantity(-1)} disabled={qtyBusy || quantity <= 1} aria-label="Eins weniger" className="hit flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-900 disabled:opacity-30">
                <Minus size={14} />
              </button>
              <span className="w-12 text-center text-[14.5px] tabular-nums text-ink-900">{quantity} Stk.</span>
              <button onClick={() => onQuantity(1)} disabled={qtyBusy} aria-label="Eins mehr" className="hit flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-900 disabled:opacity-30">
                <Plus size={14} />
              </button>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

// ── Das eingenähte Pflegeetikett ──
export function CareLabel({ care }) {
  const rows = CARE.filter(([key]) => care?.[key]);
  if (!rows.length) return null;
  return (
    <div className="rounded-[16px] bg-[#f2eee6] p-1.5">
      <div className="rounded-[12px] border border-dashed border-[#cbbfa9] px-4 py-3.5">
        <p className="label-caps mb-2.5 text-center text-muted">Pflege</p>
        <ul className="space-y-2">
          {rows.map(([key, title, Icon]) => (
            <li key={key} className="flex items-start gap-3 text-[14px]">
              <Icon size={16} strokeWidth={1.6} className="mt-0.5 flex-shrink-0 text-ink-700" />
              <span className="w-20 flex-shrink-0 text-muted">{title}</span>
              <span className="text-ink-900">{care[key]}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function Menu({ open, onClose, entries }) {
  useLayer(open, onClose, { dialog: false });
  return (
    <>
      {/* Klickfläche zum Schließen: außerhalb der Animation, damit sie sofort verschwindet */}
      {open && <div className="absolute inset-0 z-20" onClick={onClose} />}
      <AnimatePresence>
        {open && (
          <motion.div
            key="menu"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            style={{ top: "calc(max(env(safe-area-inset-top), 0.5rem) + 3.5rem)" }}
            className="absolute right-4 z-30 w-60 origin-top-right overflow-hidden rounded-2xl border border-hairline bg-[#fbfaf7] shadow-[0_18px_40px_-12px_rgba(28,25,22,0.35)]"
            role="menu"
          >
            {entries.filter(Boolean).map(({ label: text, Icon, onClick, danger }, i) => (
              <button
                key={text}
                role="menuitem"
                onClick={() => { onClose(); onClick(); }}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left text-[14px] transition hover:bg-linen ${i ? "border-t border-hairline" : ""} ${danger ? "text-clay-600" : "text-ink-900"}`}
              >
                <Icon size={16} strokeWidth={1.7} />{text}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// Ein Abschnitt des Bearbeiten-Formulars: Etikett-Überschrift, darunter zwei Spalten
export function EditSection({ title, children }) {
  return (
    <section>
      <h3 className="label-caps mb-4 border-b border-hairline pb-2 text-ink-900">{title}</h3>
      <div className="grid grid-cols-2 gap-x-5 gap-y-6">{children}</div>
    </section>
  );
}

const SUITABILITY = {
  perfekt: { text: "Passt perfekt", tone: "text-emerald-700" },
  geht: { text: "Geht gut", tone: "text-ink-800" },
  notlösung: { text: "Eher eine Notlösung", tone: "text-amber-700" },
  ungeeignet: { text: "Passt nicht zum Anlass", tone: "text-clay-600" },
};

export const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } },
};

/**
 * Die Produktseite eines Teils, wie in einer Boutique: großes Bild, der Name in der
 * Serifenschrift, alle Eigenschaften auf einem Hängeetikett, die Pflege auf einem
 * eingenähten Etikett. Seltene Aktionen liegen im Menü oben rechts.
 */
export default function ItemDetail({ item, meta, onClose, onDeleted, onUpdated, useAiImages = false }) {
  const [occasion, setOccasion] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [qtyBusy, setQtyBusy] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [reanalyzeBusy, setReanalyzeBusy] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  const [tryonBusy, setTryonBusy] = useState(false);
  const [tryonImage, setTryonImage] = useState(null); // { base64, mime }
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [brands, setBrands] = useState({ mine: [], suggestions: [] });
  const fileRef = useRef(null);
  const scrollRef = useRef(null);

  const open = Boolean(item);
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); }, [item?.id]);

  function startEdit() {
    setEditData({
      name: item.name || "", category: item.category || "", color: item.color || "", material: item.material || "",
      pattern: item.pattern || "", style: item.style || "", occasion: item.occasion || "", season: item.season || "",
      description: item.description || "", brand: item.brand || "",
    });
    api.getBrands().then(setBrands).catch(() => {});
    setEditing(true);
  }
  function cancelEdit() { setEditing(false); setEditData(null); }

  // Jede Aktion: Ladezustand an, Fehler anzeigen, Ladezustand sicher wieder aus.
  async function run(setBusy, action, fallback) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err.message || fallback);
    } finally {
      setBusy(false);
    }
  }

  const saveEdit = () => run(setSaveBusy, async () => {
    onUpdated?.(await api.updateItem(item.id, editData));
    setEditing(false);
    setEditData(null);
  }, "Speichern fehlgeschlagen.");

  const changeQty = (delta) => {
    const next = Math.max(1, (item.quantity || 1) + delta);
    if (next === (item.quantity || 1)) return;
    run(setQtyBusy, async () => onUpdated?.(await api.updateQuantity(item.id, next)), "Stückzahl konnte nicht geändert werden.");
  };
  const toggleFav = () => run(setFavBusy, async () => onUpdated?.(await api.toggleFavorite(item.id, !item.favorite)), "Favorit konnte nicht geändert werden.");
  const generateAiImage = () => run(setAiBusy, async () => {
    try {
      onUpdated?.(freshImages(await api.generateItemImage(item.id)));
    } catch (err) {
      const msg = err.message || "";
      if (msg.includes("Wirtschaftsraum") || msg.includes("us-west1") || msg.includes("regulatorischen")) {
        throw new Error("Die Inszenierung ist in der EU von Google gesperrt. Das Backend müsste in einer US-Region laufen.");
      }
      throw err;
    }
  }, "Studiofoto konnte nicht erstellt werden.");
  const removeAiImage = () => run(setAiBusy, async () => onUpdated?.(freshImages(await api.deleteAiImage(item.id))), "Studiofoto konnte nicht entfernt werden.");
  const reanalyze = () => run(setReanalyzeBusy, async () => onUpdated?.(freshImages(await api.reanalyzeItem(item.id, true))), "Neue Analyse fehlgeschlagen.");

  function addImages(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    run(setAddBusy, async () => {
      const images = await Promise.all(files.map(async (f) => ({ image_base64: await fileToBase64(f), image_mime: f.type || "image/jpeg" })));
      onUpdated?.(freshImages(await api.addItemImages(item.id, images)));
    }, "Fotos konnten nicht hinzugefügt werden.");
  }

  const getRecommendation = () => run(setLoading, async () => {
    setResult(null);
    setTryonImage(null);
    setResult(await api.recommend({ item_id: item.id, occasion, note }));
  }, "Empfehlung fehlgeschlagen.");

  const showTryon = () => result && run(setTryonBusy, async () => {
    const res = await api.outfitTryon(result.pieces.map((p) => p.item_id), occasion);
    setTryonImage({ base64: res.image_base64, mime: res.image_mime });
  }, "Anprobe fehlgeschlagen.");

  async function remove() {
    if (!(await confirmDialog({ title: `„${item.name || item.category}“ löschen?`, text: "Das Teil und seine Fotos verschwinden aus deiner Garderobe.", confirmLabel: "Löschen" }))) return;
    try {
      await api.deleteItem(item.id);
      onDeleted(item.id);
    } catch (err) {
      setError(err.message || "Löschen fehlgeschlagen.");
    }
  }

  function handleClose() {
    setOccasion(""); setNote(""); setResult(null); setError(""); setTryonImage(null);
    setEditing(false); setEditData(null); setMenuOpen(false);
    onClose();
  }
  // Zurück und Escape: erst die Bearbeitung beenden, dann die Seite schließen
  const layerRef = useLayer(open, editing ? cancelEdit : handleClose);

  const working = aiBusy ? (item?.has_ai_image ? "Das Studiofoto wird neu erstellt …" : "Das Studiofoto wird erstellt …")
    : reanalyzeBusy ? "Vesti liest die Fotos neu aus und aktualisiert alle Angaben …"
    : addBusy ? "Fotos werden hinzugefügt …" : "";

  const details = item?.details || {};
  const tagRows = item ? [
    ["Material", item.material],
    ["Farbe", item.color],
    ["Muster", item.pattern],
    ["Stil", capitalize(item.style)],
    ["Anlass", item.occasion],
    ["Saison", capitalize(item.season)],
    ...Object.entries(details)
      .filter(([k, v]) => v && typeof v !== "object")
      .map(([k, v]) => [detailLabel(k), String(v)]),
    ...Object.entries(details.material_details || {}).filter(([, v]) => v).map(([k, v]) => [MATERIAL_LABELS[k] || detailLabel(k), v]),
  ].filter(([, v]) => v) : [];

  const menu = item ? [
    { label: "Bearbeiten", Icon: Pencil, onClick: startEdit },
    { label: "Fotos hinzufügen", Icon: ImagePlus, onClick: () => fileRef.current?.click() },
    { label: "Neu analysieren", Icon: RefreshCw, onClick: reanalyze },
    { label: item.has_ai_image ? "Studiofoto neu erstellen" : "Studiofoto erstellen", Icon: Sparkles, onClick: generateAiImage },
    item.has_ai_image && { label: "Studiofoto entfernen", Icon: ImageOff, onClick: removeAiImage },
    { label: "Teil löschen", Icon: Trash2, onClick: remove, danger: true },
  ] : [];

  return (
    <AnimatePresence>
      {open && item && (
        <motion.div
          ref={layerRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={item.name || item.category}
          className="fixed inset-0 z-50 flex flex-col bg-paper outline-none"
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 40 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* Kopfleiste */}
          <div className="relative z-10 flex-shrink-0 bg-paper/90 backdrop-blur-md" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
            <div className="mx-auto flex max-w-lg items-center gap-2 px-4 py-2">
              <button onClick={editing ? cancelEdit : handleClose} aria-label={editing ? "Bearbeiten abbrechen" : "Zurück"} className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
                <ArrowLeft size={20} />
              </button>
              <p className="min-w-0 flex-1 truncate text-center font-display text-[19px] font-semibold text-ink-900">
                {editing ? "Bearbeiten" : ""}
              </p>
              {!editing && (
                <>
                  <motion.button
                    whileTap={{ scale: 0.85 }}
                    onClick={toggleFav}
                    disabled={favBusy}
                    aria-pressed={Boolean(item.favorite)}
                    aria-label={item.favorite ? "Aus den Lieblingsstücken nehmen" : "Zu den Lieblingsstücken"}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen"
                  >
                    <motion.span key={String(Boolean(item.favorite))} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}>
                      <Heart size={20} className={item.favorite ? "fill-ink-900" : ""} />
                    </motion.span>
                  </motion.button>
                  <button onClick={() => setMenuOpen((v) => !v)} aria-label="Weitere Aktionen" aria-expanded={menuOpen} className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
                    <MoreHorizontal size={20} />
                  </button>
                </>
              )}
            </div>
            {/* Eine Aktion läuft: feiner Strich und ein Satz, was gerade passiert */}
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

          {/* Außerhalb der Kopfleiste: deren Weichzeichner würde die Klickfläche sonst auf ihre Höhe begrenzen. */}
          <Menu open={menuOpen} onClose={() => setMenuOpen(false)} entries={menu} />
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={addImages} />

          <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto max-w-lg px-5 pb-10 pt-2">
              {error && <p className="mb-4 rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}

              {/* ── Bearbeiten ── */}
              {editing && editData && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-9">
                  <div className="flex items-end gap-4">
                    <div className={`h-20 w-20 flex-shrink-0 overflow-hidden rounded-2xl ${item.has_ai_image ? "" : "bg-[#efede8]"}`}>
                      <img src={item.has_ai_image ? item.ai_thumbnail_url || item.ai_image_url : item.thumbnail_url || item.image_url} alt="" className="h-full w-full object-contain" />
                    </div>
                    <label className="block min-w-0 flex-1">
                      <span className="label-caps block text-muted">Name</span>
                      <input
                        value={editData.name}
                        onChange={(e) => setEditData((d) => ({ ...d, name: e.target.value }))}
                        className="mt-1 w-full border-b border-ink-900/25 bg-transparent py-1.5 font-display text-[26px] font-semibold leading-tight text-ink-900 outline-none transition focus:border-ink-900"
                      />
                    </label>
                  </div>

                  <EditSection title="Einordnung">
                    <GroupedSelectField label="Kategorie" value={editData.category} onChange={(v) => setEditData((d) => ({ ...d, category: v }))} groups={meta.category_groups} />
                    <BrandField value={editData.brand} onChange={(v) => setEditData((d) => ({ ...d, brand: v }))} mine={brands.mine} suggestions={brands.suggestions} />
                  </EditSection>

                  <EditSection title="Aussehen">
                    <TextField label="Farbe" value={editData.color} onChange={(v) => setEditData((d) => ({ ...d, color: v }))} />
                    <TextField label="Muster" value={editData.pattern} onChange={(v) => setEditData((d) => ({ ...d, pattern: v }))} />
                    <div className="col-span-2">
                      <SelectField label="Material" value={editData.material} onChange={(v) => setEditData((d) => ({ ...d, material: v }))} options={meta.materials} />
                    </div>
                  </EditSection>

                  <EditSection title="Tragen">
                    <SelectField label="Stil" value={editData.style} onChange={(v) => setEditData((d) => ({ ...d, style: v }))} options={meta.styles} />
                    <SelectField label="Anlass" value={editData.occasion} onChange={(v) => setEditData((d) => ({ ...d, occasion: v }))} options={meta.occasions} />
                    <div className="col-span-2">
                      <SelectField label="Jahreszeit" value={editData.season} onChange={(v) => setEditData((d) => ({ ...d, season: v }))} options={meta.seasons} />
                    </div>
                  </EditSection>

                  <TextField label="Beschreibung" multiline value={editData.description} onChange={(v) => setEditData((d) => ({ ...d, description: v }))} />

                  {/* Speichern bleibt unten in Reichweite */}
                  <div className="sticky bottom-0 -mx-5 bg-gradient-to-t from-paper via-paper to-paper/0 px-5 pb-4 pt-6">
                    <div className="flex items-center gap-2">
                      <button onClick={cancelEdit} className="h-12 rounded-full px-5 text-[15px] font-medium text-ink-700 hover:bg-linen">Abbrechen</button>
                      <button onClick={saveEdit} disabled={saveBusy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper disabled:opacity-60">
                        {saveBusy ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />} Speichern
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* ── Produktseite ── */}
              {!editing && (
                <motion.div key={item.id} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }} className="space-y-8">
                  <motion.div variants={fadeUp}><Gallery item={item} /></motion.div>

                  <motion.header variants={fadeUp}>
                    {item.brand && <p className="label-caps text-muted">{item.brand}</p>}
                    <h1 className="mt-1.5 font-display text-[34px] font-semibold leading-[1.05] text-ink-900">{item.name || item.category}</h1>
                    <p className="mt-2 text-[14px] text-muted">{[item.category, item.color].filter(Boolean).join(" · ")}</p>
                    {item.description && <p className="mt-4 font-display text-[19px] italic leading-snug text-ink-700">{item.description}</p>}
                  </motion.header>

                  <motion.div variants={fadeUp}>
                    <HangTag rows={tagRows} quantity={item.quantity || 1} onQuantity={changeQty} qtyBusy={qtyBusy} />
                  </motion.div>

                  <motion.div variants={fadeUp}><CareLabel care={details.care_instructions} /></motion.div>

                  {/* ── Kombinieren ── */}
                  <motion.section variants={fadeUp} className="border-t border-hairline pt-7">
                    <h2 className="font-display text-[28px] font-semibold leading-tight text-ink-900">Womit kombinieren?</h2>
                    {!result && (
                      <div className="mt-4 space-y-4">
                        <p className="text-[14px] leading-relaxed text-muted">Dein Stylist stellt ein Outfit um dieses Teil zusammen, nur aus deiner Garderobe.</p>
                        <Picker label="Anlass" value={occasion} onChange={setOccasion} options={meta.occasions} placeholder="Egal" emptyLabel="Egal" />
                        <label className="block">
                          <span className="label-caps text-muted">Wunsch</span>
                          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. wird abends kühl, eher dezent" className="mt-1 w-full border-b border-ink-900/30 bg-transparent py-2 text-[16px] text-ink-900 placeholder:text-muted/60 outline-none focus:border-ink-900" />
                        </label>
                        <button onClick={getRecommendation} disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper disabled:opacity-60">
                          {loading ? <><Loader2 size={17} className="animate-spin" /> Dein Stylist stellt zusammen …</> : <><Shirt size={17} /> Outfit vorschlagen</>}
                        </button>
                      </div>
                    )}

                    {result && (
                      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-4 space-y-5">
                        {(() => {
                          const s = SUITABILITY[result.suitability] || SUITABILITY.geht;
                          return (
                            <p className={`text-[14.5px] ${s.tone}`}>
                              <span className="font-semibold">{s.text}.</span> {result.suitability_reason}
                            </p>
                          );
                        })()}
                        <div className="grid grid-cols-3 gap-3">
                          {result.pieces.map((p) => (
                            <div key={p.item_id}>
                              <div className={`aspect-square overflow-hidden rounded-2xl ${useAiImages && p.has_ai_image ? "" : "bg-[#efede8]"}`}>
                                <img src={useAiImages && p.has_ai_image ? p.ai_thumbnail_url || p.ai_image_url : p.thumbnail_url || p.image_url} alt={p.name} className="h-full w-full object-contain" />
                              </div>
                              <p className="mt-1.5 line-clamp-2 font-display text-[15px] font-semibold leading-tight text-ink-900">{p.name}</p>
                            </div>
                          ))}
                        </div>
                        <p className="text-[15px] leading-relaxed text-ink-800">{result.explanation}</p>

                        <PinnedPhoto
                          src={tryonImage ? `data:${tryonImage.mime};base64,${tryonImage.base64}` : null}
                          loading={tryonBusy}
                          caption={item.name ? `Dein Look mit ${item.name}` : "Dein Look"}
                        />
                        <div className="flex gap-2">
                          <button onClick={showTryon} disabled={tryonBusy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-ink-900 text-[14px] font-medium text-ink-900 disabled:opacity-60">
                            {tryonBusy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}{tryonImage ? "Neue Anprobe" : "Anprobe zeigen"}
                          </button>
                          <button onClick={() => { setResult(null); setTryonImage(null); }} className="h-12 rounded-full px-5 text-[14px] font-medium text-ink-700 hover:bg-linen">
                            Neuer Vorschlag
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </motion.section>
                </motion.div>
              )}
              <div style={{ height: "env(safe-area-inset-bottom)" }} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
