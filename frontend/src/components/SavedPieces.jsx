import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Search, X } from "lucide-react";
import { api } from "../api";

// Merkliste: Teile, die in einem Video-Outfit gefallen haben. Noch kein Kaufwunsch, sondern eine
// Erinnerung, so etwas zu suchen. Ist ein passendes Stück gefunden und auf der Wunschliste, wird
// das gemerkte Teil entfernt.

/** Daten und Aktionen der Merkliste; liegt im Shopping-Tab, damit die Video-Ansicht hineinlegen kann. */
export function useSavedPieces() {
  const [saved, setSaved] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.listSaved().then(setSaved).catch(() => {}).finally(() => setLoaded(true));
  }, []);

  /** Ein Teil aus einem Video merken. Gibt den aktualisierten Scan zurück (für den Haken). */
  async function save(scanId, outfitIdx, pieceIdx) {
    const res = await api.savePiece(scanId, outfitIdx, pieceIdx);
    setSaved((list) => [res.saved, ...list.filter((s) => s.id !== res.saved.id)]);
    return res.scan;
  }

  async function remove(id) {
    await api.deleteSaved(id);
    setSaved((list) => list.filter((s) => s.id !== id));
  }

  return { saved, loaded, save, remove };
}

function SavedRow({ piece, onRemove }) {
  const [busy, setBusy] = useState(false);
  const sub = [piece.color, piece.material, piece.fit].filter(Boolean).join(" · ");
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-start gap-x-3 overflow-hidden py-3"
    >
      <span className="h-16 w-16 overflow-hidden rounded-[12px] bg-[#efede8]">
        {piece.image_url && <img src={piece.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
      </span>
      <div className="min-w-0">
        <p className="label-caps truncate text-[10px] text-muted">{[piece.category || piece.slot, piece.brand].filter(Boolean).join(" · ")}</p>
        <p className="mt-0.5 text-[14.5px] font-medium leading-snug text-ink-900">{piece.name}</p>
        {sub && <p className="mt-0.5 text-[12px] leading-snug text-muted">{sub}</p>}
        {piece.outfit && <p className="mt-0.5 truncate text-[11.5px] italic text-muted">aus „{piece.outfit}“</p>}
        <a href={piece.search_url} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-ink-800 underline decoration-hairline underline-offset-4">
          <Search size={12} /> Im Netz suchen
        </a>
      </div>
      <button
        onClick={async () => {
          setBusy(true);
          try {
            await onRemove(piece.id);
          } catch {
            setBusy(false);
          }
        }}
        disabled={busy}
        aria-label={`${piece.name} von der Merkliste nehmen`}
        className="flex h-10 w-10 items-center justify-center rounded-full text-ink-700 hover:bg-linen"
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <X size={17} />}
      </button>
    </motion.li>
  );
}

/** Die Merkliste unter der Wunschliste, im selben Bereich (Kleidung, Uhren …) wie die Wunschliste. */
export default function SavedPieces({ sp, kind, kindLabel }) {
  const shown = sp.saved.filter((p) => p.kind === kind);
  const elsewhere = sp.saved.length - shown.length;
  if (!sp.loaded || sp.saved.length === 0) return null;

  return (
    <section className="mt-10">
      <div className="flex items-baseline justify-between gap-3 border-b border-hairline pb-2">
        <h3 className="font-display text-[22px] font-semibold text-ink-900">
          Merkliste{shown.length > 0 && <span className="ml-1.5 align-top text-[11px] font-medium tabular-nums text-muted">{shown.length}</span>}
        </h3>
        {elsewhere > 0 && <span className="text-[12px] text-muted">{elsewhere} in anderen Bereichen</span>}
      </div>
      <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
        Teile aus deinen Videos und Bildern. Findest du ein passendes Stück, setz es oben auf die Wunschliste und nimm es hier heraus.
      </p>
      {shown.length > 0 ? (
        <ul className="mt-1 divide-y divide-hairline">
          <AnimatePresence initial={false}>
            {shown.map((piece) => <SavedRow key={piece.id} piece={piece} onRemove={sp.remove} />)}
          </AnimatePresence>
        </ul>
      ) : (
        <p className="mt-3 font-display text-[16px] italic text-ink-700/70">Bei {kindLabel} hast du dir noch nichts gemerkt.</p>
      )}
    </section>
  );
}
