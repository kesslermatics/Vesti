import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Droplets, RotateCcw, Sparkles, X } from "lucide-react";
import { api } from "../api";
import { TextField } from "./Field";
import Picker from "./boutique/Picker";
import { imageBox } from "./boutique/GarmentCard";

// Was der Parfümeur gerade tut – wechselt im Kreis, solange er arbeitet.
const WORKING = [
  "Er geht deine Flakons durch …",
  "Er prüft Kopf-, Herz- und Basisnoten …",
  "Er wägt Anlass und Jahreszeit ab …",
  "Er denkt an Sillage und Haltbarkeit …",
];

// Die Jahreszeit von heute ist vorausgewählt: meist reicht dann ein Tap.
function currentSeason() {
  const month = new Date().getMonth() + 1;
  if (month === 12 || month <= 2) return "Winter";
  if (month <= 5) return "Frühling";
  if (month <= 8) return "Sommer";
  return "Herbst";
}

function Working() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => (s + 1) % WORKING.length), 3500);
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
    </div>
  );
}

/** Die Empfehlung wie eine Parfum-Anzeige: der Flakon wird weich scharf, als würde sich der Duft entfalten. */
function Pick({ pick, onOpen }) {
  const reduce = useReducedMotion();
  return (
    <button onClick={() => onOpen?.(pick.id)} className="group block w-full text-left">
      <p className="label-caps text-center text-muted">Heute trägst du</p>
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, filter: "blur(10px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        className={`mx-auto mt-3 aspect-square w-[72%] max-w-[260px] overflow-hidden rounded-[28px] ${imageBox(pick.thumbnail_url)}`}
      >
        <img src={pick.thumbnail_url} alt={pick.name} className="h-full w-full object-contain transition duration-500 group-hover:scale-[1.03]" />
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.5 }} className="mt-4 text-center">
        {pick.brand && <p className="label-caps text-muted">{pick.brand}</p>}
        <p className="mt-1 font-display text-[32px] font-semibold leading-tight text-ink-900">{pick.name}</p>
      </motion.div>
    </button>
  );
}

/**
 * "Welcher Duft heute?" auf der Düfte-Seite: aus der schwarzen Karte wird ein kurzes Formular
 * (Anlass, Jahreszeit, optional eine Frage), daraus eine Empfehlung aus der eigenen Sammlung –
 * mit Begründung, Dosierung, einer Alternative und dem, was der Sammlung noch fehlt.
 */
export default function FragranceAdvice({ meta, onSelectId }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [occasion, setOccasion] = useState("");
  const [season, setSeason] = useState(currentSeason);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function ask() {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      setResult(await api.fragranceAdvice({ question, occasion, season }));
    } catch (err) {
      setError(err.message || "Die Duftberatung hat gerade nicht geklappt.");
    } finally {
      setLoading(false);
    }
  }

  function close() {
    setOpen(false);
    setResult(null);
    setError("");
  }

  return (
    <div className="mb-7">
      <AnimatePresence mode="wait" initial={false}>
        {!open && (
          <motion.button
            key="card"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            onClick={() => setOpen(true)}
            className="flex w-full items-center gap-4 rounded-[22px] bg-ink-900 px-5 py-4 text-left text-paper"
          >
            <span className="min-w-0 flex-1">
              <span className="label-caps block text-paper/55">Dein Parfümeur</span>
              <span className="mt-1 block font-display text-[25px] font-semibold leading-tight">Welcher Duft heute?</span>
              <span className="mt-1 block text-[13px] leading-snug text-paper/65">Eine Empfehlung aus deiner Sammlung, passend zu Anlass und Jahreszeit.</span>
            </span>
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-paper text-ink-900"><ArrowRight size={18} /></span>
          </motion.button>
        )}

        {open && !result && (
          <motion.section
            key="form"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="rounded-[24px] border border-hairline bg-[#fbfaf7] p-5"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="label-caps text-muted">Dein Parfümeur</p>
                <h3 className="mt-1 font-display text-[26px] font-semibold leading-tight text-ink-900">Welcher Duft heute?</h3>
              </div>
              <button onClick={close} disabled={loading} aria-label="Schließen" className="-mr-2 -mt-1 flex h-10 w-10 items-center justify-center rounded-full text-ink-900 hover:bg-linen disabled:opacity-40"><X size={19} /></button>
            </div>
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-2 gap-x-5">
                <Picker label="Anlass" value={occasion} onChange={setOccasion} options={meta?.fragrances?.occasions || []} placeholder="Egal" emptyLabel="Egal" />
                <Picker label="Jahreszeit" value={season} onChange={setSeason} options={meta?.fragrances?.seasons || []} placeholder="Egal" emptyLabel="Egal" />
              </div>
              <TextField label="Frage" value={question} onChange={setQuestion} placeholder="z. B. Vorstellungsgespräch, eher dezent" />
              {error && <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}
              {loading ? <Working /> : (
                <button onClick={ask} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper">
                  <Sparkles size={17} /> Duft wählen
                </button>
              )}
            </div>
          </motion.section>
        )}

        {open && result && (
          <motion.section key="result" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="rounded-[24px] border border-hairline bg-[#fbfaf7] p-5">
            <div className="-mr-2 -mt-1 flex justify-end gap-1">
              <button onClick={() => setResult(null)} className="flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-ink-900 hover:bg-linen"><RotateCcw size={14} />Neue Frage</button>
              <button onClick={close} aria-label="Schließen" className="flex h-10 w-10 items-center justify-center rounded-full text-ink-900 hover:bg-linen"><X size={18} /></button>
            </div>

            {result.pick ? (
              <Pick pick={result.pick} onOpen={onSelectId} />
            ) : (
              <p className="py-4 text-center font-display text-[20px] italic leading-snug text-ink-700">Heute passt kein Duft aus deiner Sammlung wirklich.</p>
            )}

            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55, duration: 0.5 }} className="mt-5 space-y-5">
              {result.reason && <p className="font-display text-[18px] italic leading-snug text-ink-700">{result.reason}</p>}

              {result.application && (
                <div className="flex items-start gap-3 border-t border-hairline pt-4">
                  <Droplets size={17} strokeWidth={1.6} className="mt-0.5 flex-shrink-0 text-ink-700" />
                  <div>
                    <p className="label-caps text-muted">So trägst du ihn</p>
                    <p className="mt-0.5 text-[14.5px] leading-relaxed text-ink-800">{result.application}</p>
                  </div>
                </div>
              )}

              {result.alternative && (
                <button onClick={() => onSelectId?.(result.alternative.id)} className="flex w-full items-center gap-3 border-t border-hairline pt-4 text-left">
                  <img src={result.alternative.thumbnail_url} alt="" className={`h-14 w-14 flex-shrink-0 rounded-xl object-contain ${imageBox(result.alternative.thumbnail_url)}`} />
                  <span className="min-w-0 flex-1">
                    <span className="label-caps block text-muted">Oder</span>
                    <span className="block truncate font-display text-[19px] font-semibold text-ink-900">{result.alternative.name}</span>
                    {result.alternative.brand && <span className="block truncate text-[12.5px] text-muted">{result.alternative.brand}</span>}
                  </span>
                  <ArrowRight size={16} className="flex-shrink-0 text-muted" />
                </button>
              )}

              {result.gap && (
                <div className="rounded-2xl border border-dashed border-ink-900/20 px-4 py-3">
                  <p className="label-caps text-muted">Was deiner Sammlung fehlt</p>
                  <p className="mt-1 text-[14px] leading-relaxed text-ink-800">{result.gap}</p>
                </div>
              )}
            </motion.div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
