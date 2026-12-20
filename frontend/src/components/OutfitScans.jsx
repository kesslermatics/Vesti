import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Bookmark, Check, Clapperboard, Loader2, Search, Trash2, Upload, X } from "lucide-react";
import { api } from "../api";
import { useLayer } from "./layers";
import { confirmDialog } from "./ConfirmDialog";
import { imageBox, pickThumb } from "./boutique/GarmentCard";

// Outfits aus Videos und Bildern: eine Bildschirmaufnahme eines Reels oder Screenshots/Fotos
// hochladen (Bilder überspringen das Schneiden), Vesti zerlegt sie in Outfits
// und jedes Outfit in seine Teile. Pro Outfit links das Standbild, rechts die Teile; jedes Teil
// kommt mit einem Tipp auf die Merkliste (mit seinen Angaben und dem Ausschnitt als Bild).

const POLL_MS = 2500;
const STEPS = [
  { id: "upload", label: "Video hochgeladen" },
  { id: "reading", label: "Schnitte finden" },
  { id: "analyzing", label: "Outfits und Teile erkennen" },
  { id: "done", label: "Fertig" },
];

const formatTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const formatCents = (usd) => `${(usd * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} Cent`;
const processing = (scan) => scan.status === "reading" || scan.status === "analyzing";
const fromImages = (scan) => scan?.stats?.source === "images";
const MAX_IMAGES = 30;

// ── Passt zu etwas, das ich schon habe? Gleiche Kategorie und verwandte Farbe ──

