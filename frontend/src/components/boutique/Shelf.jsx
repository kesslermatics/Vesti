import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, LayoutGrid, List, Search } from "lucide-react";
import GarmentCard from "./GarmentCard";

/** A section title in the display type, with its count and the way to the whole group. */
function SectionTitle({ title, count, onAll }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="min-w-0 font-display text-[26px] font-semibold leading-[1.05] text-ink-900">
        {title}
        <span className="ml-2 align-top font-sans text-[12px] font-medium tabular-nums text-muted">{count}</span>
      </h2>
      {onAll && (
        <button onClick={onAll} className="hit flex flex-shrink-0 items-center gap-1 whitespace-nowrap pb-0.5 text-[12.5px] font-medium text-ink-700 hover:text-ink-900">
          Alle ansehen <ArrowRight size={14} />
        </button>
      )}
    </div>
  );
}

/**
 * Horizontal scrolling for a rail that also works with a mouse: drag to scroll (a drag never
 * opens a card), and it reports whether there is more to either side for the arrow buttons.
 */
function useRailScroll() {
  const ref = useRef(null);
  const drag = useRef(null);
  const glide = useRef(0);
  const dragged = useRef(false);
  const [edges, setEdges] = useState({ start: true, end: true });

  const update = () => {
    const el = ref.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  };
  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      cancelAnimationFrame(glide.current);
    };
  }, []);

  // After letting go the rail keeps its momentum and slows down, like a flick on a phone.
  const coast = (velocity) => {
    const el = ref.current;
    let v = velocity; // px per ms
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(32, now - last);
      last = now;
      el.scrollLeft -= v * dt;
      v *= Math.pow(0.94, dt / 16);
      if (Math.abs(v) > 0.02) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  };

  const handlers = {
    onScroll: update,
    onPointerDown: (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      cancelAnimationFrame(glide.current);
      drag.current = { x: event.clientX, left: ref.current.scrollLeft, moved: false, id: event.pointerId, samples: [{ x: event.clientX, t: performance.now() }] };
      dragged.current = false;
    },
    onPointerMove: (event) => {
      const d = drag.current;
      if (!d) return;
      const dx = event.clientX - d.x;
      if (!d.moved && Math.abs(dx) < 5) return;
      if (!d.moved) {
        d.moved = true;
        ref.current.setPointerCapture(d.id);
        ref.current.style.cursor = "grabbing";
      }
      ref.current.scrollLeft = d.left - dx;
      d.samples.push({ x: event.clientX, t: performance.now() });
      if (d.samples.length > 6) d.samples.shift();
    },
    onPointerUp: () => {
      const d = drag.current;
      drag.current = null;
      if (!d?.moved) return;
      dragged.current = true;
      ref.current.style.cursor = "";
      const first = d.samples[0];
      const last = d.samples[d.samples.length - 1];
      const dt = last.t - first.t;
      if (dt > 0 && performance.now() - last.t < 80) coast((last.x - first.x) / dt);
    },
    // A drag ends in a click on the card under the mouse: swallow it.
    onClickCapture: (event) => {
      if (!dragged.current) return;
      dragged.current = false;
      event.stopPropagation();
      event.preventDefault();
    },
  };
  const page = (direction) => {
    const el = ref.current;
    cancelAnimationFrame(glide.current);
    el?.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: "smooth" });
  };
  return { ref, handlers, edges, page };
}

function RailArrow({ side, onClick }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      onClick={onClick}
      aria-label={side === "left" ? "Zurückblättern" : "Weiterblättern"}
      className={`absolute top-[calc(min(42vw,190px)/2)] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-paper/95 text-ink-900 shadow-[0_4px_16px_rgba(28,25,22,0.18)] opacity-0 transition group-hover/rail:opacity-100 [@media(hover:hover)]:flex ${side === "left" ? "left-1" : "right-1"}`}
    >
      <Icon size={18} />
    </button>
  );
}

