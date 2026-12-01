import { useMemo } from "react";
import { motion } from "framer-motion";
import { Droplets, Gem, Watch } from "lucide-react";
import FragranceAdvice from "./FragranceAdvice";
import Shelf from "./boutique/Shelf";
import ImageSourceToggle from "./boutique/ImageSourceToggle";

// ══════════════════════════════════════════════════════════════
//  Sammlungs-Ansicht
// ══════════════════════════════════════════════════════════════

const GROUPERS = {
  watch: {
    key: (w) => w.style || "Ohne Typ",
    order: (meta) => meta?.watches?.styles || [],
    emptyTitle: "Noch keine Uhren erfasst",
    emptyText:
      "Füge deine erste Uhr hinzu. Ein Foto vom Zifferblatt genügt – steht die Referenznummer auf dem Gehäuseboden, erkennt die KI das exakte Modell.",
  },
  accessory: {
    key: (a) => {
      // Nach Gruppe (Schmuck/Taschen/Brillen/Sonstiges) gruppieren
      const type = a.type || "Sonstiges Accessoire";
      const groups = {
        Schmuck: ["Ring","Ehering","Verlobungsring","Halskette","Kette","Anhänger","Armband","Armreif","Armkette","Ohrringe","Ohrring (einzeln)","Ohrstecker","Creolen","Brosche","Anstecker","Manschettenknöpfe","Krawattennadel","Krawattenklammer","Körperschmuck","Haarschmuck","Haarreif","Haarspange"],
        Taschen: ["Handtasche","Umhängetasche","Schultertasche","Crossbody-Bag","Tote Bag","Clutch","Abendtasche","Minibag","Bucket Bag","Hobo Bag","Shopper","Rucksack","Laptoprucksack","Daypack","Gürteltasche / Fanny Pack","Bauchtasche","Aktentasche","Dokumententasche","Brieftasche","Portemonnaie","Kartenetui","Schlüsseletui","Kulturbeutel","Weekender","Duffle Bag","Sporttasche"],
        Brillen: ["Sonnenbrille","Lesebrille","Computerbrille","Korrektionsbrille","Sportbrille","Skibrille","Pilotenbrille","Aviatorbrille","Retro-Brille","Cat-Eye-Brille","Browline-Brille","Hornbrille","Clubmaster","Wayfarer"],
      };
      for (const [group, types] of Object.entries(groups)) {
        if (types.includes(type)) return group;
      }
      return "Sonstiges";
    },
    order: () => ["Schmuck", "Taschen", "Brillen", "Sonstiges"],
    emptyTitle: "Noch keine Accessoires erfasst",
    emptyText:
      "Füge dein erstes Accessoire hinzu – Schmuck, Tasche oder Brille. Die KI liest Logo und Prägungen und kennt dann oft Marke und Materialien.",
  },
  fragrance: {
    key: (f) => f.family || "Ohne Familie",
    order: (meta) => meta?.fragrances?.families || [],
    emptyTitle: "Noch keine Düfte erfasst",
    emptyText:
      "Füge deinen ersten Duft hinzu. Die KI liest Name und Konzentration vom Flakon und kennt dann meist auch die Duftpyramide.",
  },
};

const EMPTY_ICON = { watch: Watch, accessory: Gem, fragrance: Droplets };
const ALL_TITLE = { watch: "Deine Uhren", accessory: "Deine Accessoires", fragrance: "Deine Düfte" };

export default function CollectionView({
  kind,
  entries,
  meta,
  loading,
  viewMode,
  setViewMode,
  useAiImages,
  setUseAiImages,
  onSelect,
  onSelectId,
  openGroup,
  setOpenGroup,
  searchQuery,
}) {
  const config = GROUPERS[kind];

  const grouped = useMemo(() => {
    const sorted = [...entries].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    );
    const favorites = sorted.filter((e) => e.favorite);
    const rest = sorted.filter((e) => !e.favorite);

    const map = new Map();
    for (const entry of rest) {
      const key = config.key(entry);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(entry);
    }

    // Reihenfolge aus dem Vokabular, alles Unbekannte hinten
    const known = config.order(meta);
    const groups = [
      ...known.filter((k) => map.has(k)).map((k) => ({ group: k, items: map.get(k) })),
      ...[...map.keys()]
        .filter((k) => !known.includes(k))
        .map((k) => ({ group: k, items: map.get(k) })),
    ];

    return { favorites, groups };
  }, [entries, meta, config]);

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <motion.span
          className="block h-px w-16 bg-ink-900"
          animate={{ scaleX: [0, 1, 0] }}
          transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }}
        />
      </div>
    );
  }

  if (!entries.length && !searchQuery) {
    const Icon = EMPTY_ICON[kind];
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="py-20 text-center">
        <Icon size={28} strokeWidth={1.3} className="mx-auto text-muted" />
        <h2 className="mt-4 font-display text-[26px] font-semibold text-ink-900">{config.emptyTitle}</h2>
        <p className="mx-auto mt-2 max-w-xs text-[14px] leading-relaxed text-muted">{config.emptyText}</p>
      </motion.div>
    );
  }

  return (
    <div>
      {!openGroup && !searchQuery && (
        <>
          {kind === "fragrance" && <FragranceAdvice meta={meta} onSelectId={onSelectId} />}
          <ImageSourceToggle useAiImages={useAiImages} setUseAiImages={setUseAiImages} />
        </>
      )}
      <Shelf
        kind={kind}
        allTitle={ALL_TITLE[kind]}
        favorites={grouped.favorites}
        groups={grouped.groups}
        useAiImages={useAiImages}
        viewMode={viewMode}
        setViewMode={setViewMode}
        onSelect={onSelect}
        openGroup={openGroup}
        setOpenGroup={setOpenGroup}
        searchQuery={searchQuery}
      />
    </div>
  );
}
