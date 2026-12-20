import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ChartPie, Droplets, Gem, Watch } from "lucide-react";
import { api } from "../api";
import DepartmentTabs from "./boutique/DepartmentTabs";
import { useLayer } from "./layers";
import {
  Findings, KeyFigures, ProportionBar, RankedList, RankedPair, ReportSection,
  SeasonColumns, StatusRows, StylistVerdict, SwatchBook, WordCloud, num,
} from "./boutique/Report";

// Die Analyse als Stilbericht: oben die drei wichtigsten Zahlen, dann was auffällt, dann
// Kapitel mit je einem Satz und einer ruhigen Grafik. Am Ende das Urteil des Stylisten.

function money(value, currency = "EUR") {
  if (value === null || value === undefined) return "–";
  try {
    return new Intl.NumberFormat("de-DE", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}

function formatDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  } catch {
    return "";
  }
}

/** "A, B und C" */
function joinAnd(list) {
  if (!list?.length) return "";
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(", ")} und ${list[list.length - 1]}`;
}

function useStats(loader) {
  const [state, setState] = useState({ stats: null, loading: true, error: "" });
  useEffect(() => {
    let alive = true;
    loader()
      .then((stats) => alive && setState({ stats, loading: false, error: "" }))
      .catch((e) => alive && setState({ stats: null, loading: false, error: e.message || "Die Auswertung konnte nicht geladen werden." }));
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

function Loading() {
  return (
    <div className="py-24">
      <div className="relative mx-auto h-px w-40 overflow-hidden bg-hairline">
        <motion.span className="absolute inset-y-0 w-1/3 bg-ink-900" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }} />
      </div>
      <p className="mt-4 text-center font-display text-[18px] italic text-ink-700">Der Bericht wird geschrieben …</p>
    </div>
  );
}

function Empty({ icon: Icon, title, text }) {
  return (
    <div className="py-20 text-center">
      <Icon size={30} strokeWidth={1.3} className="mx-auto text-muted" />
      <h3 className="mt-4 font-display text-[26px] font-semibold text-ink-900">{title}</h3>
      <p className="mx-auto mt-1 max-w-xs text-[14px] leading-relaxed text-muted">{text}</p>
    </div>
  );
}

function ErrorNote({ text }) {
  return <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">{text}</p>;
}

function Report({ children }) {
  return <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-9 pb-6">{children}</motion.div>;
}

// ══════════════════════════════════════════════════════════════
//  Kleidung
// ══════════════════════════════════════════════════════════════

/** Ein Satz dazu, wie die Rollen zueinander stehen – meist fehlt es bei den Schuhen. */
function roleNote(slots) {
  const get = (label) => slots?.find((s) => s.label === label)?.count || 0;
  const tops = get("Oberteil");
  const bottoms = get("Unterteil");
  const shoes = get("Schuhe");
  if (!tops) return null;
  if (shoes && shoes * 6 <= tops) return `Nur ${shoes} Paar Schuhe für ${tops} Oberteile – hier entscheidet sich, wie viele Looks wirklich gehen.`;
  if (bottoms && bottoms * 4 <= tops) return `${tops} Oberteile, aber nur ${bottoms} Unterteile – ein paar Hosen mehr vervielfachen die Looks.`;
  return "Oberteile, Unterteile und Schuhe stehen in einem guten Verhältnis.";
}

function seasonNote(seasons, total) {
  if (!seasons?.length || !total) return null;
  const sorted = [...seasons].sort((a, b) => a.count - b.count);
  const weakest = sorted[0];
  const strongest = sorted[sorted.length - 1];
  if (strongest.count - weakest.count < total * 0.1) return "Du bist das ganze Jahr über gleich gut ausgestattet.";
  return `Am stärksten im ${strongest.label}, am dünnsten im ${weakest.label}.`;
}

function WardrobeReport() {
  const { stats, loading, error } = useStats(api.getStats);
  if (loading) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (stats?.empty) return <Empty icon={ChartPie} title="Noch keine Daten" text="Sobald du Kleidungsstücke erfasst hast, steht hier der Bericht zu deiner Garderobe." />;

  const findings = [
    ...(stats.gaps || []),
    ...(stats.duplicates || []).filter((d) => d.count >= 4).slice(0, 3).map((d) => `${d.category} in ${d.color}: ${d.count} Stück – davon hast du auffällig viel.`),
    ...(stats.recent_30d > 0 ? [`${stats.recent_30d} ${stats.recent_30d === 1 ? "neues Teil" : "neue Teile"} in den letzten 30 Tagen.`] : []),
  ];

  return (
    <Report>
      <KeyFigures
        items={[
          { label: "Teile", value: num(stats.total_pieces), sub: `${num(stats.total_entries)} Einträge` },
          { label: "Looks", value: num(stats.combinations), sub: "kombinierbar" },
          { label: "Vollständig", value: num(stats.completeness), unit: "%", sub: "der Angaben" },
        ]}
      />

      {findings.length > 0 && (
        <ReportSection title="Das fällt auf">
          <Findings items={findings} />
        </ReportSection>
      )}

      <ReportSection title="Deine Farben" note={`${stats.neutral_share} % deiner Teile sind neutral.`}>
        <SwatchBook colors={stats.colors} />
      </ReportSection>

      <ReportSection title="Wofür du gerüstet bist" note={roleNote(stats.slots)}>
        <ProportionBar data={stats.slots} />
      </ReportSection>

      <ReportSection title="Durchs Jahr" note={seasonNote(stats.seasons, stats.total_pieces)}>
        <SeasonColumns seasons={stats.seasons} total={stats.total_pieces} />
      </ReportSection>

      <ReportSection title="Was im Schrank hängt" note={`${num(stats.diversity?.categories)} verschiedene Kategorien.`}>
        <RankedList data={stats.categories} />
      </ReportSection>

      <ReportSection title="Stil und Anlass">
        <RankedPair left={{ title: "Stile", data: stats.styles }} right={{ title: "Anlässe", data: stats.occasions }} />
      </ReportSection>

      <ReportSection title="Stoffe und Marken">
        <RankedPair left={{ title: "Materialien", data: stats.materials }} right={{ title: "Marken", data: stats.brands }} />
      </ReportSection>

      <StylistVerdict
        subject="deine Garderobe"
        button="Garderobe beurteilen"
        loadingLabel="Der Stylist sieht sich alles an …"
        loader={() => api.getInsights()}
        profileField="style_profile"
      />
    </Report>
  );
}

// ══════════════════════════════════════════════════════════════
//  Uhren
// ══════════════════════════════════════════════════════════════

function WatchReport() {
  const { stats, loading, error } = useStats(api.getWatchStats);
  if (loading) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (stats?.empty) return <Empty icon={Watch} title="Noch keine Uhren" text="Sobald du Uhren erfasst hast, stehen hier Stil, Sammlungswert und fällige Services." />;

  const hasValue = stats.total_value !== null && stats.total_value !== undefined;
  const findings = [...(stats.wrist_advice ? [stats.wrist_advice] : []), ...(stats.gaps || [])];
  const service = (stats.service_soon || []).map((s) => ({
    key: `s${s.id}`,
    title: s.name,
    value: `${s.overdue ? "überfällig seit" : "fällig"} ${formatDate(s.due_date)}`,
    alert: s.overdue,
  }));
  const warranty = (stats.warranty_active || []).map((w) => ({ key: `w${w.id}`, title: w.name, value: `bis ${formatDate(w.until)}` }));

  return (
    <Report>
      <KeyFigures
        items={[
          { label: "Uhren", value: num(stats.total), sub: `${num(stats.diversity?.brands)} Marken` },
          { label: "Ø Gehäuse", value: stats.avg_diameter ? num(stats.avg_diameter, 1) : "–", unit: stats.avg_diameter ? "mm" : null, sub: stats.smallest_diameter && stats.largest_diameter ? `${num(stats.smallest_diameter)}–${num(stats.largest_diameter)} mm` : null },
          hasValue
            ? { label: "Wert", value: money(stats.total_value), sub: stats.value_change != null ? `${stats.value_change >= 0 ? "+" : ""}${money(stats.value_change)} zum Kauf` : null }
            : { label: "Stile", value: num(stats.diversity?.styles) },
        ]}
      />

      {findings.length > 0 && (
        <ReportSection title="Das fällt auf">
          <Findings items={findings} />
        </ReportSection>
      )}

      {service.length > 0 && (
        <ReportSection title="Service" note="Fällig oder in den nächsten sechs Monaten.">
          <StatusRows rows={service} />
        </ReportSection>
      )}

      {warranty.length > 0 && (
        <ReportSection title="Garantie läuft noch">
          <StatusRows rows={warranty} />
        </ReportSection>
      )}

      <ReportSection title="Für welche Gelegenheit">
        <RankedPair left={{ title: "Uhrentypen", data: stats.styles }} right={{ title: "Anlässe", data: stats.occasions }} />
      </ReportSection>

      <ReportSection title="Marken und Werke">
        <RankedPair left={{ title: "Marken", data: stats.brands }} right={{ title: "Werke", data: stats.movements }} />
      </ReportSection>

      <ReportSection title="Gehäuse und Band">
        <RankedPair left={{ title: "Gehäuse", data: stats.case_materials }} right={{ title: "Armbänder", data: stats.band_materials }} />
      </ReportSection>

      {stats.complications?.length > 0 && (
        <ReportSection title="Was deine Uhren können">
          <RankedList data={stats.complications} />
        </ReportSection>
      )}

      <StylistVerdict
        subject="deine Uhren"
        button="Sammlung beurteilen"
        loadingLabel="Der Uhrmacher sieht sich alles an …"
        loader={() => api.getWatchInsights()}
        profileField="collection_profile"
      />
    </Report>
  );
}

// ══════════════════════════════════════════════════════════════
//  Düfte
// ══════════════════════════════════════════════════════════════

function FragranceReport() {
  const { stats, loading, error } = useStats(api.getFragranceStats);
  if (loading) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (stats?.empty) return <Empty icon={Droplets} title="Noch keine Düfte" text="Sobald du Düfte erfasst hast, stehen hier dein Duftprofil, die Jahreszeiten und was bald nachgekauft werden will." />;

  const lowStock = (stats.low_stock || []).map((f) => ({ key: `l${f.id}`, title: f.name, sub: f.brand, value: `${f.fill_level} % übrig`, alert: true }));
  const expiring = (stats.expiring || []).map((f) => ({
    key: `e${f.id}`,
    title: f.name,
    value: `${f.expired ? "überschritten seit" : "bis"} ${formatDate(f.expires_at)}`,
    alert: f.expired,
  }));
  const signature = (stats.notes || []).slice(0, 2).map((n) => n.label);
  const base = (stats.base_notes || []).slice(0, 3).map((n) => n.label);

  return (
    <Report>
      <KeyFigures
        items={[
          { label: "Düfte", value: num(stats.total), sub: `${num(stats.total_bottles)} Flakons` },
          { label: "Familien", value: num(stats.diversity?.families), sub: `${num(stats.diversity?.notes)} Noten` },
          stats.total_spend != null
            ? { label: "Investiert", value: money(stats.total_spend), sub: stats.total_ml ? `${num(stats.total_ml)} ml` : null }
            : { label: "Volumen", value: stats.total_ml ? num(stats.total_ml) : "–", unit: stats.total_ml ? "ml" : null },
        ]}
      />

      {stats.gaps?.length > 0 && (
        <ReportSection title="Das fällt auf">
          <Findings items={stats.gaps} />
        </ReportSection>
      )}

      {lowStock.length > 0 && (
        <ReportSection title="Wird knapp" note="Unter 15 Prozent Füllstand.">
          <StatusRows rows={lowStock} />
        </ReportSection>
      )}

      {expiring.length > 0 && (
        <ReportSection title="Haltbarkeit" note="Geöffnete Flakons, die kippen oder bald kippen.">
          <StatusRows rows={expiring} />
        </ReportSection>
      )}

      {stats.notes?.length > 0 && (
        <ReportSection
          title="Deine Noten"
          note={signature.length ? `Deine Handschrift: ${joinAnd(signature)}.${base.length ? ` In der Basis: ${joinAnd(base)}.` : ""}` : null}
        >
          <WordCloud words={stats.notes} />
        </ReportSection>
      )}

      {stats.duplicates?.length > 0 && (
        <ReportSection title="Riecht ähnlich" note="Gleiche Familie, überlappende Basis.">
          <ul className="space-y-4">
            {stats.duplicates.map((d) => (
              <li key={d.family} className="border-l-2 border-ink-900 pl-4">
                <p className="font-display text-[19px] leading-snug text-ink-900">{joinAnd(d.names)}</p>
                <p className="mt-0.5 text-[13.5px] text-muted">
                  {d.count}× {d.family}{d.shared_notes?.length ? `, gemeinsam ${joinAnd(d.shared_notes)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </ReportSection>
      )}

      <ReportSection title="Durchs Jahr" note={seasonNote(stats.seasons, stats.total)}>
        <SeasonColumns seasons={stats.seasons} total={stats.total} unit="Düfte" />
      </ReportSection>

      <ReportSection title="Duftfamilien">
        <RankedList data={stats.families} />
      </ReportSection>

      <ReportSection title="Wann du sie trägst">
        <RankedPair left={{ title: "Anlässe", data: stats.occasions }} right={{ title: "Tageszeiten", data: stats.times }} />
      </ReportSection>

      <ReportSection title="Häuser und Konzentrationen">
        <RankedPair left={{ title: "Häuser", data: stats.brands }} right={{ title: "Konzentrationen", data: stats.concentrations }} />
      </ReportSection>

      <StylistVerdict
        subject="deine Düfte"
        button="Sammlung beurteilen"
        loadingLabel="Der Parfümeur riecht sich durch …"
        loader={() => api.getFragranceInsights()}
        profileField="collection_profile"
      />
    </Report>
  );
}

