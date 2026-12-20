import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ArrowUp, ExternalLink, ImagePlus, Loader2, Pencil, ShoppingBag, Sparkles, X } from "lucide-react";
import { api, fileToBase64 } from "../api";
import { useLayer } from "./layers";
import { confirmDialog } from "./ConfirmDialog";
import DepartmentTabs from "./boutique/DepartmentTabs";
import Picker from "./boutique/Picker";
import ScoreRing from "./boutique/ScoreRing";
import { FitDetails, FitVerdict } from "./boutique/Fit";

// Die Wunschliste oben im Shopping-Tab: einen Link aus einem Shop einfügen (Vesti liest Bild,
// Marke und Preis selbst aus) oder einfach Name und Marke eintippen. Jeder Wunsch wird gegen den
// Schrank geprüft und liegt nach Sammlung getrennt wie die Sammlung selbst.

export const WISH_KINDS = [
  { id: "clothing", label: "Kleidung" },
  { id: "watch", label: "Uhren" },
  { id: "accessory", label: "Accessoires" },
  { id: "fragrance", label: "Düfte" },
];
const KIND_BY_LABEL = Object.fromEntries(WISH_KINDS.map((k) => [k.label, k.id]));
const LABEL_BY_KIND = Object.fromEntries(WISH_KINDS.map((k) => [k.id, k.label]));

const IS_URL = /^\s*(https?:\/\/|www\.)\S+\s*$/i;
const hostOf = (url) => {
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export function formatPrice(price, currency) {
  if (!price) return "";
  try {
    return new Intl.NumberFormat("de-DE", { style: "currency", currency: currency || "EUR", maximumFractionDigits: price % 1 ? 2 : 0 }).format(price);
  } catch {
    return `${price} ${currency || ""}`.trim();
  }
}

// Farbpunkt zu gängigen Farbnamen; der längste passende Name gewinnt ("dunkelblau" vor "blau")
const COLOR_HEX = {
  schwarz: "#1c1b1a", weiß: "#f7f5f0", weiss: "#f7f5f0", offwhite: "#efe9dc", ecru: "#ece3cf", creme: "#efe5cf",
  natur: "#e6dac2", elfenbein: "#f0e8d6", beige: "#d8c6a6", sand: "#cdb68e", camel: "#b0854f", khaki: "#8c7f58",
  grau: "#9b9893", hellgrau: "#c9c6c1", dunkelgrau: "#55524e", anthrazit: "#3b3a38", silber: "#c2c2c2",
  blau: "#3d5c8f", hellblau: "#a9c3df", dunkelblau: "#1f2b45", navy: "#1f2b45", marine: "#1f2b45", türkis: "#3c9a98",
  grün: "#4f6e3d", dunkelgrün: "#2e4632", oliv: "#6b6a3c", mint: "#a9d2bd", salbei: "#9aa98a",
  rot: "#a7302b", bordeaux: "#5b1a24", weinrot: "#5b1a24", rosa: "#e7b3bd", pink: "#d9668f", altrosa: "#c99a9b",
  braun: "#6e4b2f", dunkelbraun: "#3e2a1d", cognac: "#8a4f25", schoko: "#4a2f20", taupe: "#8b7d72",
  gelb: "#e1c14b", senf: "#c79a2c", orange: "#d47c37", lila: "#6c4f8b", violett: "#6c4f8b", flieder: "#b9a4cf",
  gold: "#c8a24a",
};
const COLOR_KEYS = Object.keys(COLOR_HEX).sort((a, b) => b.length - a.length);
function colorHex(name) {
  const n = String(name || "").toLowerCase();
  const key = COLOR_KEYS.find((k) => n.includes(k));
  return key ? COLOR_HEX[key] : null;
}

/** Farbe als Punkt und Name. */
export function ColorTag({ color, className = "" }) {
  if (!color) return null;
  const hex = colorHex(color);
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      {hex && <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full ring-1 ring-ink-900/15" style={{ background: hex }} />}
      <span className="truncate">{color}</span>
    </span>
  );
}

const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "long" }) : "");