const COLOR_PREFIX = /^(dunkel|hell|tief|zart|pastell|mittel|creme|off)[-\s]?/;
function colorWords(color) {
  return String(color || "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .split(/[^a-zäöü]+/)
    .filter(Boolean)
    .map((w) => w.replace(COLOR_PREFIX, "") || w);
}
function sameColor(a, b) {
  const wa = colorWords(a);
  const wb = colorWords(b);
  return wa.some((w) => wb.includes(w));
}

function useOwnedLookup({ items, accessories }) {
  return useMemo(() => (piece) => {
    if (piece.kind === "clothing") {
      const match = items.find((i) => i.category === piece.category && sameColor(i.color, piece.color));
      return match ? { kind: "item", entry: match } : null;
    }
    if (piece.kind === "accessory") {
      const match = accessories.find((a) => a.type === piece.category && (!piece.color || !a.color || sameColor(a.color, piece.color)));
      return match ? { kind: "accessory", entry: match } : null;
    }
    return null;
  }, [items, accessories]);
}

// ══════════════════════════════════════════════════════════════
//  Ein Video im Detail
// ══════════════════════════════════════════════════════════════

function Pipeline({ scan }) {
  const active = scan.status === "reading" ? 1 : scan.status === "analyzing" ? 2 : 3;
  const steps = fromImages(scan)
    ? [{ id: "upload", label: "Bilder hochgeladen" }, { id: "reading", label: "Bilder vorbereiten" }, ...STEPS.slice(2)]
    : STEPS;
  return (
    <ol className="space-y-4">
      {steps.map((step, i) => {
        const done = i < active;
        const current = i === active;
        return (
          <li key={step.id} className="flex items-start gap-3">
            <span className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border ${done ? "border-ink-900 bg-ink-900 text-paper" : current ? "border-ink-900 text-ink-900" : "border-hairline text-muted"}`}>
              {done ? <Check size={13} /> : current ? <Loader2 size={13} className="animate-spin" /> : <span className="text-[11px]">{i + 1}</span>}
            </span>
            <div>
              <p className={`text-[15px] ${current ? "font-medium text-ink-900" : done ? "text-ink-800" : "text-muted"}`}>{step.label}</p>
              {current && scan.progress && <p className="mt-0.5 text-[13px] text-muted">{scan.progress} …</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function PieceRow({ piece, added, saving, onAdd, owned, useAiImages, onOpen }) {
  const sub = [piece.color, piece.material].filter(Boolean).join(" · ");
  return (
    <li className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-start gap-x-2.5 py-3">
      <span className="h-11 w-11 overflow-hidden rounded-[10px] bg-[#efede8]">
        {piece.image_url && <img src={piece.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
      </span>
      <div className="min-w-0">
        <p className="label-caps truncate text-[10px] text-muted">{piece.slot}{piece.brand ? ` · ${piece.brand}` : ""}</p>
        <p className="mt-0.5 text-[14px] font-medium leading-snug text-ink-900">{piece.name}</p>
        {sub && <p className="mt-0.5 text-[12px] leading-snug text-muted">{sub}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <a href={piece.search_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[12px] font-medium text-ink-800 underline decoration-hairline underline-offset-4">
            <Search size={12} /> Suchen
          </a>
          {owned && (
            <button onClick={() => onOpen?.(owned.kind, owned.entry)} className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-linen py-0.5 pl-0.5 pr-2 text-left">
              <span className={`h-5 w-5 flex-shrink-0 overflow-hidden rounded-full ${imageBox(pickThumb(owned.entry, useAiImages))}`}>
                <img src={pickThumb(owned.entry, useAiImages)} alt="" className="h-full w-full object-contain" />
              </span>
              <span className="truncate text-[11.5px] text-ink-800">Hast du ähnlich</span>
            </button>
          )}
        </div>
      </div>
      <button
        onClick={onAdd}
        disabled={added || saving}
        aria-label={added ? "Liegt auf der Merkliste" : `${piece.name} auf die Merkliste`}
        className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${added ? "bg-ink-900 text-paper" : "border border-ink-900/20 text-ink-900 hover:bg-linen"}`}
      >
        {saving ? <Loader2 size={16} className="animate-spin" /> : added ? <Check size={16} /> : <Bookmark size={16} />}
      </button>
    </li>
  );
}

function ScanView({ scan, open, onClose, onChange, onDelete, sp, owned, useAiImages, onOpen }) {
  const layerRef = useLayer(open, onClose);
  const [saving, setSaving] = useState(null); // "o-p"
  const [error, setError] = useState("");
  const savedIds = useMemo(() => new Set(sp.saved.map((p) => p.id)), [sp.saved]);
  const isSaved = (p) => Boolean(p.saved_id && savedIds.has(p.saved_id));

  async function add(oi, pi) {
    setSaving(`${oi}-${pi}`);
    setError("");
    try {
      onChange(await sp.save(scan.id, oi, pi));
    } catch (err) {
      setError(err.message || "Das hat gerade nicht geklappt.");
    } finally {
      setSaving(null);
    }
  }

  async function addAll(oi) {
    const outfit = scan.outfits[oi];
    for (let pi = 0; pi < outfit.pieces.length; pi += 1) {
      const p = outfit.pieces[pi];
      if (!isSaved(p)) await add(oi, pi); // eslint-disable-line no-await-in-loop
    }
  }

  const stats = scan?.stats || {};
  return (
    <AnimatePresence>
      {open && scan && (
        <motion.div
          ref={layerRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={scan.title}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-paper outline-none"
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 28 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="sticky top-0 z-10 border-b border-hairline bg-paper/90 backdrop-blur-md" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
            <div className="mx-auto flex max-w-3xl items-center gap-2 px-5 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="label-caps text-muted">{fromImages(scan) ? "Outfits aus Bildern" : "Outfits aus einem Video"}</p>
                <h2 className="truncate font-display text-[22px] font-semibold leading-tight text-ink-900">{scan.title}</h2>
              </div>
              {!processing(scan) && (
                <button onClick={onDelete} aria-label="Video löschen" className="flex h-11 w-11 items-center justify-center rounded-full text-ink-700 hover:bg-linen">
                  <Trash2 size={18} />
                </button>
              )}
              <button onClick={onClose} aria-label="Schließen" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="mx-auto max-w-3xl px-5 pb-12 pt-6" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 3rem)" }}>
            {processing(scan) && (
              <div className="space-y-6">
                <p className="font-display text-[19px] italic leading-snug text-ink-700">
                  {fromImages(scan)
                    ? "Vesti sieht sich jedes Bild an und zerlegt jedes Outfit in seine Teile. Das dauert meist unter einer Minute; du kannst das Fenster schließen."
                    : "Vesti zerlegt das Video in Einstellungen und sieht sich jedes Outfit an. Das dauert meist unter einer Minute; du kannst das Fenster schließen."}
                </p>
                <Pipeline scan={scan} />
              </div>
            )}

            {scan.status === "error" && (
              <div className="flex gap-3 rounded-2xl bg-clay-500/10 px-4 py-4 text-clay-600">
                <AlertCircle size={18} className="mt-0.5 flex-shrink-0" />
                <p className="text-[14px]">{scan.error || "Das Auslesen hat nicht geklappt."}</p>
              </div>
            )}

            {scan.status === "done" && (
              <>
                <p className="text-[13px] text-muted">
                  {scan.outfit_count} Outfits · {scan.piece_count} Teile ·{" "}
                  {fromImages(scan) ? (stats.images === 1 ? "aus 1 Bild" : `aus ${stats.images} Bildern`) : `aus ${stats.seconds ?? "?"} s Video`}
                  {scan.cost ? ` · ${formatCents(scan.cost)}` : ""}
                </p>
                {error && <p className="mt-3 rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">{error}</p>}
                {scan.outfit_count === 0 && (
                  <p className="mt-6 font-display text-[18px] italic text-ink-700">Hier hat Vesti keine Outfits erkannt.</p>
                )}
                <ol className="mt-4 divide-y divide-hairline">
                  {(scan.outfits || []).map((outfit, oi) => {
                    const allAdded = outfit.pieces.every(isSaved);
                    return (
                      <motion.li
                        key={oi}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(oi, 6) * 0.05, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                        className="grid grid-cols-[minmax(0,30%)_minmax(0,1fr)] gap-3.5 py-6 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-6"
                      >
                        <div className="sticky top-24 self-start">
                          <div className="relative overflow-hidden rounded-[18px] bg-[#efede8]">
                            <img src={outfit.image_url} alt={outfit.title} loading="lazy" className="aspect-[9/16] w-full object-cover" />
                            <span className="absolute left-2 top-2 rounded-full bg-paper/90 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink-900">
                              {String(oi + 1).padStart(2, "0")}
                            </span>
                          </div>
                          {outfit.times?.length > 0 && (
                            <p className="mt-1.5 text-[11.5px] tabular-nums text-muted">bei {outfit.times.slice(0, 3).map(formatTime).join(", ")}</p>
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-[19px] font-semibold leading-tight text-ink-900 sm:text-[22px]">{outfit.title}</h3>
                          {(outfit.style || outfit.season) && (
                            <p className="label-caps mt-1 text-muted">{[outfit.style, outfit.season].filter(Boolean).join(" · ")}</p>
                          )}
                          <ul className="mt-2 divide-y divide-hairline">
                            {outfit.pieces.map((piece, pi) => (
                              <PieceRow
                                key={pi}
                                piece={piece}
                                added={isSaved(piece)}
                                saving={saving === `${oi}-${pi}`}
                                onAdd={() => add(oi, pi)}
                                owned={owned(piece)}
                                useAiImages={useAiImages}
                                onOpen={onOpen}
                              />
                            ))}
                          </ul>
                          {!allAdded && outfit.pieces.length > 1 && (
                            <button onClick={() => addAll(oi)} disabled={saving !== null} className="hit mt-2 text-[13px] font-medium text-ink-900 underline decoration-hairline underline-offset-4 disabled:text-muted">
                              Ganzes Outfit merken
                            </button>
                          )}
                        </div>
                      </motion.li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ══════════════════════════════════════════════════════════════
//  Bereich im Shopping-Tab
// ══════════════════════════════════════════════════════════════

export default function OutfitScans({ sp, items = [], accessories = [], useAiImages, onOpen }) {
  const [scans, setScans] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [lastOpen, setLastOpen] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef(null);
  const owned = useOwnedLookup({ items, accessories });

  useEffect(() => {
    api.listScans().then(setScans).catch(() => {});
  }, []);

  const replace = (scan) => setScans((list) => list.map((s) => (s.id === scan.id ? { ...s, ...scan } : s)));

  // Laufende Videos abfragen, bis sie fertig sind
  const runningIds = scans.filter(processing).map((s) => s.id).join(",");
  useEffect(() => {
    if (!runningIds) return undefined;
    const timer = setInterval(() => {
      runningIds.split(",").forEach((id) => api.getScan(id).then(replace).catch(() => {}));
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [runningIds]);

  // Geöffnetes Video vollständig laden (die Liste enthält nur die Übersicht)
  const selected = scans.find((s) => s.id === openId) || null;
  useEffect(() => {
    if (openId && selected && !selected.outfits && !processing(selected)) api.getScan(openId).then(replace).catch(() => {});
  }, [openId, selected?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (selected) setLastOpen(selected);
  }, [selected]);

  async function upload(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const videos = files.filter((f) => f.type.startsWith("video/"));
    const images = files.filter((f) => !f.type.startsWith("video/"));
    if (videos.length > 1 || (videos.length && images.length)) {
      setError("Lade ein Video allein hoch, oder nur Bilder.");
      return;
    }
    if (images.length > MAX_IMAGES) {
      setError(`Höchstens ${MAX_IMAGES} Bilder auf einmal.`);
      return;
    }
    setError("");
    setUploading(true);
    try {
      const scan = await api.uploadScan(videos.length ? videos : images);
      setScans((list) => [scan, ...list]);
      setOpenId(scan.id);
    } catch (err) {
      setError(err.message || "Das Hochladen hat nicht geklappt.");
    } finally {
      setUploading(false);
    }
  }

  async function remove(scan) {
    if (!(await confirmDialog({ title: `„${scan.title}“ löschen?`, text: "Gemerkte Teile bleiben auf der Merkliste.", confirmLabel: "Löschen" }))) return;
    try {
      await api.deleteScan(scan.id);
      setOpenId(null);
      setScans((list) => list.filter((s) => s.id !== scan.id));
    } catch (err) {
      setError(err.message || "Löschen hat nicht geklappt.");
    }
  }

  return (
    <section>
      <header className="mb-4">
        <p className="label-caps text-muted">Outfits aus Videos und Bildern</p>
        <h2 className="mt-1 font-display text-[28px] font-semibold leading-none text-ink-900">Inspiration auslesen</h2>
      </header>
      <p className="text-[14.5px] leading-relaxed text-ink-800">
        Lade ein Video hoch (etwa ein Reel als Bildschirmaufnahme) oder Bilder wie Screenshots und Fotos. Vesti zerlegt sie in ihre Outfits und jedes Outfit in seine Teile; was dir gefällt, legst du mit einem Tipp auf die Merkliste.
      </p>

      <button
        onClick={() => fileRef.current?.click()}
        disabled={uploading}
        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full border border-ink-900 text-[14px] font-medium text-ink-900 disabled:opacity-60"
      >
        {uploading ? <><Loader2 size={16} className="animate-spin" /> Lädt hoch …</> : <><Upload size={16} /> Video oder Bilder hochladen</>}
      </button>
      <input ref={fileRef} type="file" accept="video/*,image/*" multiple className="hidden" onChange={upload} />
      {error && <p className="mt-3 rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">{error}</p>}

      {scans.length > 0 && (
        <div className="rail -mx-5 mt-5 flex gap-3 overflow-x-auto px-5 pb-1">
          {scans.map((scan) => (
            <button key={scan.id} onClick={() => setOpenId(scan.id)} className="w-[112px] flex-shrink-0 text-left">
              <span className="relative flex aspect-[9/16] items-center justify-center overflow-hidden rounded-[16px] bg-[#efede8]">
                {scan.cover_url ? (
                  <img src={scan.cover_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : processing(scan) ? (
                  <Loader2 size={18} className="animate-spin text-ink-700/60" />
                ) : scan.status === "error" ? (
                  <AlertCircle size={18} className="text-clay-600" />
                ) : (
                  <Clapperboard size={18} className="text-ink-700/40" />
                )}
              </span>
              <span className="mt-1.5 block truncate text-[13px] font-medium text-ink-900">{scan.title}</span>
              <span className="block truncate text-[11.5px] text-muted">
                {processing(scan) ? "wird gelesen …" : scan.status === "error" ? "fehlgeschlagen" : scan.outfit_count === 1 ? "1 Outfit" : `${scan.outfit_count} Outfits`}
              </span>
            </button>
          ))}
        </div>
      )}

      <ScanView
        scan={selected || lastOpen}
        open={!!selected}
        onClose={() => setOpenId(null)}
        onChange={replace}
        onDelete={() => selected && remove(selected)}
        sp={sp}
        owned={owned}
        useAiImages={useAiImages}
        onOpen={onOpen}
      />
    </section>
  );
}
