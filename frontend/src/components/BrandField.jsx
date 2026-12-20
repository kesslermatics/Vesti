import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

/** Vergleichsschlüssel – muss zur Backend-Logik passen. */
function normalizeKey(s) {
  return (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Marken-Combobox: freie Eingabe mit Vorschlägen.
 * `mine` sind bereits verwendete Marken (werden zuerst gezeigt),
 * `suggestions` sind bekannte Marken.
 */
export default function BrandField({ label = "Marke", value, onChange, mine = [], suggestions = [] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value || "");
  const wrapRef = useRef(null);

  // Externe Änderungen übernehmen
  useEffect(() => {
    setQuery(value || "");
  }, [value]);

  // Klick außerhalb schließt die Liste
  useEffect(() => {
    function onDocClick(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const { mineFiltered, suggFiltered, exactExists } = useMemo(() => {
    const q = normalizeKey(query);
    const match = (list) =>
      q ? list.filter((b) => normalizeKey(b).includes(q)) : list;

    const m = match(mine).slice(0, 8);
    const s = match(suggestions).slice(0, 8);
    const all = [...mine, ...suggestions];
    const exact = q ? all.some((b) => normalizeKey(b) === q) : true;

    return { mineFiltered: m, suggFiltered: s, exactExists: exact };
  }, [query, mine, suggestions]);

  function pick(brand) {
    setQuery(brand);
    onChange(brand);
    setOpen(false);
  }

  const hasOptions = mineFiltered.length > 0 || suggFiltered.length > 0;

  return (
    <div className="relative" ref={wrapRef}>
      <label className="block">
        <span className="label-caps block text-muted">
          {label}
          <span className="ml-1 normal-case tracking-normal text-muted/60">optional</span>
        </span>
        <div className="relative">
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              onChange(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && open) {
                e.preventDefault(); // nur die Vorschläge schließen, nicht die ganze Seite
                setOpen(false);
              }
              if (e.key === "Enter") {
                e.preventDefault();
                // Erste Übereinstimmung übernehmen, sonst Freitext behalten
                const first = mineFiltered[0] || suggFiltered[0];
                if (first && !exactExists) pick(first);
                else setOpen(false);
              }
            }}
            placeholder="z. B. Marc O'Polo, COS"
            autoComplete="off"
            className="mt-1 w-full border-b border-ink-900/25 bg-transparent py-2.5 pr-8 text-[16px] text-ink-900 placeholder:text-muted/60 outline-none transition focus:border-ink-900"
          />
          {query ? (
            <button
              type="button"
              onClick={() => pick("")}
              aria-label="Marke entfernen"
              className="absolute bottom-2 right-0 flex h-7 w-7 items-center justify-center rounded-full text-lg leading-none text-muted hover:bg-linen hover:text-ink-900"
            >
              ×
            </button>
          ) : (
            <span className="pointer-events-none absolute bottom-3 right-1 text-xs text-muted">▾</span>
          )}
        </div>
      </label>

      <AnimatePresence>
        {open && (hasOptions || (query.trim() && !exactExists)) && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute z-20 mt-2 max-h-64 w-full overflow-y-auto rounded-2xl border border-hairline bg-[#fbfaf7] py-1 shadow-[0_18px_40px_-12px_rgba(28,25,22,0.35)]"
          >
            {/* Neue Marke anlegen */}
            {query.trim() && !exactExists && (
              <button
                type="button"
                onClick={() => pick(query.trim())}
                className="w-full border-b border-hairline px-4 py-3 text-left text-[15px] text-ink-900 transition hover:bg-linen"
              >
                <span className="font-medium">„{query.trim()}"</span> neu anlegen
              </button>
            )}

            {mineFiltered.length > 0 && (
              <div>
                <div className="label-caps px-4 pb-1 pt-3 text-muted">
                  Deine Marken
                </div>
                {mineFiltered.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => pick(b)}
                    className={`w-full px-4 py-2.5 text-left text-[15px] transition hover:bg-linen ${
                      normalizeKey(b) === normalizeKey(query) ? "font-medium text-ink-900" : "text-ink-800"
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            )}

            {suggFiltered.length > 0 && (
              <div>
                <div className="label-caps px-4 pb-1 pt-3 text-muted">
                  Vorschläge
                </div>
                {suggFiltered.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => pick(b)}
                    className="w-full px-4 py-2.5 text-left text-[15px] text-ink-800 transition hover:bg-linen"
                  >
                    {b}
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
