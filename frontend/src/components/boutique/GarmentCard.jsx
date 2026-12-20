import { motion } from "framer-motion";
import { AlertCircle, ChevronRight, Heart } from "lucide-react";

// Bild je nach Präferenz: inszeniert (Studio) oder eigenes Foto
export function pickThumb(entry, useAiImages) {
  if (useAiImages && entry.has_ai_image) {
    return entry.ai_thumbnail_url || entry.ai_image_url;
  }
  return entry.thumbnail_url || entry.image_url;
}

// Freigestellte Studiobilder stehen frei auf dem Papier; eigene Fotos (mit echtem Hintergrund)
// bekommen weiter eine ruhige Fläche, damit sie nicht als harte Rechtecke dazwischen stehen.
export const isStudio = (url) => typeof url === "string" && /\/ai-(image|thumbnail)(\?|$)/.test(url);
export const imageBox = (url) => (isStudio(url) ? "" : "bg-[#efede8]");

// Konzentrationen so kurz, wie sie auf Etiketten im Handel stehen
const SHORT_CONCENTRATION = {
  "Eau de Cologne": "EdC", "Eau Fraîche": "Eau Fraîche", "Eau de Toilette": "EdT", "Eau de Parfum": "EdP",
  "Eau de Parfum Intense": "EdP Intense", "Parfum / Extrait": "Extrait", "Parfum Öl": "Parfumöl", unbekannt: "",
};

// Titel und Etikett-Zeile je Sammlung
export function describe(entry, kind) {
  if (kind === "watch") {
    return {
      title: entry.name || [entry.brand, entry.model].filter(Boolean).join(" ") || "Uhr",
      label: [entry.brand, entry.case_diameter ? `${String(entry.case_diameter).replace(".", ",")} mm` : ""],
    };
  }
  if (kind === "accessory") {
    return {
      title: entry.name || [entry.brand, entry.type].filter(Boolean).join(" ") || "Accessoire",
      label: [entry.brand, entry.type],
    };
  }
  if (kind === "fragrance") {
    const concentration = SHORT_CONCENTRATION[entry.concentration] ?? entry.concentration;
    return { title: entry.name || "Duft", label: [entry.brand, concentration] };
  }
  return { title: entry.name || entry.category, label: [entry.brand, entry.color] };
}

// Hinweise, die man schon auf der Karte sehen soll
function alertFor(entry, kind) {
  if (entry.needs_review) return "Daten fehlen";
  if (kind === "watch" && entry.service_due) return "Service fällig";
  if (kind === "fragrance" && entry.expired) return "Abgelaufen";
  if (kind === "fragrance" && entry.low_stock) return "Fast leer";
  return null;
}

/**
 * Ein Stück aus der Sammlung, wie ein Bügel auf der Stange: Hochformat-Bild,
 * darunter der Name in der Serifenschrift und Marke/Detail wie auf einem Etikett.
 * `variant`: "rail" (feste Breite für die Kleiderstange), "grid" oder "list".
 */
export default function GarmentCard({ entry, kind = "clothing", useAiImages, onSelect, variant = "grid", index = 0 }) {
  const thumb = pickThumb(entry, useAiImages);
  const { title, label } = describe(entry, kind);
  const labelText = label.filter(Boolean).join(" · ");
  const alert = alertFor(entry, kind);
  const quantity = entry.quantity || 1;

  if (variant === "list") {
    return (
      <motion.button
        layout
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: Math.min(index, 12) * 0.025 }}
        whileTap={{ scale: 0.985 }}
        onClick={() => onSelect(entry)}
        className="group flex w-full items-center gap-4 py-3 text-left"
      >
        <div className={`relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-xl ${imageBox(thumb)}`}>
          <img src={thumb} alt="" loading="lazy" draggable={false} className="h-full w-full object-contain" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[19px] font-semibold leading-tight text-ink-900 line-clamp-2">{title}</p>
          {labelText && <p className="label-caps mt-1 truncate text-muted">{labelText}</p>}
          {alert && <p className="mt-1 flex items-center gap-1 text-[12px] text-clay-600"><AlertCircle size={12} />{alert}</p>}
        </div>
        {entry.favorite ? <Heart size={15} className="flex-shrink-0 fill-ink-900 text-ink-900" /> : null}
        {quantity > 1 && <span className="flex-shrink-0 text-[12px] tabular-nums text-muted">{quantity} Stk.</span>}
        <ChevronRight size={16} className="flex-shrink-0 text-ink-700/25" />
      </motion.button>
    );
  }

  return (
    <motion.button
      layout={variant === "grid"}
      initial={{ opacity: 0, x: variant === "rail" ? 18 : 0, y: variant === "rail" ? 0 : 8 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.045, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      whileTap={{ scale: 0.97 }}
      onClick={() => onSelect(entry)}
      className={`group text-left ${variant === "rail" ? "w-[42vw] max-w-[190px] flex-shrink-0" : "w-full"}`}
    >
      {/* Quadratisch wie die Studiobilder, das Bild immer ganz – nichts wird abgeschnitten. */}
      <div className={`relative aspect-square overflow-hidden rounded-[18px] ${imageBox(thumb)}`}>
        <img
          src={thumb}
          alt={title}
          loading="lazy"
          draggable={false}
          className="h-full w-full object-contain transition duration-500 group-hover:scale-[1.03]"
        />
        {entry.favorite ? (
          <span className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-paper/85 backdrop-blur-sm">
            <Heart size={13} className="fill-ink-900 text-ink-900" />
          </span>
        ) : null}
        {quantity > 1 && (
          <span className="absolute bottom-2.5 left-2.5 rounded-full bg-paper/85 px-2 py-0.5 text-[11px] font-medium tabular-nums text-ink-900 backdrop-blur-sm">
            {quantity} Stück
          </span>
        )}
      </div>
      <p className="mt-2.5 font-display text-[18px] font-semibold leading-[1.15] text-ink-900 line-clamp-2">{title}</p>
      {labelText && <p className="label-caps mt-1 truncate text-muted">{labelText}</p>}
      {alert && <p className="mt-1 flex items-center gap-1 text-[12px] text-clay-600"><AlertCircle size={12} />{alert}</p>}
    </motion.button>
  );
}
