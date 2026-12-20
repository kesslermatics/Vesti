/**
 * SavedOutfits – das Lookbook: alle gespeicherten Outfits als Flat-Lay, filterbar nach Anlass.
 * Antippen öffnet den Baukasten zum Bearbeiten (dort lässt sich ein Look auch löschen).
 */

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { api } from "../api";
import OutfitBuilder from "./OutfitBuilder";
import FlatLay, { layerSort } from "./boutique/FlatLay";
import { imageBox, pickThumb } from "./boutique/GarmentCard";
import ScoreRing from "./boutique/ScoreRing";

/** Neu gespeicherte Looks aus dem Baukasten der Sammlung (Export vom Stylisten) landen per Event hier. */
export const OUTFIT_SAVED_EVENT = "vesti-outfit-saved";

const cap = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

function LookCard({ outfit, meta, useAiImages, onOpen, index }) {
  const pieces = layerSort(outfit.items || [], meta?.category_groups);
  const extras = [outfit.watch, outfit.fragrance, outfit.accessory].filter(Boolean);
  const labelLine = [outfit.occasion, cap(outfit.season), cap(outfit.weather)].filter(Boolean).join(" · ");
  const score = outfit.ai_rating?.score;

  return (
    <motion.button
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ delay: Math.min(index, 6) * 0.05, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      whileTap={{ scale: 0.985 }}
      onClick={() => onOpen(outfit)}
      className="group block w-full text-left"
    >
      <div className="relative">
        <FlatLay
          pieces={pieces}
          useAiImages={useAiImages}
          empty={<div className="flex aspect-[4/3] items-center justify-center rounded-[24px] bg-[#e9e6df] text-[14px] text-muted">Keine Teile mehr vorhanden</div>}
        />
        {/* Die gespeicherte Anprobe klebt als kleines Polaroid am Flat-Lay */}
        {outfit.has_tryon && outfit.tryon_url && (
          <span className="absolute -bottom-3 -right-1 w-[30%] max-w-[120px] rotate-[4deg] bg-white p-1.5 pb-4 shadow-[0_12px_26px_-12px_rgba(28,25,22,0.55)]">
            <span aria-hidden="true" className="absolute -top-2 left-1/2 h-4 w-12 -translate-x-1/2 -rotate-3 bg-[#e8dcc6]/85" />
            <img src={outfit.tryon_url} alt="Anprobe" width={900} height={1600} loading="lazy" className="block h-auto w-full" />
          </span>
        )}
      </div>
      <div className="mt-3.5 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {labelLine && <p className="label-caps text-muted">{labelLine}</p>}
          <h3 className="mt-1 font-display text-[26px] font-semibold leading-[1.1] text-ink-900">{outfit.title || "Look"}</h3>
        </div>
        {score != null && <ScoreRing score={score} />}
      </div>
      {outfit.description && <p className="mt-2 line-clamp-2 font-display text-[17px] italic leading-snug text-ink-700">{outfit.description}</p>}
      {extras.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted">
          {extras.map((extra) => (
            <span key={`${extra.id}-${extra.name}`} className="inline-flex items-center gap-1.5">
              <img src={pickThumb(extra, useAiImages)} alt="" className={`h-6 w-6 rounded-full object-contain ${imageBox(pickThumb(extra, useAiImages))}`} />
              {[extra.brand, extra.name].filter(Boolean).join(" ").replace(/^(.+) \1/, "$1") || extra.type}
            </span>
          ))}
        </p>
      )}
    </motion.button>
  );
}