// ══════════════════════════════════════════════════════════════
//  Accessoires
// ══════════════════════════════════════════════════════════════

function AccessoryReport() {
  const { stats, loading, error } = useStats(api.getAccessoryStats);
  if (loading) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (stats?.empty) return <Empty icon={Gem} title="Noch keine Accessoires" text="Sobald du Schmuck, Taschen oder Brillen erfasst hast, steht hier ihr Bericht." />;

  const groups = stats.groups?.map((g) => ({ ...g, share: g.share ?? Math.round((g.count / (stats.total || 1)) * 100) }));

  return (
    <Report>
      <KeyFigures
        items={[
          { label: "Accessoires", value: num(stats.total) },
          { label: "Marken", value: num(stats.diversity?.brands ?? stats.brands?.length ?? 0) },
        ]}
      />

      {stats.needs_review > 0 && (
        <p className="font-display text-[18px] italic text-ink-700">
          {stats.needs_review} {stats.needs_review === 1 ? "Eintrag wartet" : "Einträge warten"} noch auf die Erfassung.
        </p>
      )}

      {groups?.length > 0 && (
        <ReportSection title="Was du trägst">
          <ProportionBar data={groups} />
        </ReportSection>
      )}

      <ReportSection title="Die häufigsten Arten">
        <RankedList data={stats.types} />
      </ReportSection>

      <ReportSection title="Marken und Materialien">
        <RankedPair left={{ title: "Marken", data: stats.brands }} right={{ title: "Materialien", data: stats.materials }} />
      </ReportSection>

      <ReportSection title="Stil und Anlass">
        <RankedPair left={{ title: "Stile", data: stats.styles }} right={{ title: "Anlässe", data: stats.occasions }} />
      </ReportSection>
    </Report>
  );
}

