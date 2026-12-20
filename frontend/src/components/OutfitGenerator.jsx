import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Bookmark, Droplets, Gem, Loader2, Plus, RotateCcw, Sparkles, Watch, X } from "lucide-react";
import { api } from "../api";
import { TextField } from "./Field";
import Picker from "./boutique/Picker";
import FlatLay, { layerSort } from "./boutique/FlatLay";
import { imageBox, pickThumb } from "./boutique/GarmentCard";
import PinnedPhoto from "./boutique/PinnedPhoto";

// Wetter: kurz und bildlich statt meteorologisch – schnell gewählt.
const WEATHER = ["heiß (über 28°C)", "warm und sonnig", "angenehm (ca. 18°C)", "kühl (unter 15°C)", "kalt (unter 5°C)", "regnerisch", "windig", "Schnee"];

// Zwei Looks auf einmal: geht schneller, und mehr braucht man selten. "Zwei weitere" holt Nachschub.
const BATCH = 2;

// Was der Stylist gerade tut – wechselt im Kreis, solange er arbeitet.
const WORKING = [
  "Dein Stylist sieht sich deine Garderobe an …",
  "Er legt Oberteile und Hosen nebeneinander …",
  "Er sucht die passenden Schuhe aus …",
  "Er wählt Uhr und Duft zum Look …",
  "Er prüft, ob alles zum Anlass passt …",
];

/**
 * Der Stylist auf der Sammlungsseite: aus der schwarzen Karte wird ein kurzes Formular
 * (Anlass, Wetter, Wunsch), daraus zwei Looks im Lookbook-Stil; "Zwei weitere Looks" hängt
 * neue an, die sich von den gezeigten unterscheiden. Jeder Look lässt sich speichern oder anprobieren.
 */
