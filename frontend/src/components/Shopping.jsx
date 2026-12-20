import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ArrowUp, Check, ImagePlus, Minus, RotateCcw, Ruler, ScanSearch, Sparkles, X } from "lucide-react";
import { api } from "../api";
import Picker from "./boutique/Picker";
import ScoreRing from "./boutique/ScoreRing";
import { imageBox, pickThumb } from "./boutique/GarmentCard";

// Shopping als Personal Shopper, ein Feld für beides: Ein Wunsch („etwas fürs Büro“) oder gar
// nichts ergibt eine Einkaufsliste aus der eigenen Garderobe heraus. Eine eingefügte
// Produktbeschreibung oder ein Produktbild wird geprüft: passt das Teil zu mir?

// Anzeige im Auswahlfeld → Wert fürs Backend
const DOMAINS = { Kleidung: "Kleidung", Uhren: "Uhr", Accessoires: "Accessoire", Düfte: "Duft" };
const DOMAIN_LABEL = { Kleidung: "Kleidung", Uhr: "Uhr", Accessoire: "Accessoire", Duft: "Duft" };

const SUGGEST_WORKING = [
  "Er geht deinen Schrank durch …",
  "Er sucht, was Looks verbinden würde …",
  "Er prüft Farben, Anlässe und Jahreszeiten …",
  "Er schreibt die Einkaufsliste …",
];
const FIT_WORKING = [
  "Er liest die Produktbeschreibung …",
  "Er hält das Teil gegen deinen Schrank …",
  "Er prüft Größe und Maße …",
  "Er wägt ab …",
];

function Working({ lines }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => (s + 1) % lines.length), 3500);
    return () => clearInterval(timer);
  }, [lines.length]);
  return (
    <div className="py-3">
      <div className="relative h-px w-full overflow-hidden bg-hairline">
        <motion.span className="absolute inset-y-0 w-1/3 bg-ink-900" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }} />
      </div>
      <AnimatePresence mode="wait">
        <motion.p key={step} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="mt-3 text-center font-display text-[18px] italic text-ink-700">
          {lines[step]}
        </motion.p>
      </AnimatePresence>
      <p className="mt-1 text-center text-[12.5px] text-muted">Das dauert meist 20 bis 40 Sekunden.</p>
    </div>
  );
}

function ErrorNote({ text }) {
  if (!text) return null;
  return <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">{text}</p>;
}

/**
 * Findet zu den Namen, die die KI nennt, die echten Teile aus der Sammlung – damit "Passt zu"
 * Bilder zeigt statt nur Text. Was sich nicht zuordnen lässt, bleibt als Text stehen.
 */
