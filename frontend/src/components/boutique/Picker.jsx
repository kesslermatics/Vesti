import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Search } from "lucide-react";

const SEARCH_FROM = 10;
const GAP = 6;
const MAX_HEIGHT = 340;

const asOption = (item) => (typeof item === "string" ? { value: item, label: item } : item);

/**
 * The boutique's own select: a field with a dropdown that opens right below it (or above, when
 * there is no room), styled like the app instead of the operating system. Long lists get a search
 * field at the top; arrow keys and Enter work.
 *
 * `options` is a flat list of strings, or `groups` [{ group, items }]. An option may also be an
 * object { value, label, image } (e.g. a watch with its picture). With `multiple` the value is an
 * array and the dropdown stays open while you tick.
 */
export default function Picker({ label, value, onChange, options, groups, multiple = false, placeholder = "Auswählen", emptyLabel = "Keine Angabe" }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const selected = multiple ? (Array.isArray(value) ? value : []) : value || "";
  const display = multiple ? selected.join(", ") : selected;
  const id = useId();

  return (
    <div>
      <span id={`${id}-label`} className="label-caps block text-muted">{label}</span>
      <button
        ref={anchorRef}
        type="button"
        aria-labelledby={`${id}-label ${id}-value`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`mt-1 flex w-full items-center gap-2 border-b py-2.5 text-left transition-colors ${open ? "border-ink-900" : "border-ink-900/25 hover:border-ink-900"}`}
      >
        <span id={`${id}-value`} className={`min-w-0 flex-1 truncate text-[16px] first-letter:uppercase ${display ? "text-ink-900" : "text-muted/70"}`}>{display || placeholder}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.18 }} className="flex-shrink-0 text-muted">
          <ChevronDown size={16} />
        </motion.span>
      </button>
      <Dropdown
        anchorRef={anchorRef}
        open={open}
        label={label}
        options={options}
        groups={groups}
        multiple={multiple}
        selected={selected}
        emptyLabel={emptyLabel}
        onPick={(next) => {
          onChange(next);
          if (!multiple) setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

/**
 * The dropdown itself, anchored to any trigger (`anchorRef`). Rendered into the body so no
 * overflow or blur of a parent can clip it; it follows its trigger while the page scrolls.
 */
export function Dropdown({ anchorRef, open, label, options, groups, multiple = false, selected = "", emptyLabel = "Keine Angabe", onPick, onClose, allowEmpty = true, minWidth = 240 }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState(null);
  const panelRef = useRef(null);
  const listRef = useRef(null);

  const sections = useMemo(
    () => (groups ? groups : [{ group: null, items: options || [] }]).map((s) => ({ ...s, items: s.items.map(asOption) })),
    [groups, options]
  );
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sections;
    return sections
      .map((s) => ({ ...s, items: s.items.filter((item) => item.label.toLowerCase().includes(q) || (s.group || "").toLowerCase().includes(q)) }))
      .filter((s) => s.items.length);
  }, [sections, query]);
  // Alle sichtbaren Zeilen in Reihenfolge, für die Pfeiltasten
  const flat = useMemo(() => {
    const rows = !multiple && allowEmpty && !query ? [{ value: "", label: emptyLabel, empty: true }] : [];
    for (const s of filtered) rows.push(...s.items);
    return rows;
  }, [filtered, multiple, allowEmpty, query, emptyLabel]);

  // Position unter (oder über) dem Auslöser, folgt beim Scrollen
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(rect.width, minWidth), window.innerWidth - 16);
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
      const below = window.innerHeight - rect.bottom - GAP - 12;
      const above = rect.top - GAP - 12;
      const up = below < 220 && above > below;
      setPos({ left, width, up, top: up ? undefined : rect.bottom + GAP, bottom: up ? window.innerHeight - rect.top + GAP : undefined, maxHeight: Math.min(MAX_HEIGHT, up ? above : below) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchorRef, minWidth]);

  // Öffnen: Suche leeren, gewählte Option sichtbar machen; schließen bei Klick daneben oder Escape
  useEffect(() => {
    if (!open) return undefined;
    setQuery("");
    setActive(-1);
    requestAnimationFrame(() => listRef.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }));
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target) || anchorRef.current?.contains(e.target)) return;
      onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (query) { listRef.current?.scrollTo({ top: 0 }); setActive(0); } }, [query]);
  useEffect(() => { listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  const isOn = (value) => (multiple ? selected.includes(value) : selected === value);
  const pick = (value) => {
    if (!multiple) return onPick(value);
    onPick(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  };

  // Tastatur: Pfeile wandern, Enter wählt, Escape schließt
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); anchorRef.current?.focus(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(flat.length - 1, i + 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
      else if (e.key === "Enter" && active >= 0 && flat[active]) { e.preventDefault(); pick(flat[active].value); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  let index = !multiple && allowEmpty && !query ? 1 : 0;

  return createPortal(
    <AnimatePresence>
      {open && pos && (
        <motion.div
          ref={panelRef}
          role="listbox"
          aria-label={label}
          aria-multiselectable={multiple || undefined}
          initial={{ opacity: 0, y: pos.up ? 6 : -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: pos.up ? 6 : -6, scale: 0.98 }}
          transition={{ duration: 0.14 }}
          style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight, transformOrigin: pos.up ? "bottom" : "top" }}
          className="z-[90] flex flex-col overflow-hidden rounded-2xl border border-hairline bg-[#fbfaf7] shadow-[0_18px_44px_-14px_rgba(28,25,22,0.4)]"
        >
          {total > SEARCH_FROM && (
            <label className="mx-3 mt-2 flex flex-shrink-0 items-center gap-2 border-b border-hairline pb-2 pt-1">
              <Search size={15} className="text-muted" />
              <input
                // Am Rechner gleich lostippen; am Handy würde sonst bei jedem Öffnen die Tastatur hochspringen
                autoFocus={window.matchMedia("(hover: hover)").matches}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Suchen"
                aria-label={`${label} durchsuchen`}
                className="min-w-0 flex-1 bg-transparent text-[16px] text-ink-900 placeholder:text-muted/70 outline-none"
              />
            </label>
          )}
          <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1.5">
            {!multiple && allowEmpty && !query && (
              <Row index={0} active={active === 0} label={emptyLabel} muted on={selected === ""} onClick={() => pick("")} />
            )}
            {filtered.map((section) => (
              <div key={section.group || "all"}>
                {section.group && <p className="label-caps px-4 pb-1 pt-3 text-muted">{section.group}</p>}
                {section.items.map((item) => {
                  const i = index++;
                  return <Row key={item.value} index={i} active={active === i} label={item.label} image={item.image} on={isOn(item.value)} onClick={() => pick(item.value)} />;
                })}
              </div>
            ))}
            {!filtered.length && <p className="px-4 py-5 text-center text-[14px] text-muted">Nichts gefunden.</p>}
          </div>
          {multiple && (
            <div className="flex flex-shrink-0 items-center justify-between border-t border-hairline px-4 py-2">
              <span className="text-[12.5px] tabular-nums text-muted">{selected.length ? `${selected.length} gewählt` : "Nichts gewählt"}</span>
              <button type="button" onClick={onClose} className="text-[13.5px] font-medium text-ink-900">Fertig</button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function Row({ index, active, label, image, on, onClick, muted = false }) {
  return (
    <button
      type="button"
      role="option"
      data-index={index}
      aria-selected={on}
      onClick={onClick}
      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-[15px] transition ${active ? "bg-linen" : "hover:bg-linen"} ${on ? "font-medium text-ink-900" : muted ? "text-muted" : "text-ink-800"}`}
    >
      {image && <img src={image} alt="" className="h-9 w-9 flex-shrink-0 rounded-lg bg-[#efede8] object-contain" />}
      <span className="min-w-0 flex-1 first-letter:uppercase">{label}</span>
      {on && <Check size={16} className="flex-shrink-0 text-ink-900" />}
    </button>
  );
}