/** Daten und Aktionen der Wunschliste. Liegt im Shopping-Tab, damit auch das Prüf-Ergebnis merken kann. */
export function useWishlist() {
  const [wishes, setWishes] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState([]); // Wünsche, deren Seite gerade gelesen wird
  const [checking, setChecking] = useState([]); // ids, die gerade geprüft werden

  useEffect(() => {
    api.getWishlist().then(setWishes).catch(() => {}).finally(() => setLoaded(true));
  }, []);

  const replace = (wish) => setWishes((list) => list.map((w) => (w.id === wish.id ? wish : w)));

  async function check(id) {
    setChecking((c) => [...c, id]);
    try {
      replace(await api.checkWish(id));
    } finally {
      setChecking((c) => c.filter((x) => x !== id));
    }
  }

  /** Legt einen Wunsch an und prüft ihn danach im Hintergrund (außer `check: false`). */
  async function add(payload, { check: autoCheck = true } = {}) {
    const key = Math.random().toString(36).slice(2);
    setPending((p) => [{ key, kind: payload.kind || "clothing", label: payload.url ? hostOf(payload.url) : payload.name }, ...p]);
    try {
      const wish = await api.createWish(payload);
      setWishes((list) => [wish, ...list]);
      if (autoCheck && !wish.fit) check(wish.id).catch(() => {});
      return wish;
    } finally {
      setPending((p) => p.filter((x) => x.key !== key));
    }
  }

  async function update(id, payload) {
    const wish = await api.updateWish(id, payload);
    replace(wish);
    return wish;
  }

  async function remove(id) {
    await api.deleteWish(id);
    setWishes((list) => list.filter((w) => w.id !== id));
  }

  return { wishes, loaded, pending, checking, add, check, update, remove };
}

// ══════════════════════════════════════════════════════════════
//  Karten
// ══════════════════════════════════════════════════════════════

