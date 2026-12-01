import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Minus, Sparkles } from "lucide-react";
import ScoreRing from "./ScoreRing";

// Bausteine des Stilberichts: wenige Zahlen groß, dazu Sätze und ruhige Grafiken statt Balkenwände.
// Zahlen bleiben in Inter (gut lesbar), Überschriften und Sätze in der Serifenschrift.

const num = (value, digits = 0) => (value == null ? "–" : Number(value).toLocaleString("de-DE", { maximumFractionDigits: digits }));
const cap = (text) => (text ? String(text).charAt(0).toUpperCase() + String(text).slice(1) : text);
const reveal = { initial: { opacity: 0, y: 12 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-40px" }, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } };

/** Ein Kapitel des Berichts: Überschrift in Serif, darunter ein kurzer Satz. */
export function ReportSection({ title, note, children }) {
  return (
    <motion.section {...reveal} className="border-t border-hairline pt-6">
      <h3 className="font-display text-[26px] font-semibold leading-tight text-ink-900">{title}</h3>
      {note && <p className="mt-1 font-display text-[17px] italic leading-snug text-ink-700">{note}</p>}
      <div className="mt-4">{children}</div>
    </motion.section>
  );
}

/** Die wichtigsten Zahlen in einer Zeile. */
export function KeyFigures({ items }) {
  const shown = items.filter(Boolean);
  return (
    <div className="grid divide-x divide-hairline border-t border-hairline" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
      {shown.map((item, i) => (
        <motion.div key={item.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08, duration: 0.45 }} className="px-3 py-4 text-center first:pl-0 last:pr-0">
          <p className="whitespace-nowrap text-[28px] font-semibold leading-none tabular-nums text-ink-900">{item.value}{item.unit && <span className="ml-1 text-[15px] font-medium text-ink-700">{item.unit}</span>}</p>
          <p className="label-caps mt-2 text-muted">{item.label}</p>
          {item.sub && <p className="mt-0.5 text-[11.5px] text-muted/80">{item.sub}</p>}
        </motion.div>
      ))}
    </div>
  );
}

/** Auffälligkeiten als nummerierte Sätze. */
export function Findings({ items }) {
  if (!items?.length) return null;
  return (
    <ol className="space-y-4">
      {items.map((text, i) => (
        <motion.li key={text} initial={{ opacity: 0, x: -8 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.07 }} className="flex gap-4">
          <span className="w-6 flex-shrink-0 pt-1 text-[12px] font-semibold tabular-nums text-muted">{String(i + 1).padStart(2, "0")}</span>
          <span className="font-display text-[19px] leading-snug text-ink-900">{text}</span>
        </motion.li>
      ))}
    </ol>
  );
}

/** Die Farben als Stoffmuster: jedes Feld so breit wie sein Anteil. */
export function SwatchBook({ colors }) {
  if (!colors?.length) return null;
  return (
    <div>
      <div className="flex h-24 gap-1 overflow-hidden rounded-[18px]">
        {colors.map((c, i) => (
          <motion.div
            key={c.label}
            title={`${c.label} ${c.share} %`}
            initial={{ scaleY: 0 }}
            whileInView={{ scaleY: 1 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.05, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="relative origin-bottom border border-ink-900/5"
            style={{ flexGrow: Math.max(c.share, 3), flexBasis: 0, background: c.hex }}
          >
            {/* feine Stoffstruktur */}
            <span className="absolute inset-0 opacity-[0.08]" style={{ backgroundImage: "repeating-linear-gradient(45deg, #000 0 1px, transparent 1px 4px)" }} />
          </motion.div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
        {colors.map((c) => (
          <div key={c.label} className="flex items-center gap-2 text-[14px]">
            <span className="h-3.5 w-3.5 flex-shrink-0 rounded-[4px] border border-ink-900/10" style={{ background: c.hex }} />
            <span className="min-w-0 flex-1 truncate text-ink-800">{c.label}</span>
            <span className="tabular-nums text-muted">{c.share} %</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const SHADES = ["#1c1916", "#4a443d", "#837a6f", "#b8ada0", "#ddd5ca", "#efe9df"];

/** Anteile als ein einziger Balken mit Legende (z. B. Oberteil, Unterteil, Schuhe). */
export function ProportionBar({ data }) {
  if (!data?.length) return null;
  return (
    <div>
      <div className="flex h-3 gap-[3px] overflow-hidden rounded-full">
        {data.map((d, i) => (
          <motion.span
            key={d.label}
            initial={{ scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.06, duration: 0.5 }}
            className="origin-left"
            style={{ flexGrow: Math.max(d.share, 1.5), flexBasis: 0, background: SHADES[i % SHADES.length] }}
          />
        ))}
      </div>
      <div className="mt-4 space-y-2">
        {data.map((d, i) => (
          <div key={d.label} className="flex items-center gap-2.5 text-[14.5px]">
            <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: SHADES[i % SHADES.length] }} />
            <span className="flex-1 text-ink-800">{d.label}</span>
            <span className="tabular-nums text-ink-900">{num(d.count)}</span>
            <span className="w-11 text-right tabular-nums text-muted">{d.share} %</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Die vier Jahreszeiten als schlanke Säulen. */
export function SeasonColumns({ seasons, total, unit = "Teile" }) {
  const order = ["Frühling", "Sommer", "Herbst", "Winter"];
  const rows = order.map((label) => seasons?.find((s) => s.label === label) || { label, count: 0 });
  return (
    <div className="grid grid-cols-4 gap-4">
      {rows.map((s, i) => {
        const pct = total ? Math.min(100, Math.round((s.count / total) * 100)) : 0;
        return (
          <div key={s.label} className="flex flex-col items-center">
            <span className="text-[15px] font-semibold tabular-nums text-ink-900">{pct} %</span>
            <div className="relative mt-2 h-28 w-3 overflow-hidden rounded-full bg-linen">
              <motion.span
                className="absolute inset-x-0 bottom-0 rounded-full bg-ink-900"
                initial={{ height: 0 }}
                whileInView={{ height: `${pct}%` }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <span className="mt-2 font-display text-[17px] text-ink-900">{s.label}</span>
            <span className="text-[12px] tabular-nums text-muted">{num(s.count)} {unit}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Rangliste: die ersten fünf, der Rest auf Wunsch. */
export function RankedList({ data, limit = 5, unit = "" }) {
  const [all, setAll] = useState(false);
  if (!data?.length) return <p className="text-[14px] text-muted">Noch nichts erfasst.</p>;
  const peak = Math.max(...data.map((d) => d.count), 1);
  const shown = all ? data : data.slice(0, limit);
  return (
    <div>
      <ul className="space-y-3">
        {shown.map((d, i) => (
          <li key={d.label}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[15px] text-ink-900">{cap(d.label)}</span>
              <span className="flex flex-shrink-0 text-[13px] tabular-nums text-muted"><span className="min-w-[2rem] text-right">{num(d.count)}{unit}</span>{d.share != null && <span className="w-12 text-right">{d.share} %</span>}</span>
            </div>
            <div className="mt-1.5 h-px bg-hairline">
              <motion.div
                className="h-[2px] -translate-y-[0.5px] bg-ink-900"
                initial={{ width: 0 }}
                whileInView={{ width: `${(d.count / peak) * 100}%` }}
                viewport={{ once: true }}
                transition={{ delay: Math.min(i, 6) * 0.04, duration: 0.6 }}
              />
            </div>
          </li>
        ))}
      </ul>
      {data.length > limit && (
        <button onClick={() => setAll(!all)} className="mt-3 text-[13px] font-medium text-ink-900 underline decoration-hairline underline-offset-4">
          {all ? "Weniger zeigen" : `Alle ${data.length} zeigen`}
        </button>
      )}
    </div>
  );
}

/** Zwei Ranglisten nebeneinander (auf schmalen Bildschirmen untereinander). */
export function RankedPair({ left, right }) {
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      {[left, right].filter(Boolean).map((part) => (
        <div key={part.title}>
          <p className="label-caps mb-3 text-muted">{part.title}</p>
          <RankedList data={part.data} />
        </div>
      ))}
    </div>
  );
}

/** Wörter, je häufiger desto größer – z. B. die Duftnoten. */
export function WordCloud({ words, max = 24 }) {
  if (!words?.length) return null;
  const top = words.slice(0, max);
  const peak = Math.max(...top.map((w) => w.count), 1);
  return (
    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5 leading-tight">
      {top.map((w, i) => {
        const weight = w.count / peak;
        return (
          <motion.span
            key={w.label}
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.03 }}
            className="font-display text-ink-900"
            style={{ fontSize: `${15 + weight * 17}px`, opacity: 0.45 + weight * 0.55, fontWeight: weight > 0.6 ? 600 : 500 }}
          >
            {w.label}
          </motion.span>
        );
      })}
    </p>
  );
}

/** Zeilen mit Name und Status (Service fällig, fast leer, …). */
export function StatusRows({ rows }) {
  if (!rows?.length) return null;
  return (
    <ul className="divide-y divide-hairline border-y border-hairline">
      {rows.map((r) => (
        <li key={r.key} className="flex items-baseline justify-between gap-3 py-3">
          <span className="min-w-0">
            <span className="block truncate text-[15px] text-ink-900">{r.title}</span>
            {r.sub && <span className="block truncate text-[12.5px] text-muted">{r.sub}</span>}
          </span>
          <span className={`flex-shrink-0 text-[13px] tabular-nums ${r.alert ? "font-medium text-clay-600" : "text-muted"}`}>{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Das Urteil des Stylisten (KI-Einschätzung), auf Wunsch geladen. */
export function StylistVerdict({ loader, profileField, button, loadingLabel, subject }) {
  const [verdict, setVerdict] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setBusy(true);
    setError("");
    try {
      setVerdict(await loader());
    } catch (e) {
      setError(e.message || "Die Einschätzung hat gerade nicht geklappt.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.section {...reveal} className="rounded-[24px] bg-ink-900 p-6 text-paper">
      <p className="label-caps text-paper/55">Urteil des Stylisten</p>
      <AnimatePresence mode="wait">
        {!verdict ? (
          <motion.div key="ask" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <h3 className="mt-1 font-display text-[26px] font-semibold leading-tight">Wie steht es um {subject}?</h3>
            <p className="mt-1 text-[13.5px] leading-snug text-paper/65">Eine ehrliche Einschätzung mit Stärken, Schwächen und den nächsten Schritten.</p>
            {error && <p className="mt-3 text-[13px] text-[#f2b8a2]">{error}</p>}
            <button onClick={load} disabled={busy} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-paper text-[15px] font-medium text-ink-900 disabled:opacity-70">
              {busy ? <><Loader2 size={17} className="animate-spin" />{loadingLabel}</> : <><Sparkles size={17} />{button}</>}
            </button>
          </motion.div>
        ) : (
          <motion.div key="verdict" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-3">
            <div className="flex items-center gap-4">
              <span className="rounded-full bg-paper p-1"><ScoreRing score={verdict.score ?? 0} size={58} /></span>
              <div className="min-w-0">
                <p className="font-display text-[23px] font-semibold leading-tight">{verdict.headline}</p>
                {verdict[profileField] && <p className="mt-1 text-[13px] text-paper/65">{verdict[profileField]}</p>}
              </div>
            </div>
            {verdict.summary && <p className="mt-5 font-display text-[18px] italic leading-snug text-paper/85">{verdict.summary}</p>}
            {[
              ["Stärken", verdict.strengths, Check],
              ["Schwächen", verdict.weaknesses, Minus],
            ].map(([title, list, Icon]) => list?.length > 0 && (
              <div key={title} className="mt-5">
                <p className="label-caps mb-2 text-paper/55">{title}</p>
                <ul className="space-y-2">
                  {list.map((s) => <li key={s} className="flex gap-2.5 text-[14.5px] leading-relaxed text-paper/90"><Icon size={15} className="mt-1 flex-shrink-0 text-paper/60" />{s}</li>)}
                </ul>
              </div>
            ))}
            {verdict.next_steps?.length > 0 && (
              <div className="mt-5">
                <p className="label-caps mb-2 text-paper/55">Nächste Schritte</p>
                <ol className="space-y-2">
                  {verdict.next_steps.map((s, i) => (
                    <li key={s} className="flex gap-3 text-[14.5px] leading-relaxed text-paper/90">
                      <span className="w-5 flex-shrink-0 pt-0.5 text-[12px] font-semibold tabular-nums text-paper/55">{String(i + 1).padStart(2, "0")}</span>{s}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <button onClick={load} disabled={busy} className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-paper/30 text-[14px] font-medium text-paper disabled:opacity-60">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Neu beurteilen
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

export { num, cap };