export default function OutfitGenerator({
  meta,
  onItemClick,
  onWatchClick,
  onAccessoryClick,
  onFragranceClick,
  onExport,
  useAiImages = true,
}) {
  const [occasion, setOccasion] = useState("");
  const [weather, setWeather] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [outfits, setOutfits] = useState(null);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [moreError, setMoreError] = useState("");
  const firstNewRef = useRef(null);
  const [firstNew, setFirstNew] = useState(null);

  async function generate() {
    setLoading(true);
    setError("");
    setOutfits(null);
    try {
      const result = await api.generateOutfits({ occasion, weather, note, count: BATCH });
      setOutfits(result.outfits || []);
      setFirstNew(null);
    } catch (err) {
      setError(err.message || "Der Stylist konnte gerade keine Looks zusammenstellen.");
    } finally {
      setLoading(false);
    }
  }

  // Zwei weitere Looks, die sich von den gezeigten unterscheiden; sie hängen sich unten an.
  async function loadMore() {
    setMoreLoading(true);
    setMoreError("");
    try {
      const avoid = outfits.map((o) => o.items.map((it) => it.id));
      const result = await api.generateOutfits({ occasion, weather, note, count: BATCH, avoid });
      const added = result.outfits || [];
      if (!added.length) setMoreError("Der Stylist findet gerade keine weiteren Looks.");
      setFirstNew(outfits.length);
      setOutfits((prev) => [...prev, ...added]);
    } catch (err) {
      setMoreError(err.message || "Weitere Looks konnten nicht zusammengestellt werden.");
    } finally {
      setMoreLoading(false);
    }
  }

  // Den ersten neuen Look ins Bild holen, sobald er da ist
  useEffect(() => {
    if (firstNew != null) firstNewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [firstNew]);

  function reset() {
    setOutfits(null);
    setError("");
  }

  return (
    <div className="mb-6">
      <AnimatePresence mode="wait" initial={false}>
        {!expanded && (
          <motion.button
            key="card"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            onClick={() => setExpanded(true)}
            className="flex w-full items-center gap-4 rounded-[22px] bg-ink-900 px-5 py-4 text-left text-paper"
          >
            <span className="min-w-0 flex-1">
              <span className="label-caps block text-paper/55">Dein Stylist</span>
              <span className="mt-1 block font-display text-[25px] font-semibold leading-tight">Was ziehe ich heute an?</span>
              <span className="mt-1 block text-[13px] leading-snug text-paper/65">Zwei komplette Looks aus deiner Garderobe, mit Uhr und Duft.</span>
            </span>
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-paper text-ink-900"><ArrowRight size={18} /></span>
          </motion.button>
        )}

        {expanded && !outfits && (
          <motion.section
            key="form"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="rounded-[24px] border border-hairline bg-[#fbfaf7] p-5"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="label-caps text-muted">Dein Stylist</p>
                <h3 className="mt-1 font-display text-[26px] font-semibold leading-tight text-ink-900">Was ziehe ich heute an?</h3>
              </div>
              <button onClick={() => setExpanded(false)} disabled={loading} aria-label="Schließen" className="-mr-2 -mt-1 flex h-10 w-10 items-center justify-center rounded-full text-ink-900 hover:bg-linen disabled:opacity-40"><X size={19} /></button>
            </div>

            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-2 gap-x-5">
                <Picker label="Anlass" value={occasion} onChange={setOccasion} options={meta.occasions} placeholder="Egal" emptyLabel="Egal" />
                <Picker label="Wetter" value={weather} onChange={setWeather} options={WEATHER} placeholder="Egal" emptyLabel="Egal" />
              </div>
              <TextField label="Wunsch" value={note} onChange={setNote} placeholder="z. B. etwas wärmer, eher dezent" />

              {error && <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}

              {loading ? <Working /> : (
                <button onClick={generate} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper">
                  <Sparkles size={17} /> Zwei Looks zusammenstellen
                </button>
              )}
            </div>
          </motion.section>
        )}

        {expanded && outfits && (
          <motion.section key="results" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <div className="mb-5 flex items-end justify-between gap-3 border-b border-hairline pb-3">
              <div className="min-w-0">
                <p className="label-caps text-muted">Dein Stylist</p>
                <h3 className="mt-1 font-display text-[28px] font-semibold leading-tight text-ink-900">
                  {outfits.length ? `${outfits.length} Looks` : "Keine Looks"}{occasion ? ` für ${occasion}` : " für heute"}
                </h3>
                {weather && <p className="mt-0.5 text-[13px] text-muted">{weather}</p>}
              </div>
              <div className="flex flex-shrink-0 items-center gap-1">
                <button onClick={reset} className="flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-ink-900 hover:bg-linen"><RotateCcw size={14} />Neu</button>
                <button onClick={() => { reset(); setExpanded(false); }} aria-label="Schließen" className="flex h-10 w-10 items-center justify-center rounded-full text-ink-900 hover:bg-linen"><X size={18} /></button>
              </div>
            </div>

            {outfits.length === 0 ? (
              <p className="py-6 text-center text-[14px] leading-relaxed text-muted">
                Für diesen Anlass fand der Stylist keine stimmige Kombination. Vielleicht fehlen noch ein paar Teile?
              </p>
            ) : (
              <div className="space-y-12">
                {outfits.map((outfit, idx) => (
                  <SuggestedLook
                    key={idx}
                    lookRef={idx === firstNew ? firstNewRef : undefined}
                    delay={(idx - (firstNew ?? 0)) * 0.12}
                    outfit={outfit}
                    idx={idx}
                    meta={meta}
                    occasion={occasion}
                    useAiImages={useAiImages}
                    onItemClick={onItemClick}
                    onWatchClick={onWatchClick}
                    onAccessoryClick={onAccessoryClick}
                    onFragranceClick={onFragranceClick}
                    onExport={onExport}
                  />
                ))}

                {/* Nachschub: zwei weitere Looks */}
                <div className="border-t border-hairline pt-6">
                  {moreError && <p className="mb-3 text-center text-[13px] text-clay-600">{moreError}</p>}
                  {moreLoading ? <Working /> : (
                    <button onClick={loadMore} className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-ink-900 text-[15px] font-medium text-ink-900 hover:bg-linen">
                      <Plus size={17} /> Zwei weitere Looks
                    </button>
                  )}
                </div>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Feiner Ladestrich und ein Satz, was der Stylist gerade tut. */
function Working() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => (s + 1) % WORKING.length), 4500);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="py-2">
      <div className="relative h-px w-full overflow-hidden bg-hairline">
        <motion.span className="absolute inset-y-0 w-1/3 bg-ink-900" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }} />
      </div>
      <AnimatePresence mode="wait">
        <motion.p key={step} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="mt-3 text-center font-display text-[18px] italic text-ink-700">
          {WORKING[step]}
        </motion.p>
      </AnimatePresence>
      <p className="mt-1 text-center text-[12px] text-muted">Das dauert meist 20 bis 40 Sekunden.</p>
    </div>
  );
}

/** Uhr, Duft oder Accessoire zum Look – mit der kurzen Begründung des Stylisten. */
function ExtraLine({ label, Icon, entry, onClick, useAiImages }) {
  if (!entry) return null;
  const name = [entry.brand, entry.name].filter(Boolean).join(" ").replace(/^(.+) \1/, "$1");
  return (
    <button onClick={() => onClick?.(entry.watch_id ?? entry.fragrance_id ?? entry.accessory_id)} className="flex w-full items-start gap-3 py-2.5 text-left">
      <img src={pickThumb(entry, useAiImages)} alt="" className={`h-11 w-11 flex-shrink-0 rounded-xl object-contain ${imageBox(pickThumb(entry, useAiImages))}`} />
      <span className="min-w-0 flex-1">
        <span className="label-caps flex items-center gap-1 text-muted"><Icon size={11} />{label}</span>
        <span className="block truncate text-[15px] text-ink-900">{name}</span>
        {entry.reason && <span className="mt-0.5 block text-[13px] leading-snug text-muted">{entry.reason}</span>}
      </span>
    </button>
  );
}

/** Ein Vorschlag im Lookbook-Stil, speicherbar und anprobierbar. */
function SuggestedLook({ outfit, idx, delay = 0, lookRef, meta, occasion, useAiImages, onItemClick, onWatchClick, onAccessoryClick, onFragranceClick, onExport }) {
  const [tryon, setTryon] = useState(null); // { base64, mime }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function showTryon() {
    setBusy(true);
    setErr("");
    try {
      const res = await api.outfitTryon(outfit.items.map((it) => it.id), occasion);
      setTryon({ base64: res.image_base64, mime: res.image_mime });
    } catch (e) {
      setErr(e.message || "Anprobe fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.article ref={lookRef} className="scroll-mt-32" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.max(0, delay), duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
      <PinnedPhoto
        src={tryon ? `data:${tryon.mime};base64,${tryon.base64}` : null}
        loading={busy}
        caption={outfit.title}
        tilt={idx % 2 ? 2 : -2}
      />
      <FlatLay pieces={layerSort(outfit.items, meta?.category_groups)} useAiImages={useAiImages} onPieceClick={(piece) => onItemClick?.(piece.id)} />

      <p className="label-caps mt-4 text-muted">Look {idx + 1}</p>
      <h4 className="mt-1 font-display text-[26px] font-semibold leading-[1.1] text-ink-900">{outfit.title}</h4>
      {outfit.why && <p className="mt-2 font-display text-[17px] italic leading-snug text-ink-700">{outfit.why}</p>}

      {(outfit.watch || outfit.accessory || outfit.fragrance) && (
        <div className="mt-3 divide-y divide-hairline border-y border-hairline">
          <ExtraLine label="Uhr" Icon={Watch} entry={outfit.watch} onClick={onWatchClick} useAiImages={useAiImages} />
          <ExtraLine label="Accessoire" Icon={Gem} entry={outfit.accessory} onClick={onAccessoryClick} useAiImages={useAiImages} />
          <ExtraLine label="Duft" Icon={Droplets} entry={outfit.fragrance} onClick={onFragranceClick} useAiImages={useAiImages} />
        </div>
      )}

      {err && <p className="mt-3 rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{err}</p>}

      <div className="mt-4 flex gap-2">
        {onExport && (
          <button
            onClick={() => onExport({
              item_ids: outfit.items.map((it) => it.id),
              watch_id: outfit.watch?.watch_id ?? null,
              fragrance_id: outfit.fragrance?.fragrance_id ?? null,
              accessory_id: outfit.accessory?.accessory_id ?? null,
              occasion,
              title: outfit.title,
              why: outfit.why,
              // Eine schon gemachte Anprobe wird mit dem Look gespeichert
              tryon,
            })}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-ink-900 text-[14px] font-medium text-paper"
          >
            <Bookmark size={15} /> Als Look speichern
          </button>
        )}
        {/* Die Anprobe kostet ein KI-Bild, deshalb nur auf Wunsch */}
        <button onClick={showTryon} disabled={busy} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-ink-900 text-[14px] font-medium text-ink-900 disabled:opacity-60">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}{tryon ? "Neue Anprobe" : "Anprobe"}
        </button>
      </div>
    </motion.article>
  );
}
