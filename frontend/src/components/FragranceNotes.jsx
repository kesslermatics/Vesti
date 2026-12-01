import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, BadgeCheck, Check, ChevronDown, Loader2, Search, X } from "lucide-react";
import { api } from "../api";
import { Dropdown } from "./boutique/Picker";

// Die Noten eines Dufts samt Herkunft: nachgeschlagen auf Parfumo/Fragrantica, selbst
// eingetragen oder (bei alten Einträgen) von der KI geschätzt. Nachschlagen zeigt erst einen
// Vorschlag neben den bisherigen Noten – übernommen wird nur auf Wunsch.

const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const num = (v, d = 1) => Number(v).toLocaleString("de-DE", { maximumFractionDigits: d });
const LEVELS = [
  { key: "top_notes", label: "Kopf", hint: "die ersten Minuten", width: "66%", bg: "#f4f0e8" },
  { key: "heart_notes", label: "Herz", hint: "der Kern des Dufts", width: "83%", bg: "#ebe4d8" },
  { key: "base_notes", label: "Basis", hint: "was am Ende bleibt", width: "100%", bg: "#ddd3c3" },
];

/** Die Pyramide – oder eine einfache Liste, wenn die Quelle keine Pyramide nennt. */
export function Pyramid({ fragrance }) {
  if (fragrance.notes_layout === "linear") {
    const notes = [...(fragrance.top_notes || []), ...(fragrance.heart_notes || []), ...(fragrance.base_notes || [])];
    if (!notes.length) return null;
    return (
      <section className="rounded-[22px] bg-[#ebe4d8] px-5 py-4 text-center">
        <p className="label-caps text-ink-700">Duftnoten</p>
        <p className="mt-1.5 font-display text-[19px] leading-snug text-ink-900">{notes.join(" · ")}</p>
        <p className="mt-2 text-[12px] text-muted">Die Quelle nennt die Noten ohne Kopf, Herz und Basis.</p>
      </section>
    );
  }
  const levels = LEVELS.map((l) => ({ ...l, notes: fragrance[l.key] || [] })).filter((l) => l.notes.length);
  if (!levels.length) return <p className="text-[14px] leading-relaxed text-muted">Noch keine Duftnoten hinterlegt.</p>;
  return (
    <section>
      <p className="label-caps mb-3 text-center text-muted">Duftpyramide</p>
      <div className="flex flex-col items-center gap-1.5">
        {levels.map((level, i) => (
          <motion.div
            key={level.key}
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.12, duration: 0.45 }}
            className={`px-4 py-3.5 text-center ${i === 0 ? "rounded-b-[10px] rounded-t-[28px]" : i === levels.length - 1 ? "rounded-b-[20px] rounded-t-[10px]" : "rounded-[10px]"}`}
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

/** Duftrichtung, Community-Bewertung und ob es den Duft noch gibt – aus der Quelle. */
function Character({ fragrance }) {
  const accords = fragrance.accords || [];
  const facts = [
    fragrance.rating ? `${num(fragrance.rating)} von 10${fragrance.rating_count ? ` bei ${num(fragrance.rating_count, 0)} Bewertungen` : ""}${fragrance.notes_source && fragrance.notes_source !== "eigene Angabe" ? ` auf ${fragrance.notes_source}` : ""}` : "",
    fragrance.production === "eingestellt" ? "nicht mehr produziert" : fragrance.production === "noch erhältlich" ? "wird noch produziert" : "",
  ].filter(Boolean);
  if (!accords.length && !facts.length) return null;
  return (
    <div className="text-center">
      {accords.length > 0 && (
        <>
          <p className="label-caps text-muted">Duftrichtung</p>
          <p className="mt-1 font-display text-[20px] leading-snug text-ink-900">{accords.join(" · ")}</p>
        </>
      )}
      {facts.length > 0 && <p className="mt-1.5 text-[13px] text-muted">{facts.join(" · ")}</p>}
    </div>
  );
}

/** Woher die Noten stammen – ehrlich, mit Link zur Quelle. */
function SourceLine({ fragrance, onLookup, busy }) {
  const source = fragrance.notes_source;
  const external = source && source !== "eigene Angabe";
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px]">
      {external ? (
        <a href={fragrance.notes_source_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-ink-800 underline decoration-hairline underline-offset-4 hover:text-ink-900">
          {fragrance.notes_verified ? <BadgeCheck size={14} className="text-ink-900" /> : null}
          Quelle: {source}{fragrance.notes_verified ? " · geprüft" : ""} <ArrowUpRight size={13} />
        </a>
      ) : source === "eigene Angabe" ? (
        <span className="text-muted">Deine eigenen Angaben</span>
      ) : (
        <span className="text-clay-600">Von der KI geschätzt – nicht bestätigt</span>
      )}
      <button onClick={onLookup} disabled={busy} className="flex items-center gap-1 font-medium text-ink-900 disabled:opacity-50">
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}{external ? "Erneut nachschlagen" : "Nachschlagen"}
      </button>
    </div>
  );
}

/** Notenliste im Vorschlag: neue Noten fett, wegfallende durchgestrichen. */
function DiffNotes({ next, before }) {
  const had = new Set(before.map(norm));
  const has = new Set(next.map(norm));
  const removed = before.filter((n) => !has.has(norm(n)));
  return (
    <p className="text-[14.5px] leading-relaxed">
      {next.map((n, i) => (
        <span key={n}>
          {i > 0 && <span className="text-muted"> · </span>}
          <span className={had.has(norm(n)) ? "text-ink-800" : "font-semibold text-ink-900"}>{n}</span>
        </span>
      ))}
      {removed.length > 0 && (
        <span className="text-muted">
          {next.length > 0 && "  "}
          {removed.map((n) => <span key={n} className="ml-2 line-through decoration-clay-500/60">{n}</span>)}
        </span>
      )}
      {!next.length && !removed.length && <span className="text-muted">–</span>}
    </p>
  );
}

/** Auswahl der Version, wenn es den Duft in mehreren Auflagen gibt. */
function VersionPicker({ versions, year, onPick }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const label = (v) => `${v.year}${v.label ? ` · ${v.label.replace(/\s*\(?\b(19|20)\d\d\b\)?/, "").trim()}` : ""}`;
  return (
    <div>
      <button ref={ref} onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 border-b border-ink-900/30 pb-1 text-[14px] text-ink-900">
        Version {year || "wählen"} <ChevronDown size={14} />
      </button>
      <Dropdown
        anchorRef={ref}
        open={open}
        label="Welche Version hast du?"
        options={versions.map(label)}
        selected={versions.find((v) => v.year === year) ? label(versions.find((v) => v.year === year)) : ""}
        minWidth={240}
        allowEmpty={false}
        onPick={(picked) => { setOpen(false); const v = versions.find((x) => label(x) === picked); if (v) onPick(v.year); }}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

/** Der Vorschlag aus dem Nachschlagen: alt gegen neu, dazu die Version und Übernehmen/Verwerfen. */
function Proposal({ fragrance, result, busy, saving, onVersion, onApply, onDismiss }) {
  if (!result.found) {
    return (
      <div className="rounded-[18px] border border-dashed border-ink-900/25 px-4 py-4">
        <p className="label-caps text-muted">Nicht gefunden</p>
        <p className="mt-1 text-[14px] leading-relaxed text-ink-800">{result.reason || "Auf Parfumo und Fragrantica fand sich keine passende Seite."} Die bisherigen Noten bleiben, wie sie sind.</p>
        {result.versions?.length > 1 && (
          <div className="mt-3"><VersionPicker versions={result.versions} year={null} onPick={onVersion} /></div>
        )}
        <button onClick={onDismiss} className="mt-3 text-[13px] font-medium text-ink-900">Schließen</button>
      </div>
    );
  }
  const before = (k) => fragrance[k] || [];
  const linear = result.notes_layout === "linear";
  const allBefore = [...before("top_notes"), ...before("heart_notes"), ...before("base_notes")];
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-[20px] border border-hairline bg-[#fbfaf7] px-5 py-4 shadow-[0_10px_30px_-18px_rgba(28,25,22,0.3)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps text-muted">Gefunden auf {result.source}{result.source_verified ? " · geprüft" : ""}</p>
          <a href={result.source_url} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 font-display text-[19px] font-semibold leading-tight text-ink-900 hover:underline">
            {result.matched_name || fragrance.name}{result.year && !String(result.matched_name || "").includes(String(result.year)) ? ` (${result.year})` : ""} <ArrowUpRight size={15} className="flex-shrink-0" />
          </a>
        </div>
        <button onClick={onDismiss} aria-label="Verwerfen" className="-mr-2 -mt-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-ink-900 hover:bg-linen"><X size={17} /></button>
      </div>

      {result.versions?.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <VersionPicker versions={result.versions} year={result.year} onPick={onVersion} />
          <span className="text-[12.5px] text-muted">Hast du eine ältere Auflage? Hier umstellen.</span>
        </div>
      )}

      <div className="mt-4 space-y-2.5">
        {linear ? (
          <div><p className="label-caps text-muted">Duftnoten</p><DiffNotes next={result.heart_notes} before={allBefore} /></div>
        ) : (
          LEVELS.map((l) => (
            <div key={l.key}><p className="label-caps text-muted">{l.label}</p><DiffNotes next={result[l.key] || []} before={before(l.key)} /></div>
          ))
        )}
      </div>
      <p className="mt-3 text-[12px] text-muted"><span className="font-semibold text-ink-900">Fett</span> = neu, <span className="line-through">durchgestrichen</span> = fällt weg.</p>

      {(result.accords?.length > 0 || result.perfumer || result.longevity || result.seasons?.length > 0) && (
        <p className="mt-3 border-t border-hairline pt-3 text-[13.5px] leading-relaxed text-ink-800">
          {result.accords?.length > 0 && <>Duftrichtung: {result.accords.join(" · ")}</>}
          {result.perfumer && <><br />Parfümeur: {result.perfumer}</>}
          {result.rating && <><br />Bewertung: {num(result.rating)} von 10{result.rating_count ? ` (${num(result.rating_count, 0)})` : ""}</>}
          {(result.longevity || result.sillage) && <><br />Haltbarkeit: {String(result.longevity || "–").replace(/\s*\(.*\)$/, "")} · Sillage: {result.sillage || "–"}</>}
          {result.seasons?.length > 0 && <><br />Jahreszeiten laut Rezensionen: {result.seasons.join(", ")}</>}
        </p>
      )}

      <div className="mt-4 flex items-center gap-2">
        <button onClick={onDismiss} className="h-11 rounded-full px-4 text-[14px] font-medium text-ink-700 hover:bg-linen">Verwerfen</button>
        <button onClick={onApply} disabled={saving || busy} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-ink-900 text-[14px] font-medium text-paper disabled:opacity-60">
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Übernehmen
        </button>
      </div>
    </motion.div>
  );
}

/** Alles zusammen für die Duft-Seite. */
export default function FragranceNotes({ fragrance, onUpdated }) {
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function lookup(year = null) {
    setBusy(true);
    setError("");
    try {
      setResult(await api.lookupFragranceNotes(fragrance.id, year));
    } catch (e) {
      setError(e.message || "Das Nachschlagen hat nicht geklappt.");
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!result?.found) return;
    setSaving(true);
    setError("");
    try {
      const patch = {
        top_notes: result.top_notes, heart_notes: result.heart_notes, base_notes: result.base_notes,
        notes_layout: result.notes_layout, accords: result.accords, rating: result.rating, rating_count: result.rating_count,
        production: result.production, notes_source: result.source, notes_source_url: result.source_url,
        notes_verified: result.source_verified ? 1 : 0, versions: result.versions?.length ? result.versions : fragrance.versions || [],
        community: result.community || {},
      };
      for (const key of ["longevity", "sillage", "seasons", "occasions", "time_of_day"]) {
        const v = result[key];
        if (Array.isArray(v) ? v.length : v) patch[key] = v;
      }
      if (result.perfumer) patch.perfumer = result.perfumer;
      if (result.year) patch.year = result.year;
      onUpdated(await api.updateFragrance(fragrance.id, patch));
      setResult(null);
    } catch (e) {
      setError(e.message || "Übernehmen hat nicht geklappt.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <Character fragrance={fragrance} />
      <Pyramid fragrance={fragrance} />
      <SourceLine fragrance={fragrance} onLookup={() => lookup(fragrance.versions?.length ? fragrance.year : null)} busy={busy} />
      {fragrance.versions?.length > 1 && !result && (
        <div className="flex justify-center">
          <VersionPicker versions={fragrance.versions} year={fragrance.year} onPick={(y) => lookup(y)} />
        </div>
      )}
      <AnimatePresence>
        {busy && !result && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="py-2">
            <div className="relative mx-auto h-px w-40 overflow-hidden bg-hairline">
              <motion.span className="absolute inset-y-0 w-1/3 bg-ink-900" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.3, ease: "easeInOut" }} />
            </div>
            <p className="mt-2 text-center font-display text-[16px] italic text-ink-700">Vesti schlägt auf Parfumo nach …</p>
          </motion.div>
        )}
      </AnimatePresence>
      {error && <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}
      {result && (
        <Proposal fragrance={fragrance} result={result} busy={busy} saving={saving} onVersion={(y) => lookup(y)} onApply={apply} onDismiss={() => setResult(null)} />
      )}
    </div>
  );
}