function useCollectionLookup(collections) {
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
function Matches({ names, lookup, useAiImages, onOpen, title = "Passt zu" }) {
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

// ══════════════════════════════════════════════════════════════
//  Was will der Nutzer? Wunsch → Einkaufsliste, Produkt → Prüfung
// ══════════════════════════════════════════════════════════════

const URL_ONLY = /^\s*https?:\/\/\S+\s*$/i;
const PRODUCT_HINTS = /\d+([.,]\d+)?\s?(€|eur\b)|€\s?\d|\b(größe|größen|material|zusammensetzung|obermaterial|artikelnummer|art\.-nr|passform|maße|modell trägt)\b|\d+\s?%\s?[a-zäöü]/i;

/** Eine eingefügte Produktseite ist lang, mehrzeilig oder hat Preis, Material, Größen. */
function looksLikeProduct(text, image) {
  if (image) return true;
  const t = text.trim();
  if (!t) return false;
  return t.length >= 120 || t.includes("\n") || PRODUCT_HINTS.test(t);
}

// ══════════════════════════════════════════════════════════════
//  Ergebnis: Einkaufsliste
// ══════════════════════════════════════════════════════════════

function SuggestResult({ result, domain, asked, loading, error, onAsk, onRestart, lookup, useAiImages, onOpen }) {
  const [followUp, setFollowUp] = useState("");
  const ask = (text) => {
    onAsk(text);
    setFollowUp("");
  };
  return (
    <motion.div key="suggest-result" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-7">
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps text-muted">Deine Einkaufsliste{domain ? ` · ${domain}` : ""}</p>
          {asked.length > 0 && <p className="mt-1 truncate text-[13px] text-muted">Gewünscht: {asked.join(" → ")}</p>}
        </div>
        <button onClick={onRestart} className="hit flex flex-shrink-0 items-center gap-1.5 text-[13px] font-medium text-ink-900"><RotateCcw size={14} />Von vorn</button>
      </div>

      {result.intro && <p className="font-display text-[20px] italic leading-snug text-ink-800">{result.intro}</p>}

      <ol className="divide-y divide-hairline border-y border-hairline">
        {result.suggestions.map((s, i) => (
          <motion.li
            key={`${s.title}-${i}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.08, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="py-6"
          >
            <div className="flex gap-4">
              <span className="w-7 flex-shrink-0 pt-1.5 text-[12px] font-semibold tabular-nums text-muted">{String(i + 1).padStart(2, "0")}</span>
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <p className="label-caps text-muted">{[DOMAIN_LABEL[s.domain] !== "Kleidung" && DOMAIN_LABEL[s.domain], s.category].filter(Boolean).join(" · ")}</p>
                  <h3 className="mt-1 font-display text-[25px] font-semibold leading-tight text-ink-900">{s.title}</h3>
                  {(s.color || s.material) && <p className="mt-1 text-[13.5px] text-muted">{[s.color, s.material].filter(Boolean).join(" · ")}</p>}
                </div>
                <p className="text-[15px] leading-relaxed text-ink-800">{s.reason}</p>
                <Matches names={s.combines_with} lookup={lookup} useAiImages={useAiImages} onOpen={onOpen} />
              </div>
            </div>
          </motion.li>
        ))}
      </ol>

      <ErrorNote text={error} />

      {/* Nachfragen, ohne von vorn anzufangen */}
      {loading ? <Working lines={SUGGEST_WORKING} /> : (
        <div>
          <p className="label-caps text-muted">Nachfragen</p>
          <div className="mt-1 flex items-center gap-2 border-b border-ink-900/25 focus-within:border-ink-900">
            <input
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && followUp.trim()) ask(followUp.trim()); }}
              aria-label="Nachfragen"
              placeholder="z. B. eher fürs Büro, nur Schuhe, günstiger"
              className="min-w-0 flex-1 bg-transparent py-2.5 text-[16px] text-ink-900 outline-none placeholder:text-muted/60"
            />
            <button onClick={() => ask(followUp.trim())} disabled={!followUp.trim()} aria-label="Nachfrage senden" className="hit flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-900 text-paper disabled:opacity-25">
              <ArrowUp size={17} />
            </button>
          </div>
          <button onClick={() => ask("")} className="hit mt-4 flex items-center gap-1.5 text-[13px] font-medium text-ink-900">
            Andere Vorschläge <ArrowRight size={14} />
          </button>
        </div>
      )}
    </motion.div>
  );
}

// ══════════════════════════════════════════════════════════════
//  Ergebnis: Passt das Teil zu mir?
// ══════════════════════════════════════════════════════════════

function verdictTone(score) {
  if (score >= 70) return "Kauf es";
  if (score >= 40) return "Überleg es dir";
  return "Lass es liegen";
}

function FitResult({ result, image, onRestart, lookup, useAiImages, onOpen }) {
  return (
    <motion.div key="fit-result" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-7">
      {/* Das Urteil */}
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-[24px] bg-ink-900 p-6 text-paper">
        <div className="flex items-center gap-5">
          {image && <img src={image.preview} alt="" className="h-20 w-20 flex-shrink-0 rounded-[14px] bg-paper object-contain" />}
          <span className="rounded-full bg-paper p-1.5"><ScoreRing score={result.score} size={64} /></span>
          <div className="min-w-0">
            <p className="label-caps text-paper/55">Passt zu dir</p>
            <p className="mt-0.5 font-display text-[26px] font-semibold leading-tight">{verdictTone(result.score)}</p>
          </div>
        </div>
        {result.verdict && <p className="mt-5 font-display text-[20px] leading-snug text-paper">{result.verdict}</p>}
        {result.explanation && <p className="mt-2 text-[14.5px] leading-relaxed text-paper/75">{result.explanation}</p>}
      </motion.section>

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

      <button onClick={onRestart} className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-ink-900 text-[14px] font-medium text-ink-900">
        <RotateCcw size={15} /> Neue Frage
      </button>
    </motion.div>
  );
}

// ══════════════════════════════════════════════════════════════
//  Seite: ein Feld, Vesti erkennt, was gemeint ist
// ══════════════════════════════════════════════════════════════

export default function Shopping({ items = [], watches = [], fragrances = [], accessories = [], useAiImages = true, onOpen }) {
  const lookup = useCollectionLookup({ items, watches, fragrances, accessories });

  const [text, setText] = useState("");
  const [image, setImage] = useState(null); // { base64, mime, preview }
  const [domain, setDomain] = useState("");
  const [forced, setForced] = useState(null); // null = automatisch, sonst "suggest" | "fitcheck"
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Einkaufsliste: Verlauf fürs Nachfragen und die eigenen Wünsche als Spur
  const [history, setHistory] = useState([]);
  const [asked, setAsked] = useState([]);
  const [suggestResult, setSuggestResult] = useState(null);
  const [fitResult, setFitResult] = useState(null);
  const fileRef = useRef(null);
  const textRef = useRef(null);

  const detected = looksLikeProduct(text, image) ? "fitcheck" : "suggest";
  const mode = forced || detected;
  const urlOnly = URL_ONLY.test(text);

  function grow(el) {
    el.style.height = "";
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
  }

  function handleFile(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result).split(",")[1] || "";
      setImage({ base64, mime: f.type || "image/jpeg", preview: URL.createObjectURL(f) });
    };
    reader.readAsDataURL(f);
  }

  async function suggest(wish) {
    setLoading(true);
    setError("");
    try {
      const res = await api.shoppingSuggest({ direction: wish, history, domain: DOMAINS[domain] || "" });
      setSuggestResult(res);
      setHistory((h) => [
        ...h,
        { role: "user", content: wish || "Was fehlt meiner Garderobe?" },
        { role: "assistant", content: (res.intro ? res.intro + " " : "") + res.suggestions.map((s) => s.title).join(", ") },
      ]);
      if (wish) setAsked((a) => [...a, wish]);
    } catch (err) {
      setError(err.message || "Die Vorschläge haben gerade nicht geklappt.");
    } finally {
      setLoading(false);
    }
  }

  async function fitCheck() {
    setLoading(true);
    setError("");
    try {
      setFitResult(await api.fitCheck({
        product_text: text.trim() || "Keine Beschreibung, bitte nach dem Produktbild beurteilen.",
        image_base64: image?.base64 || "",
        image_mime: image?.mime || "",
      }));
    } catch (err) {
      setError(err.message || "Die Prüfung hat gerade nicht geklappt.");
    } finally {
      setLoading(false);
    }
  }

  function submit() {
    if (loading) return;
    if (urlOnly) {
      setError("Links kann Vesti nicht öffnen. Kopier die Beschreibung aus dem Shop hier hinein, gern mit einem Screenshot.");
      return;
    }
    if (mode === "fitcheck") {
      if (!text.trim() && !image) {
        setError("Füg die Produktbeschreibung aus dem Shop ein oder häng ein Produktbild an.");
        return;
      }
      fitCheck();
    } else {
      suggest(text.trim());
    }
  }

  function restart() {
    setSuggestResult(null);
    setFitResult(null);
    setHistory([]);
    setAsked([]);
    setText("");
    setImage(null);
    setForced(null);
    setError("");
    if (textRef.current) textRef.current.style.height = "";
  }

  const header = (
    <header className="mb-6">
      <p className="label-caps text-muted">Shopping</p>
      <h2 className="mt-1 font-display text-[34px] font-semibold leading-none text-ink-900">Dein Personal Shopper</h2>
    </header>
  );

  if (suggestResult) {
    return (
      <div>
        {header}
        <SuggestResult
          result={suggestResult} domain={domain} asked={asked} loading={loading} error={error}
          onAsk={suggest} onRestart={restart} lookup={lookup} useAiImages={useAiImages} onOpen={onOpen}
        />
      </div>
    );
  }

  if (fitResult) {
    return (
      <div>
        {header}
        <FitResult result={fitResult} image={image} onRestart={restart} lookup={lookup} useAiImages={useAiImages} onOpen={onOpen} />
      </div>
    );
  }

  const otherMode = mode === "fitcheck" ? "suggest" : "fitcheck";

  return (
    <div>
      {header}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
        <p className="font-display text-[19px] italic leading-snug text-ink-700">
          Sag, was du suchst, oder füg ein Teil aus einem Shop ein. Vesti schreibt dir auf, was deiner Garderobe wirklich fehlt, oder sagt dir, ob sich der Kauf lohnt.
        </p>

        <div>
          <div className="rounded-[20px] border border-hairline bg-[#fbfaf7] transition-colors focus-within:border-ink-900/40">
            <textarea
              ref={textRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError("");
                if (!e.target.value.trim() && !image) setForced(null);
                grow(e.target);
              }}
              rows={3}
              aria-label="Wunsch oder Produktbeschreibung"
              placeholder="z. B. „etwas Leichtes fürs Büro“ – oder die Beschreibung aus dem Shop einfügen …"
              className="block w-full resize-none bg-transparent px-4 pb-2 pt-3 text-[16px] leading-relaxed text-ink-900 outline-none placeholder:text-muted/60"
            />
            <div className="flex items-center gap-3 px-2 pb-2">
              {image ? (
                <span className="relative">
                  <img src={image.preview} alt="Produktbild" className="h-12 w-12 rounded-[12px] bg-[#efede8] object-contain" />
                  <button onClick={() => { setImage(null); if (!text.trim()) setForced(null); }} aria-label="Produktbild entfernen" className="hit absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink-900 text-paper">
                    <X size={11} />
                  </button>
                </span>
              ) : (
                <button onClick={() => fileRef.current?.click()} className="flex h-10 items-center gap-2 rounded-full px-2.5 text-[13px] font-medium text-ink-700 hover:bg-linen">
                  <ImagePlus size={17} strokeWidth={1.7} /> Produktbild
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
            </div>
          </div>

          {/* Was Vesti daraus macht – und der Weg, es umzustellen */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-[12.5px]">
            <span className="text-muted">
              {mode === "fitcheck" ? "Vesti prüft dieses Teil für dich." : text.trim() ? "Vesti schreibt eine Einkaufsliste zu deinem Wunsch." : "Leer lassen: Vesti schaut selbst, was dir fehlt."}
            </span>
            {(text.trim() || image) && (
              <button onClick={() => setForced(otherMode)} className="hit font-medium text-ink-900 underline decoration-hairline underline-offset-4">
                {otherMode === "fitcheck" ? "Lieber als Teil prüfen" : "Lieber Einkaufsliste"}
              </button>
            )}
          </div>
        </div>

        <AnimatePresence initial={false}>
          {mode === "suggest" && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <Picker label="Für" value={domain} onChange={setDomain} options={Object.keys(DOMAINS)} placeholder="Alles" emptyLabel="Alles" />
            </motion.div>
          )}
        </AnimatePresence>

        <ErrorNote text={error} />
        {loading ? <Working lines={mode === "fitcheck" ? FIT_WORKING : SUGGEST_WORKING} /> : (
          <button onClick={submit} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper">
            {mode === "fitcheck" ? <><ScanSearch size={17} /> Teil prüfen</> : <><Sparkles size={17} /> Einkaufsliste schreiben</>}
          </button>
        )}
      </motion.div>
    </div>
  );
}