/** One rail of the wardrobe: the pieces of a group side by side, swiped (or dragged) horizontally. */
function Rail({ title, entries, kind, useAiImages, onSelect, onAll }) {
  const count = entries.reduce((sum, e) => sum + (e.quantity || 1), 0);
  const { ref, handlers, edges, page } = useRailScroll();
  return (
    <section>
      <SectionTitle title={title} count={count} onAll={entries.length > 2 ? onAll : undefined} />
      <div className="group/rail relative">
        {!edges.start && <RailArrow side="left" onClick={() => page(-1)} />}
        {!edges.end && <RailArrow side="right" onClick={() => page(1)} />}
        <div ref={ref} {...handlers} className="rail -mx-5 flex gap-3.5 overflow-x-auto px-5 pb-1 select-none">
          {entries.map((entry, index) => (
            <GarmentCard key={entry.id} entry={entry} kind={kind} useAiImages={useAiImages} onSelect={onSelect} variant="rail" index={index} />
          ))}
          <div className="w-1 flex-shrink-0" aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}

function Pieces({ entries, kind, useAiImages, onSelect, viewMode }) {
  if (viewMode === "list") {
    return (
      <div className="divide-y divide-hairline">
        {entries.map((entry, index) => (
          <GarmentCard key={entry.id} entry={entry} kind={kind} useAiImages={useAiImages} onSelect={onSelect} variant="list" index={index} />
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3">
      <AnimatePresence>
        {entries.map((entry, index) => (
          <GarmentCard key={entry.id} entry={entry} kind={kind} useAiImages={useAiImages} onSelect={onSelect} variant="grid" index={index} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function ViewModeToggle({ viewMode, setViewMode }) {
  return (
    <div className="inline-flex rounded-full border border-hairline p-0.5" role="radiogroup" aria-label="Ansicht">
      {[["grid", LayoutGrid, "Raster"], ["list", List, "Liste"]].map(([value, Icon, label]) => (
        <button
          key={value}
          role="radio"
          aria-checked={viewMode === value}
          aria-label={label}
          onClick={() => setViewMode(value)}
          className={`flex h-8 w-9 items-center justify-center rounded-full transition ${viewMode === value ? "bg-ink-900 text-paper" : "text-muted"}`}
        >
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}

/**
 * The shop floor of one collection. Without a search: one rail per group, favourites first.
 * A group opened via "Alle ansehen" shows all its pieces as a grid or list; a search shows
 * every hit at once.
 */
// Bis zu so vielen Stücken ist ein ruhiges Raster schöner als viele halbleere Stangen.
const RAIL_THRESHOLD = 12;

export default function Shelf({
  kind = "clothing",
  allTitle = "Alle Stücke",
  favorites,
  groups,
  useAiImages,
  viewMode,
  setViewMode,
  onSelect,
  openGroup,
  setOpenGroup,
  searchQuery,
}) {
  const all = [...favorites, ...groups.flatMap((g) => g.items)];

  if (searchQuery) {
    return (
      <div>
        <div className="mb-4 flex items-center justify-between">
          <p className="text-[13px] text-muted">
            {all.length ? `${all.length} Treffer für „${searchQuery}“` : ""}
          </p>
          {all.length > 0 && <ViewModeToggle viewMode={viewMode} setViewMode={setViewMode} />}
        </div>
        {all.length ? (
          <Pieces entries={all} kind={kind} useAiImages={useAiImages} onSelect={onSelect} viewMode={viewMode} />
        ) : (
          <div className="py-16 text-center">
            <Search size={22} className="mx-auto text-muted" />
            <p className="mt-3 font-display text-[22px] font-semibold text-ink-900">Nichts gefunden</p>
            <p className="mt-1 text-[13px] text-muted">Versuch es mit Farbe, Material, Anlass oder Marke.</p>
          </div>
        )}
      </div>
    );
  }

  if (openGroup) {
    const entries = openGroup === "__favorites" ? favorites : groups.find((g) => g.group === openGroup)?.items ?? [];
    const title = openGroup === "__favorites" ? "Lieblingsstücke" : openGroup;
    return (
      <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
        <div className="mb-5 flex items-center gap-3">
          <button onClick={() => setOpenGroup(null)} aria-label="Zurück zur Übersicht" className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-hairline text-ink-900">
            <ArrowLeft size={18} />
          </button>
          <h2 className="min-w-0 flex-1 truncate font-display text-[30px] font-semibold leading-none text-ink-900">{title}</h2>
          <ViewModeToggle viewMode={viewMode} setViewMode={setViewMode} />
        </div>
        <Pieces entries={entries} kind={kind} useAiImages={useAiImages} onSelect={onSelect} viewMode={viewMode} />
      </motion.div>
    );
  }

  if (all.length <= RAIL_THRESHOLD) {
    return (
      <section>
        <div className="mb-4 flex items-end justify-between gap-3">
          <SectionTitle title={allTitle} count={all.reduce((sum, e) => sum + (e.quantity || 1), 0)} />
          <div className="mb-3"><ViewModeToggle viewMode={viewMode} setViewMode={setViewMode} /></div>
        </div>
        <Pieces entries={all} kind={kind} useAiImages={useAiImages} onSelect={onSelect} viewMode={viewMode} />
      </section>
    );
  }

  return (
    <div className="space-y-10">
      {favorites.length > 0 && (
        <Rail title="Lieblingsstücke" entries={favorites} kind={kind} useAiImages={useAiImages} onSelect={onSelect} onAll={() => setOpenGroup("__favorites")} />
      )}
      {groups.map((group) => (
        <Rail key={group.group} title={group.group} entries={group.items} kind={kind} useAiImages={useAiImages} onSelect={onSelect} onAll={() => setOpenGroup(group.group)} />
      ))}
    </div>
  );
}