export default function SavedOutfits({ items, watches, fragrances, accessories, meta, useAiImages }) {
  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editPrefill, setEditPrefill] = useState(null);

  useEffect(() => {
    api.listSavedOutfits()
      .then(setOutfits)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  function upsert(outfit) {
    setOutfits((prev) => (prev.some((o) => o.id === outfit.id) ? prev.map((o) => (o.id === outfit.id ? outfit : o)) : [outfit, ...prev]));
  }

  // Looks, die über den "Outfit erstellen"-Knopf oder den Stylisten entstehen
  useEffect(() => {
    const onSaved = (event) => event.detail && upsert(event.detail);
    window.addEventListener(OUTFIT_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(OUTFIT_SAVED_EVENT, onSaved);
  }, []);

  function openEdit(outfit) {
    setEditPrefill({
      _editId: outfit.id,
      item_ids: (outfit.items || []).map((i) => i.id),
      watch_id: outfit.watch?.id || null,
      fragrance_id: outfit.fragrance?.id || null,
      accessory_id: outfit.accessory?.id || null,
      occasion: outfit.occasion,
      season: outfit.season,
      weather: outfit.weather,
      title: outfit.title,
      why: outfit.description,
      ai_rating: outfit.ai_rating,
      tryon_url: outfit.tryon_url,
    });
    setBuilderOpen(true);
  }

  const occasions = [...new Set(outfits.map((o) => o.occasion).filter(Boolean))];
  const shown = filter ? outfits.filter((o) => o.occasion === filter) : outfits;

  return (
    <>
      <div className="space-y-6">
        <header className="flex items-end justify-between gap-3">
          <h2 className="font-display text-[34px] font-semibold leading-none text-ink-900">
            Deine Looks
            {outfits.length > 0 && <span className="ml-2 align-top font-sans text-[12px] font-medium tabular-nums text-muted">{outfits.length}</span>}
          </h2>
        </header>

        {error && <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}

        {/* Filter nach Anlass: Text-Reiter wie bei den Abteilungen */}
        {occasions.length > 1 && (
          <div className="rail -mx-5 flex gap-5 overflow-x-auto border-b border-hairline px-5" role="tablist" aria-label="Anlass">
            {["", ...occasions].map((o) => {
              const active = filter === o;
              return (
                <button key={o || "alle"} role="tab" aria-selected={active} onClick={() => setFilter(o)} className="relative flex-shrink-0 pb-2.5">
                  <span className={`font-display text-[18px] font-semibold transition-colors ${active ? "text-ink-900" : "text-ink-700/40"}`}>{o || "Alle"}</span>
                  {active && <motion.span layoutId="look-filter" className="absolute inset-x-0 bottom-0 h-[1.5px] bg-ink-900" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                </button>
              );
            })}
          </div>
        )}

        {loading && (
          <div className="flex justify-center py-24">
            <motion.span className="block h-px w-16 bg-ink-900" animate={{ scaleX: [0, 1, 0] }} transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }} />
          </div>
        )}

        {!loading && outfits.length === 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="py-16 text-center">
            <Sparkles size={26} strokeWidth={1.3} className="mx-auto text-muted" />
            <h3 className="mt-4 font-display text-[26px] font-semibold text-ink-900">Noch keine Looks</h3>
            <p className="mx-auto mt-2 max-w-xs text-[14px] leading-relaxed text-muted">
              Stell deinen ersten Look zusammen oder lass dir vom Stylisten in der Sammlung fünf vorschlagen.
            </p>
          </motion.div>
        )}

        <div className="space-y-12">
          <AnimatePresence>
            {shown.map((outfit, index) => (
              <LookCard key={outfit.id} outfit={outfit} meta={meta} useAiImages={useAiImages} onOpen={openEdit} index={index} />
            ))}
          </AnimatePresence>
        </div>

        {/* Platz für den Knopf "Outfit erstellen" */}
        <div className="h-20" />
      </div>

      <OutfitBuilder
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        onSaved={upsert}
        onDeleted={(id) => setOutfits((prev) => prev.filter((o) => o.id !== id))}
        items={items}
        watches={watches}
        fragrances={fragrances}
        accessories={accessories}
        meta={meta}
        useAiImages={useAiImages}
        prefill={editPrefill}
      />
    </>
  );
}
