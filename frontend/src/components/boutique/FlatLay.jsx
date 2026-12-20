import { motion } from "framer-motion";
import { isStudio, pickThumb } from "./GarmentCard";

// Welche Teile im Flat-Lay vorne liegen: die oberste Schicht zuerst, Kleinteile zuletzt.
const LAYER_ORDER = ["Jacken & Mäntel", "Anzüge & Sets", "Pullover & Hoodies", "Oberteile", "Röcke & Kleider", "Hosen", "Schuhe", "Gürtel, Mützen & Schals"];

// Kacheln im 6×2-Raster, je nach Anzahl: das erste Teil bekommt den großen Platz.
const LAYOUTS = {
  1: ["col-span-6 row-span-2"],
  2: ["col-span-3 row-span-2", "col-span-3 row-span-2"],
  3: ["col-span-4 row-span-2", "col-span-2", "col-span-2"],
  4: ["col-span-3", "col-span-3", "col-span-3", "col-span-3"],
  5: ["col-span-2 row-span-2", "col-span-2", "col-span-2", "col-span-2", "col-span-2"],
  6: ["col-span-2", "col-span-2", "col-span-2", "col-span-2", "col-span-2", "col-span-2"],
};
const MAX_TILES = 6;

/** Sorts outfit pieces so the outermost layer leads (needs the category groups from /api/meta). */
export function layerSort(pieces, categoryGroups = []) {
  const groupOf = {};
  for (const g of categoryGroups) for (const c of g.items) groupOf[c] = g.group;
  const rank = (piece) => {
    const index = LAYER_ORDER.indexOf(groupOf[piece.category]);
    return index < 0 ? LAYER_ORDER.length : index;
  };
  return [...pieces].sort((a, b) => rank(a) - rank(b));
}

/**
 * An outfit laid out like a flat lay: the pieces' studio pictures arranged on linen, the outermost
 * layer large. Every picture is shown whole. Pieces beyond six collapse into "+n".
 */
export default function FlatLay({ pieces, useAiImages = true, className = "", empty = null, animate = false, onPieceClick }) {
  if (!pieces.length) return empty;
  const shown = pieces.slice(0, MAX_TILES);
  const hidden = pieces.length - shown.length;
  const layout = LAYOUTS[shown.length];

  return (
    <div className={`grid aspect-[4/3] grid-cols-6 grid-rows-2 gap-1.5 rounded-[24px] bg-[#e9e6df] p-1.5 ${className}`}>
      {shown.map((piece, index) => (
        <motion.div
          key={piece.id}
          onClick={onPieceClick ? (e) => { e.stopPropagation(); onPieceClick(piece); } : undefined}
          role={onPieceClick ? "button" : undefined}
          aria-label={onPieceClick ? piece.name : undefined}
          layout={animate}
          initial={animate ? { opacity: 0, scale: 0.92 } : false}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className={`relative min-h-0 overflow-hidden rounded-[18px] ${isStudio(pickThumb(piece, useAiImages)) ? "" : "bg-[#f4f2ee]"} ${onPieceClick ? "cursor-pointer transition hover:brightness-[0.97]" : ""} ${layout[index]}`}
        >
          <img src={pickThumb(piece, useAiImages)} alt={piece.name || ""} draggable={false} className="h-full w-full object-contain p-1.5" />
          {hidden > 0 && index === shown.length - 1 && (
            <span className="absolute inset-0 flex items-center justify-center bg-ink-900/45 text-[15px] font-medium text-paper">+{hidden}</span>
          )}
        </motion.div>
      ))}
    </div>
  );
}