function WishImage({ wish, className = "", big = false }) {
  const src = big ? wish.image_url : wish.thumbnail_url;
  return (
    <div className={`relative aspect-square overflow-hidden rounded-[18px] ${src && wish.image_cut ? "" : "bg-[#efede8]"} ${className}`}>
      {src ? (
        <img src={src} alt={wish.name} loading="lazy" draggable={false} className="h-full w-full object-contain" />
      ) : (
        <span className="flex h-full w-full items-center justify-center font-display text-[44px] font-semibold text-ink-700/20">
          {(wish.brand || wish.name || "?").trim().charAt(0).toUpperCase()}
        </span>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
//  Nach Kategorie gruppieren wie die Sammlung
// ══════════════════════════════════════════════════════════════

const NO_CATEGORY = "Ohne Kategorie";

/** Gruppen je Sammlung: Kleidung nach Kategoriegruppen, Accessoires nach Typgruppen,
 *  Uhren nach Stil, Düfte nach Familie; Reihenfolge wie in der Sammlung. */
function categoryGroups(kind, meta) {
  if (!meta) return [];
  if (kind === "clothing") return meta.category_groups || [];
  if (kind === "accessory") return meta.accessories?.type_groups || [];
  if (kind === "watch") return (meta.watches?.styles || []).map((s) => ({ group: s, items: [s] }));
  if (kind === "fragrance") return (meta.fragrances?.families || []).map((f) => ({ group: f, items: [f] }));
  return [];
}

function groupWishes(wishes, kind, meta) {
  const groups = categoryGroups(kind, meta);
  const map = new Map();
  for (const wish of wishes) {
    const name = wish.category ? groups.find((g) => g.items.includes(wish.category))?.group || "Sonstiges" : NO_CATEGORY;
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(wish);
  }
  const ordered = groups.filter((g) => map.has(g.group)).map((g) => ({ group: g.group, items: map.get(g.group) }));
  for (const [name, items] of map) {
    if (!ordered.some((g) => g.group === name)) ordered.push({ group: name, items });
  }
  // "Sonstiges" und "Ohne Kategorie" ans Ende
  return ordered.sort((a, b) => (a.group === NO_CATEGORY) - (b.group === NO_CATEGORY) || (a.group === "Sonstiges") - (b.group === "Sonstiges"));
}

/** Eine Gruppe wie in der Sammlung: Titel mit Anzahl, eine Reihe zum Wischen, „Alle ansehen“ als Raster. */
function WishGroup({ title, wishes, checking, onSelect }) {
  const [all, setAll] = useState(false);
  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-3">
        <h3 className="min-w-0 font-display text-[24px] font-semibold leading-[1.05] text-ink-900">
          {title}
          <span className="ml-2 align-top font-sans text-[12px] font-medium tabular-nums text-muted">{wishes.length}</span>
        </h3>
        {wishes.length > 2 && (
          <button onClick={() => setAll((v) => !v)} className="hit flex flex-shrink-0 items-center gap-1 whitespace-nowrap pb-0.5 text-[12.5px] font-medium text-ink-700 hover:text-ink-900">
            {all ? "Als Reihe" : "Alle ansehen"} <ArrowRight size={14} className={all ? "rotate-180" : ""} />
          </button>
        )}
      </div>
      {all ? (
        <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3">
          {wishes.map((w, i) => <WishCard key={w.id} wish={w} index={i} checking={checking.includes(w.id)} onSelect={onSelect} />)}
        </div>
      ) : (
        <div className="rail -mx-5 flex gap-3.5 overflow-x-auto px-5 pb-1">
          {wishes.map((w, i) => <WishCard key={w.id} wish={w} index={i} checking={checking.includes(w.id)} onSelect={onSelect} variant="rail" />)}
          <div className="w-1 flex-shrink-0" aria-hidden="true" />
        </div>
      )}
    </section>
  );
}

function WishCard({ wish, checking, onSelect, index, variant = "grid" }) {
  const label = wish.brand;
  const price = formatPrice(wish.price, wish.currency);
  return (
    <motion.button
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ delay: Math.min(index, 8) * 0.04, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      whileTap={{ scale: 0.97 }}
      onClick={() => onSelect(wish.id)}
      className={`group text-left ${variant === "rail" ? "w-[42vw] max-w-[190px] flex-shrink-0" : "w-full"}`}
    >
      <div className="relative">
        <WishImage wish={wish} />
        {(checking || wish.fit) && (
          <span className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full bg-paper/90 backdrop-blur-sm">
            {checking ? <Loader2 size={16} className="animate-spin text-ink-700" aria-label="Wird geprüft" /> : <ScoreRing score={wish.fit.score} size={34} />}
          </span>
        )}
      </div>
      <p className="mt-2.5 line-clamp-2 font-display text-[18px] font-semibold leading-[1.15] text-ink-900">{wish.name}</p>
      {wish.color && <ColorTag color={wish.color} className="mt-1 max-w-full text-[12.5px] text-ink-800" />}
      {price && <p className="mt-0.5 text-[13px] font-medium tabular-nums text-ink-900">{price}</p>}
      {label && <p className="label-caps mt-1 truncate text-muted">{label}</p>}
    </motion.button>
  );
}

function PendingCard({ label }) {
  return (
    <motion.div layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full">
      <div className="flex aspect-square flex-col items-center justify-center gap-2 rounded-[18px] bg-[#efede8]">
        <Loader2 size={18} className="animate-spin text-ink-700/60" />
        <span className="px-3 text-center text-[12.5px] text-muted">Vesti liest die Seite …</span>
      </div>
      <p className="mt-2.5 truncate font-display text-[18px] font-semibold text-ink-900/40">{label || "Neuer Wunsch"}</p>
    </motion.div>
  );
}

// ══════════════════════════════════════════════════════════════
//  Ein Wunsch im Detail
// ══════════════════════════════════════════════════════════════

function WishDetail({ wish, open, checking, wl, meta, onClose, onBuy, lookup, useAiImages, onOpen }) {
  const layerRef = useLayer(open, onClose);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", brand: "", color: "", category: "", kind: "" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setEditing(false);
    setError("");
    setBusy("");
  }, [open, wish?.id]);

  async function run(label, fn) {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err.message || "Das hat gerade nicht geklappt.");
    } finally {
      setBusy("");
    }
  }

  function startEdit() {
    setForm({ name: wish.name, brand: wish.brand, color: wish.color || "", category: wish.category || "", kind: LABEL_BY_KIND[wish.kind] || "Kleidung" });
    setEditing(true);
  }

  async function handleImage(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await run("image", async () => wl.update(wish.id, { image_base64: await fileToBase64(file) }));
  }

  async function remove() {
    if (!(await confirmDialog({ title: `„${wish.name}“ von der Wunschliste nehmen?`, confirmLabel: "Entfernen" }))) return;
    await run("remove", async () => {
      await wl.remove(wish.id);
      onClose();
    });
  }

  return (
    <AnimatePresence>
      {open && wish && (
        <motion.div
          ref={layerRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={wish.name}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-paper outline-none"
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 28 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="sticky top-0 z-10 bg-paper/90 backdrop-blur-md" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
            <div className="mx-auto flex max-w-lg items-center gap-3 px-5 py-1">
              <p className="label-caps min-w-0 flex-1 truncate text-muted">Wunschliste · {LABEL_BY_KIND[wish.kind]}{wish.category ? ` · ${wish.category}` : ""}</p>
              <button onClick={onClose} aria-label="Schließen" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="mx-auto max-w-lg space-y-7 px-5 pb-10" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 2.5rem)" }}>
            <div className="relative">
              <WishImage wish={wish} big />
              {!wish.has_image && (
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={busy === "image"}
                  className="absolute inset-x-0 bottom-4 mx-auto flex h-10 w-fit items-center gap-2 rounded-full bg-paper px-4 text-[13px] font-medium text-ink-900 shadow-sm"
                >
                  {busy === "image" ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} Bild hinzufügen
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImage} />
            </div>

            {editing ? (
              <div className="space-y-4">
                {[["name", "Name"], ["brand", "Marke"], ["color", "Farbe"]].map(([key, label]) => (
                  <label key={key} className="block">
                    <span className="label-caps block text-muted">{label}</span>
                    <input
                      value={form[key]}
                      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                      className="mt-1 w-full border-b border-ink-900/25 bg-transparent py-2.5 text-[16px] text-ink-900 outline-none focus:border-ink-900"
                    />
                  </label>
                ))}
                <Picker label="Gehört zu" value={form.kind} onChange={(v) => setForm((f) => ({ ...f, kind: v, category: "" }))} options={WISH_KINDS.map((k) => k.label)} />
                <Picker
                  label="Kategorie"
                  value={form.category}
                  onChange={(v) => setForm((f) => ({ ...f, category: v }))}
                  groups={["clothing", "accessory"].includes(KIND_BY_LABEL[form.kind]) ? categoryGroups(KIND_BY_LABEL[form.kind], meta) : undefined}
                  options={["clothing", "accessory"].includes(KIND_BY_LABEL[form.kind]) ? undefined : categoryGroups(KIND_BY_LABEL[form.kind], meta).map((g) => g.group)}
                  placeholder="Keine"
                />
                <div className="flex gap-3 pt-1">
                  <button
                    onClick={() => run("save", async () => {
                      await wl.update(wish.id, { name: form.name, brand: form.brand, color: form.color, category: form.category, kind: KIND_BY_LABEL[form.kind] });
                      setEditing(false);
                    })}
                    disabled={!form.name.trim() || busy === "save"}
                    className="flex h-11 flex-1 items-center justify-center rounded-full bg-ink-900 text-[14px] font-medium text-paper disabled:opacity-40"
                  >
                    {busy === "save" ? <Loader2 size={16} className="animate-spin" /> : "Speichern"}
                  </button>
                  <button onClick={() => setEditing(false)} className="flex h-11 flex-1 items-center justify-center rounded-full border border-ink-900 text-[14px] font-medium text-ink-900">
                    Abbrechen
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    {wish.brand && <p className="label-caps text-muted">{wish.brand}</p>}
                    <h2 className="mt-1 font-display text-[30px] font-semibold leading-tight text-ink-900">{wish.name}</h2>
                  </div>
                  <button onClick={startEdit} aria-label="Bearbeiten" className="-mr-2 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-ink-700 hover:bg-linen">
                    <Pencil size={17} />
                  </button>
                </div>
                {wish.color && <ColorTag color={wish.color} className="mt-2 text-[15px] text-ink-800" />}
                {(wish.price || wish.shop) && (
                  <p className="mt-1.5 text-[15px] text-ink-800">
                    {[formatPrice(wish.price, wish.currency), wish.shop].filter(Boolean).join(" · ")}
                  </p>
                )}
                {wish.url && (
                  <a href={wish.url} target="_blank" rel="noopener noreferrer" className="hit mt-3 inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-900 underline decoration-hairline underline-offset-4">
                    Im Shop ansehen <ExternalLink size={14} />
                  </a>
                )}
              </div>
            )}

            {/* Passt es zu mir? */}
            {checking ? (
              <div className="flex items-center gap-3 rounded-[20px] border border-hairline bg-[#fbfaf7] px-5 py-5">
                <Loader2 size={18} className="animate-spin text-ink-700" />
                <p className="font-display text-[18px] italic text-ink-700">Vesti hält es gegen deinen Schrank …</p>
              </div>
            ) : wish.fit ? (
              <div className="space-y-7">
                <FitVerdict result={wish.fit} />
                <FitDetails result={wish.fit} lookup={lookup} useAiImages={useAiImages} onOpen={onOpen} />
                <p className="text-[12.5px] text-muted">
                  Geprüft am {formatDate(wish.fit_checked_at)}.{" "}
                  <button onClick={() => run("check", () => wl.check(wish.id))} className="hit font-medium text-ink-900 underline decoration-hairline underline-offset-4">
                    Neu prüfen
                  </button>
                  , wenn sich dein Schrank geändert hat.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {wish.description && !wish.url && <p className="text-[15px] leading-relaxed text-ink-800">{wish.description}</p>}
                <button
                  onClick={() => run("check", () => wl.check(wish.id))}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-ink-900 text-[14px] font-medium text-ink-900"
                >
                  <Sparkles size={16} /> Prüfen, ob es zu dir passt
                </button>
              </div>
            )}

            {error && <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">{error}</p>}

            <div className="space-y-3 border-t border-hairline pt-6">
              <button
                onClick={() => run("buy", () => onBuy(wish))}
                disabled={busy === "buy"}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper disabled:opacity-60"
              >
                {busy === "buy" ? <Loader2 size={16} className="animate-spin" /> : <ShoppingBag size={16} />} Gekauft, in die Sammlung
              </button>
              <button onClick={remove} disabled={busy === "remove"} className="hit mx-auto block py-2 text-[13.5px] font-medium text-clay-600">
                Von der Wunschliste nehmen
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ══════════════════════════════════════════════════════════════
//  Bereich oben im Shopping-Tab
// ══════════════════════════════════════════════════════════════

export default function Wishlist({ wl, kind, setKind, meta, lookup, useAiImages, onOpen, onBuy }) {
  const [text, setText] = useState("");
  const [brand, setBrand] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [lastSelected, setLastSelected] = useState(null);

  const isUrl = IS_URL.test(text);
  const shown = wl.wishes.filter((w) => w.kind === kind);
  const pendingHere = wl.pending; // vor dem Lesen ist die Sammlung noch unbekannt: im offenen Bereich zeigen
  const counts = Object.fromEntries(WISH_KINDS.map((k) => [k.id, wl.wishes.filter((w) => w.kind === k.id).length]));

  // Die Detailansicht zeigt immer den aktuellen Stand; beim Schließen bleibt der letzte für die Animation
  const selected = wl.wishes.find((w) => w.id === selectedId) || null;
  useEffect(() => {
    if (selected) setLastSelected(selected);
  }, [selected]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  async function submit() {
    const value = text.trim();
    if (!value) return;
    setError("");
    setNotice("");
    setText("");
    setBrand("");
    try {
      const wish = await wl.add(isUrl ? { url: value, kind } : { name: value, brand: brand.trim(), kind });
      if (wish.kind !== kind) {
        setKind(wish.kind);
        setNotice(`Liegt bei ${LABEL_BY_KIND[wish.kind]}. ${wish.notice || ""}`.trim());
      } else if (wish.notice) {
        setNotice(wish.notice);
      }
    } catch (err) {
      setText(value);
      setError(err.message || "Das hat gerade nicht geklappt.");
    }
  }

  async function buy(wish) {
    // Das Bild des Wunsches wird zum ersten Foto im normalen Hinzufügen-Ablauf
    let files = [];
    if (wish.image_url) {
      try {
        const blob = await (await fetch(wish.image_url)).blob();
        const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
        files = [new File([blob], `wunsch-${wish.id}.${ext}`, { type: blob.type || "image/jpeg", lastModified: Date.now() })];
      } catch {
        /* ohne Bild: dann fotografiert man das Teil selbst */
      }
    }
    onBuy({
      kind: wish.kind,
      seed: { files, hint: [wish.brand, wish.name].filter(Boolean).join(" ") },
      onDone: () => {
        setSelectedId(null);
        wl.remove(wish.id).catch(() => {});
      },
    });
  }

  return (
    <section>
      <DepartmentTabs kinds={WISH_KINDS} kind={kind} setKind={setKind} counts={counts} />

      <div className="mt-4">
        <div className="rounded-[20px] border border-hairline bg-[#fbfaf7] transition-colors focus-within:border-ink-900/40">
          <div className="flex items-center gap-2 py-1.5 pl-4 pr-1.5">
            <input
              value={text}
              onChange={(e) => { setText(e.target.value); setError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
              enterKeyHint="done"
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Link aus dem Shop oder Name"
              placeholder="Link aus dem Shop oder ein Name"
              className="min-w-0 flex-1 bg-transparent py-2 text-[16px] text-ink-900 outline-none placeholder:text-muted/60"
            />
            <button onClick={submit} disabled={!text.trim()} aria-label="Auf die Wunschliste" className="hit flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-ink-900 text-paper transition-opacity disabled:opacity-25">
              <ArrowUp size={18} />
            </button>
          </div>
          <AnimatePresence initial={false}>
            {text.trim() && !isUrl && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <input
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
                  aria-label="Marke (optional)"
                  placeholder="Marke (optional)"
                  className="block w-full border-t border-hairline bg-transparent px-4 py-3 text-[16px] text-ink-900 outline-none placeholder:text-muted/60"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <p className="mt-2 px-1 text-[12.5px] text-muted">
          {isUrl ? "Vesti holt Bild, Marke und Preis von der Seite und prüft, ob es zu dir passt." : "Einen Link aus dem Shop einfügen oder einfach Name und Marke eintippen."}
        </p>
        {error && <p className="mt-3 rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">{error}</p>}
        <AnimatePresence>
          {notice && (
            <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 rounded-2xl bg-linen px-4 py-3 text-[13.5px] text-ink-800">
              {notice}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {shown.length + pendingHere.length > 0 ? (
        <div className="mt-7 space-y-9">
          {pendingHere.length > 0 && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
              <AnimatePresence initial={false}>
                {pendingHere.map((p) => <PendingCard key={p.key} label={p.label} />)}
              </AnimatePresence>
            </div>
          )}
          {groupWishes(shown, kind, meta).map((g) => (
            <WishGroup key={g.group} title={g.group} wishes={g.items} checking={wl.checking} onSelect={setSelectedId} />
          ))}
        </div>
      ) : (
        wl.loaded && (
          <p className="mt-6 font-display text-[17px] italic leading-snug text-ink-700/70">
            Noch nichts gemerkt{kind !== "clothing" ? ` bei ${LABEL_BY_KIND[kind]}` : ""}. Siehst du in einem Shop etwas, das dir gefällt, kopier den Link hierher.
          </p>
        )
      )}

      <WishDetail
        wish={selected || lastSelected}
        open={!!selected}
        checking={selected ? wl.checking.includes(selected.id) : false}
        wl={wl}
        meta={meta}
        onClose={() => setSelectedId(null)}
        onBuy={buy}
        lookup={lookup}
        useAiImages={useAiImages}
        onOpen={onOpen}
      />
    </section>
  );
}
