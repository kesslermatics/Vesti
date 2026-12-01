import { useEffect, useRef } from "react";
import { motion } from "framer-motion";

/**
 * The departments of the boutique: Kleidung, Uhren, Accessoires, Düfte as text tabs with a thin
 * line gliding under the open one. One tap instead of a dropdown.
 */
export default function DepartmentTabs({ kinds, kind, setKind, counts }) {
  const refs = useRef({});
  // After a swipe the open department may sit outside the visible tabs: bring it in.
  useEffect(() => {
    refs.current[kind]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }, [kind]);
  return (
    <div className="rail -mx-5 flex gap-5 overflow-x-auto px-5" role="tablist" aria-label="Sammlung">
      {kinds.map((k) => {
        const active = k.id === kind;
        return (
          <button
            key={k.id}
            ref={(el) => { refs.current[k.id] = el; }}
            role="tab"
            aria-selected={active}
            onClick={() => setKind(k.id)}
            className="relative flex-shrink-0 pb-2.5 pt-1"
          >
            <span className={`font-display text-[19px] font-semibold transition-colors ${active ? "text-ink-900" : "text-ink-700/40"}`}>
              {k.label}
            </span>
            {counts[k.id] > 0 && (
              <span className={`ml-1 align-top text-[10.5px] font-medium tabular-nums transition-colors ${active ? "text-muted" : "text-ink-700/30"}`}>
                {counts[k.id]}
              </span>
            )}
            {active && (
              <motion.span
                layoutId="department-line"
                className="absolute inset-x-0 bottom-0 h-[1.5px] bg-ink-900"
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