// ══════════════════════════════════════════════════════════════
//  Seite
// ══════════════════════════════════════════════════════════════

const VIEWS = [
  { id: "wardrobe", label: "Kleidung" },
  { id: "watches", label: "Uhren" },
  { id: "accessories", label: "Accessoires" },
  { id: "fragrances", label: "Düfte" },
];

const SUBTITLE = {
  wardrobe: "Was deine Garderobe über dich erzählt.",
  watches: "Was deine Uhren über dich erzählen.",
  accessories: "Was deine Accessoires über dich erzählen.",
  fragrances: "Was deine Düfte über dich erzählen.",
};

/** Die Analyse als eigene Seite über allem, geöffnet aus dem Konto-Menü (wie „Profil & Maße“). */
export default function AnalyticsPage({ onClose, ...props }) {
  const layerRef = useLayer(true, onClose);
  return (
    <motion.div
      ref={layerRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Analyse"
      className="fixed inset-0 z-50 flex flex-col bg-paper outline-none"
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex-shrink-0 bg-paper/90 backdrop-blur-md" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-2">
          <button onClick={onClose} aria-label="Zurück" className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
            <ArrowLeft size={20} />
          </button>
          <p className="flex-1 text-center font-display text-[19px] font-semibold text-ink-900">Analyse</p>
          <span className="w-11" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-3xl px-5 pb-10 pt-2">
          <Analytics {...props} />
          <div style={{ height: "env(safe-area-inset-bottom)" }} />
        </div>
      </div>
    </motion.div>
  );
}

function Analytics({ hasWatches = false, hasFragrances = false, hasAccessories = false }) {
  const [view, setView] = useState("wardrobe");
  const available = VIEWS.filter(
    (v) =>
      v.id === "wardrobe" ||
      (v.id === "watches" && hasWatches) ||
      (v.id === "accessories" && hasAccessories) ||
      (v.id === "fragrances" && hasFragrances)
  );

  return (
    <div>
      <header className="mb-5">
        <p className="label-caps text-muted">Analyse</p>
        <h2 className="mt-1 font-display text-[34px] font-semibold leading-none text-ink-900">Dein Stilbericht</h2>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={view} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="mt-2 font-display text-[17px] italic text-ink-700">
            {SUBTITLE[view]}
          </motion.p>
        </AnimatePresence>
      </header>

      {available.length > 1 && (
        <div className="mb-6">
          <DepartmentTabs kinds={available} kind={view} setKind={setView} counts={{}} />
        </div>
      )}

      <AnimatePresence mode="wait">
        {view === "wardrobe" && <WardrobeReport key="wardrobe" />}
        {view === "watches" && <WatchReport key="watches" />}
        {view === "accessories" && <AccessoryReport key="accessories" />}
        {view === "fragrances" && <FragranceReport key="fragrances" />}
      </AnimatePresence>
    </div>
  );
}
