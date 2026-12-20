import { useMemo } from "react";
import { motion } from "framer-motion";
import { Check, Minus, Ruler } from "lucide-react";
import ScoreRing from "./ScoreRing";
import { imageBox, pickThumb } from "./GarmentCard";

// Die Prüfung „passt das Teil zu mir?“ als Anzeige: im Shopping-Feld und auf der Wunschliste gleich.

/**
 * Findet zu den Namen, die die KI nennt, die echten Teile aus der Sammlung – damit "Passt zu"
 * Bilder zeigt statt nur Text. Was sich nicht zuordnen lässt, bleibt als Text stehen.
 */
export function useCollectionLookup(collections) {
  return useMemo(() => {
    const all = [
      ...collections.items.map((e) => ({ kind: "item", entry: e })),
      ...collections.watches.map((e) => ({ kind: "watch", entry: e })),
      ...collections.accessories.map((e) => ({ kind: "accessory", entry: e })),
      ...collections.fragrances.map((e) => ({ kind: "fragrance", entry: e })),
    ].filter((x) => x.entry.name);
    const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
    return (name) => {
      const n = norm(name);
      if (!n) return null;
      return all.find((x) => norm(x.entry.name) === n)
        || all.find((x) => n.includes(norm(x.entry.name)) || norm(x.entry.name).includes(n))
        || null;
    };
  }, [collections]);
}

/** "Passt zu": die passenden eigenen Teile als kleine Bilder, antippbar. */
export function Matches({ names, lookup, useAiImages, onOpen, title = "Passt zu" }) {
  if (!names?.length) return null;
  const found = names.map((name) => ({ name, match: lookup(name) }));
  const pictured = found.filter((f) => f.match);
  const textOnly = found.filter((f) => !f.match).map((f) => f.name);
  return (
    <div>
      <p className="label-caps text-muted">{title}</p>
      {pictured.length > 0 && (
        <div className="rail -mx-5 mt-2 flex gap-2.5 overflow-x-auto px-5">
          {pictured.map(({ name, match }) => (
            <button key={name} onClick={() => onOpen?.(match.kind, match.entry)} className="w-[76px] flex-shrink-0 text-left">
              <span className={`block aspect-square overflow-hidden rounded-[14px] ${imageBox(pickThumb(match.entry, useAiImages))}`}>
                <img src={pickThumb(match.entry, useAiImages)} alt="" className="h-full w-full object-contain" loading="lazy" />
              </span>
              <span className="mt-1 line-clamp-2 break-words text-[11.5px] leading-tight text-ink-800">{match.entry.name}</span>
            </button>
          ))}
        </div>
      )}
      {textOnly.length > 0 && <p className="mt-1.5 text-[13.5px] text-ink-800">{textOnly.join(" · ")}</p>}
    </div>
  );
}

export function verdictTone(score) {
  if (score >= 70) return "Kauf es";
  if (score >= 40) return "Überleg es dir";
  return "Lass es liegen";
}

/** Das Urteil: dunkle Karte mit Ring, Tendenz und Begründung. */
export function FitVerdict({ result, image }) {
  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-[24px] bg-ink-900 p-6 text-paper">
      <div className="flex items-center gap-5">
        {image && <img src={image} alt="" className="h-20 w-20 flex-shrink-0 rounded-[14px] bg-paper object-contain" />}
        <span className="rounded-full bg-paper p-1.5"><ScoreRing score={result.score} size={64} /></span>
        <div className="min-w-0">
          <p className="label-caps text-paper/55">Passt zu dir</p>
          <p className="mt-0.5 font-display text-[26px] font-semibold leading-tight">{verdictTone(result.score)}</p>
        </div>
      </div>
      {result.verdict && <p className="mt-5 font-display text-[20px] leading-snug text-paper">{result.verdict}</p>}
      {result.explanation && <p className="mt-2 text-[14.5px] leading-relaxed text-paper/75">{result.explanation}</p>}
    </motion.section>
  );
}

/** Pro und Contra, Größe und die eigenen Teile, mit denen es zusammengeht. */
export function FitDetails({ result, lookup, useAiImages, onOpen }) {
  return (
    <>
      {(result.pros?.length > 0 || result.cons?.length > 0) && (
        <div className="grid gap-6 sm:grid-cols-2">
          {[
            ["Spricht dafür", result.pros, Check],
            ["Spricht dagegen", result.cons, Minus],
          ].map(([title, list, Icon]) => list?.length > 0 && (
            <div key={title}>
              <p className="label-caps mb-2 border-b border-hairline pb-2 text-ink-900">{title}</p>
              <ul className="space-y-2.5">
                {list.map((p) => (
                  <li key={p} className="flex gap-2.5 text-[14.5px] leading-relaxed text-ink-800">
                    <Icon size={15} className="mt-1 flex-shrink-0 text-muted" />{p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {result.size_advice && (
        <div className="flex gap-3 rounded-[18px] border border-hairline bg-[#fbfaf7] px-4 py-4">
          <Ruler size={18} strokeWidth={1.6} className="mt-0.5 flex-shrink-0 text-ink-700" />
          <div>
            <p className="label-caps text-muted">Deine Größe</p>
            <p className="mt-1 text-[14.5px] leading-relaxed text-ink-800">{result.size_advice}</p>
          </div>
        </div>
      )}

      <Matches names={result.combines_with} lookup={lookup} useAiImages={useAiImages} onOpen={onOpen} title="Trägst du mit" />
    </>
  );
}
