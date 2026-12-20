import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChartPie, LogOut, MessageCircle, Plus, Search, Shirt, ShoppingBag, Sparkles, UserRound, X } from "lucide-react";
import { api, auth } from "./api";
import DepartmentTabs from "./components/boutique/DepartmentTabs";
import Shelf from "./components/boutique/Shelf";
import ImageSourceToggle from "./components/boutique/ImageSourceToggle";
import SwipeArea from "./components/boutique/SwipeArea";
import freshImages from "./components/boutique/freshImages";
import AddItem from "./components/AddItem";
import AddCollectionItem from "./components/AddCollectionItem";
import ItemDetail from "./components/ItemDetail";
import { AccessoryDetail, FragranceDetail, WatchDetail } from "./components/CollectionDetail";
import CollectionView from "./components/CollectionView";
import Auth from "./components/Auth";
import Profile from "./components/Profile";
import Shopping from "./components/Shopping";
import Analytics from "./components/Analytics";
import OutfitGenerator from "./components/OutfitGenerator";
import Chat from "./components/Chat";
import ErrorBoundary from "./components/ErrorBoundary";
import SavedOutfits, { OUTFIT_SAVED_EVENT } from "./components/SavedOutfits";
import OutfitBuilder from "./components/OutfitBuilder";
import ConfirmHost from "./components/ConfirmDialog";
import { useLayer } from "./components/layers";

// Vier Haupteinträge in der Bottom-Bar. Die Sammlungen sind bewusst KEINE
// eigenen Tabs, sondern liegen als Segmented Control innerhalb von "Sammlung".
// Profil und Analyse öffnen sich aus dem Konto-Menü oben rechts.
const TAB = {
  COLLECTION: "collection",
  OUTFITS: "outfits",
  SHOPPING: "shopping",
  CHAT: "chat",
};

const TABS = [
  { id: TAB.COLLECTION, label: "Sammlung", Icon: Shirt },
  { id: TAB.OUTFITS,    label: "Outfits",  Icon: Sparkles },
  { id: TAB.SHOPPING,   label: "Shopping", Icon: ShoppingBag },
  { id: TAB.CHAT,       label: "Stylist",  Icon: MessageCircle },
];

const KIND = {
  CLOTHING: "clothing",
  WATCHES: "watches",
  ACCESSORIES: "accessories",
  FRAGRANCES: "fragrances",
};

const KINDS = [
  { id: KIND.CLOTHING,    label: "Kleidung" },
  { id: KIND.WATCHES,     label: "Uhren" },
  { id: KIND.ACCESSORIES, label: "Accessoires" },
  { id: KIND.FRAGRANCES,  label: "Düfte" },
];

const ADD_LABEL = {
  [KIND.CLOTHING]:   "Teil hinzufügen",
  [KIND.WATCHES]:    "Uhr hinzufügen",
  [KIND.ACCESSORIES]: "Accessoire hinzufügen",
  [KIND.FRAGRANCES]: "Duft hinzufügen",
};

// Begrüßung nach Tageszeit statt Zufallsspruch
function greetingFor(name) {
  const hour = new Date().getHours();
  const part = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  const first = (name || "").trim().split(/\s+/)[0];
  return first ? `${part}, ${first}.` : `${part}.`;
}

const VIEW_MODE = {
  GRID: "grid",
  LIST: "list",
};

// Multi-field fuzzy Suche – läuft komplett clientseitig, kein API-Call.
// Teilt die Query in einzelne Tokens und prüft ob alle im Such-String des Items vorkommen.
// Das fühlt sich semantisch an: "blaues leichtes Sommerhemd" findet auch ein Leinenhemd
// das als blau + leicht + Sommer klassifiziert ist, auch wenn der Name anders lautet.
function buildSearchString(item) {
  const fields = [
    item.name, item.category, item.color, item.material,
    item.pattern, item.style, item.occasion, item.season,
    item.description, item.brand,
    // Details-Objekt flach als Werte
    ...(item.details ? Object.values(item.details).map(String) : []),
    // Uhren-spezifisch
    item.model, item.reference, item.movement, item.case_material,
    item.dial_color, item.band_material, item.crystal,
    ...(item.complications || []), ...(item.occasions || []),
    // Düfte
    item.line, item.concentration, item.family, item.secondary_family,
    item.perfumer, item.audience,
    ...(item.top_notes || []), ...(item.heart_notes || []), ...(item.base_notes || []),
    ...(item.seasons || []),
    // Accessoires
    item.type, item.stone, item.secondary_material, item.color,
    item.condition,
  ];
  return fields.filter(Boolean).join(" ").toLowerCase();
}

function fuzzySearch(items, query) {
  if (!query.trim()) return items;
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const haystack = buildSearchString(item);
    return tokens.every((token) => haystack.includes(token));
  });
}
// Ruhiger Ladezustand: ein feiner Strich statt Kreisel
function Loading() {
  return (
    <div className="flex justify-center py-24">
      <motion.span
        className="block h-px w-16 bg-ink-900 origin-left"
        animate={{ scaleX: [0, 1, 0], originX: [0, 0, 1] }}
        transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }}
      />
    </div>
  );
}

function EmptyShelf({ title, text }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="py-20 text-center">
      <Shirt size={28} strokeWidth={1.3} className="mx-auto text-muted" />
      <h2 className="mt-4 font-display text-[26px] font-semibold text-ink-900">{title}</h2>
      <p className="mx-auto mt-2 max-w-xs text-[14px] leading-relaxed text-muted">{text}</p>
    </motion.div>
  );
}

// ── Konto-Menü: klappt unter den Initialen auf, wie die Menüs der Produktseiten ──
function AccountMenu({ open, anchorRef, user, onClose, onOpenProfile, onOpenAnalytics, onLogout }) {
  const [pos, setPos] = useState(null);
  // Escape und Zurück schließen das Menü
  useLayer(open, onClose, { dialog: false });
  useEffect(() => {
    if (!open) return;
    const r = anchorRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 8, right: Math.max(12, window.innerWidth - r.right) });
  }, [open, anchorRef]);

  return (
    <>
      {open && <div className="fixed inset-0 z-50" onClick={onClose} />}
      <AnimatePresence>
        {open && pos && (
          <motion.div
            key="account"
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            style={{ top: pos.top, right: pos.right }}
            className="fixed z-50 w-64 origin-top-right overflow-hidden rounded-2xl border border-hairline bg-[#fbfaf7] shadow-[0_18px_40px_-12px_rgba(28,25,22,0.35)]"
          >
            <div className="border-b border-hairline px-4 py-3.5">
              <p className="truncate font-display text-[19px] font-semibold leading-tight text-ink-900">{user.name || "Dein Konto"}</p>
              <p className="truncate text-[12.5px] text-muted">{user.email}</p>
            </div>
            <button role="menuitem" onClick={() => { onClose(); onOpenProfile(); }} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-linen">
              <UserRound size={17} strokeWidth={1.7} className="text-ink-900" />
              <span>
                <span className="block text-[14px] text-ink-900">Profil & Maße</span>
                <span className="block text-[12px] text-muted">Maße, Größen, Stil-Notizen</span>
              </span>
            </button>
            <button role="menuitem" onClick={() => { onClose(); onOpenAnalytics(); }} className="flex w-full items-center gap-3 border-t border-hairline px-4 py-3 text-left transition hover:bg-linen">
              <ChartPie size={17} strokeWidth={1.7} className="text-ink-900" />
              <span>
                <span className="block text-[14px] text-ink-900">Analyse</span>
                <span className="block text-[12px] text-muted">Dein Stilbericht in Zahlen</span>
              </span>
            </button>
            <button role="menuitem" onClick={onLogout} className="flex w-full items-center gap-3 border-t border-hairline px-4 py-3 text-left text-[14px] text-clay-600 transition hover:bg-linen">
              <LogOut size={17} strokeWidth={1.7} /> Abmelden
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState(TAB.COLLECTION);
  const [kind, setKind] = useState(() => {
    const saved = localStorage.getItem("vesti-collection-kind");
    return Object.values(KIND).includes(saved) ? saved : KIND.CLOTHING;
  });
  const [viewMode, setViewMode] = useState(() => {
    const saved = localStorage.getItem("vesti-view-mode");
    return saved === VIEW_MODE.LIST ? VIEW_MODE.LIST : VIEW_MODE.GRID;
  });
  // Studiobilder sind der Standard: freigestellt wirken sie wie in einer Boutique
  const [useAiImages, setUseAiImages] = useState(
    () => localStorage.getItem("vesti-image-source") !== "own"
  );
  // Richtung des letzten Abteilungswechsels, damit die neue Abteilung von der richtigen Seite kommt
  const [kindDir, setKindDir] = useState(0);
  const changeKind = (next) => {
    const from = KINDS.findIndex((k) => k.id === kind);
    const to = KINDS.findIndex((k) => k.id === next);
    if (to < 0 || to === from) return;
    setKindDir(to > from ? 1 : -1);
    setKind(next);
  };
  const stepKind = (step) => {
    const index = KINDS.findIndex((k) => k.id === kind);
    const next = KINDS[index + step];
    if (next) changeKind(next.id);
  };

  const [meta, setMeta] = useState(null);
  const [items, setItems] = useState([]);
  const [watches, setWatches] = useState([]);
  const [accessories, setAccessories] = useState([]);
  const [fragrances, setFragrances] = useState([]);
  const [pending, setPending] = useState({ watches: 0, fragrances: 0, total: 0 });
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  // Gekauft von der Wunschliste: { kind, seed: { files, hint }, onDone }
  const [buying, setBuying] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedWatch, setSelectedWatch] = useState(null);
  const [selectedAccessory, setSelectedAccessory] = useState(null);
  const [selectedFragrance, setSelectedFragrance] = useState(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef(null);
  const closeAccount = useCallback(() => setAccountOpen(false), []);
  const [profileOpen, setProfileOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [outfitBuilderOpen, setOutfitBuilderOpen] = useState(false);
  const [outfitBuilderPrefill, setOutfitBuilderPrefill] = useState(null);
  const [error, setError] = useState("");
  // Eine per "Alle ansehen" geöffnete Gruppe der Sammlung (null = alle Stangen)
  const [openGroup, setOpenGroup] = useState(null);

  // Eine geöffnete Gruppe schließt mit Zurück wie jede andere Ebene. Detailseiten, Profil und
  // Erfassung melden sich selbst an (siehe components/layers.js).
  useLayer(Boolean(openGroup), () => setOpenGroup(null), { dialog: false });

  // Neue Abteilung oder anderer Tab: wieder alle Stangen zeigen
  useEffect(() => {
    setOpenGroup(null);
  }, [kind, tab]);

  useEffect(() => {
    localStorage.setItem("vesti-view-mode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    localStorage.setItem("vesti-image-source", useAiImages ? "ai" : "own");
  }, [useAiImages]);

  useEffect(() => {
    localStorage.setItem("vesti-collection-kind", kind);
  }, [kind]);

  // Beim Start: Token prüfen und Nutzer laden
  useEffect(() => {
    (async () => {
      if (!auth.token) {
        setBooting(false);
        return;
      }
      try {
        setUser(await api.me());
      } catch {
        auth.clear();
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  useEffect(() => {
    const handler = () => setUser(null);
    window.addEventListener("vesti-unauthorized", handler);
    return () => window.removeEventListener("vesti-unauthorized", handler);
  }, []);

  // Alle drei Sammlungen parallel laden
  useEffect(() => {
    if (!user) return;
    setLoading(true);
    (async () => {
      try {
        const [m, list, watchList, fragranceList, accessoryList] = await Promise.all([
          api.getMeta(),
          api.listItems(),
          api.listWatches(),
          api.listFragrances(),
          api.listAccessories(),
        ]);
        setMeta(m);
        setItems(list);
        setWatches(watchList);
        setFragrances(fragranceList);
        setAccessories(accessoryList);
        api.getPendingReview().then(setPending).catch(() => {});
      } catch (err) {
        setError(err.message || "Verbindung zum Server fehlgeschlagen.");
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id]);

  const logout = useCallback(() => {
    auth.clear();
    setUser(null);
    setItems([]);
    setWatches([]);
    setAccessories([]);
    setFragrances([]);
    setSelectedItem(null);
    setSelectedWatch(null);
    setSelectedAccessory(null);
    setSelectedFragrance(null);
    setAccountOpen(false);
    setProfileOpen(false);
    setAnalyticsOpen(false);
    setTab(TAB.COLLECTION);
  }, []);

  // Kleidung nach Kategorie-Gruppen, Favoriten zuerst, neu vor alt
  const grouped = useMemo(() => {
    if (!meta) return { favorites: [], groups: [] };

    const sorted = [...items].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    );
    const filtered = fuzzySearch(sorted, searchQuery);
    const favorites = filtered.filter((it) => it.favorite);
    const nonFavorites = filtered.filter((it) => !it.favorite);

    const groupMap = new Map();
    for (const item of nonFavorites) {
      const metaGroup = meta.category_groups.find((g) =>
        g.items.includes(item.category)
      );
      const groupName = metaGroup ? metaGroup.group : "Sonstiges";
      if (!groupMap.has(groupName)) groupMap.set(groupName, []);
      groupMap.get(groupName).push(item);
    }

    const groups = meta.category_groups
      .filter((g) => groupMap.has(g.group))
      .map((g) => ({ group: g.group, items: groupMap.get(g.group) }));

    // Kategorien die nicht mehr im Vokabular stehen (z.B. nach einer Umbenennung)
    for (const [name, list] of groupMap) {
      if (!groups.some((g) => g.group === name)) {
        groups.push({ group: name, items: list });
      }
    }

    return { favorites, groups };
  }, [items, meta, searchQuery]);

  const counts = {
    [KIND.CLOTHING]: items.reduce((sum, i) => sum + (i.quantity || 1), 0),
    [KIND.WATCHES]: watches.length,
    [KIND.ACCESSORIES]: accessories.length,
    [KIND.FRAGRANCES]: fragrances.length,
  };

  // ── Handler pro Sammlung ──
  function upsert(setter) {
    return (entry) =>
      setter((prev) => {
        const exists = prev.some((e) => e.id === entry.id);
        return exists ? prev.map((e) => (e.id === entry.id ? entry : e)) : [entry, ...prev];
      });
  }

  const addWatch = upsert(setWatches);
  const addAccessory = upsert(setAccessories);
  const addFragrance = upsert(setFragrances);

  function refreshPending() {
    api.getPendingReview().then(setPending).catch(() => {});
  }

  // Boot-Splash
  if (booting) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-5">
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="pl-[0.32em] font-display text-[30px] font-semibold tracking-[0.32em] text-ink-900">VESTI</motion.p>
        <div className="relative h-px w-24 overflow-hidden bg-hairline">
          <motion.span className="absolute inset-y-0 w-1/3 bg-ink-900" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.3, ease: "easeInOut" }} />
        </div>
      </div>
    );
  }

  if (!user) return <Auth onAuth={setUser} />;

  const initials = (user.name || user.email || "?")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  const addKind = buying?.kind || (
    kind === KIND.WATCHES ? "watch"
    : kind === KIND.ACCESSORIES ? "accessory"
    : kind === KIND.FRAGRANCES ? "fragrance"
    : "clothing");
  const closeAdd = () => {
    setAddOpen(false);
    setBuying(null);
  };

  return (
    <div className="min-h-full pb-32">
      {/* Header: das Schild über der Boutique */}
      <header
        className="sticky top-0 z-30 bg-paper/90 backdrop-blur-md"
      >
        <div
          className="max-w-3xl mx-auto px-5 grid grid-cols-[44px_1fr_44px] items-center"
          style={{ paddingTop: "max(env(safe-area-inset-top), 0.75rem)", paddingBottom: "0.5rem" }}
        >
          {tab === TAB.COLLECTION ? (
            <button
              onClick={() => {
                setSearchOpen((v) => !v);
                setSearchQuery("");
              }}
              aria-label={searchOpen ? "Suche schließen" : "Suchen"}
              aria-pressed={searchOpen}
              className={`h-11 w-11 rounded-full flex items-center justify-center transition ${searchOpen ? "bg-ink-900 text-paper" : "text-ink-900 hover:bg-linen"}`}
            >
              {searchOpen ? <X size={19} /> : <Search size={19} />}
            </button>
          ) : <span />}
          <h1 className="text-center font-display text-[26px] font-semibold tracking-[0.32em] text-ink-900 pl-[0.32em]">VESTI</h1>
          <button
            ref={accountRef}
            onClick={() => setAccountOpen((v) => !v)}
            className="h-10 w-10 justify-self-end rounded-full border border-ink-900/80 text-ink-900 font-display text-[17px] font-semibold flex items-center justify-center hover:bg-linen transition"
            aria-label="Konto und Profil"
          >
            {initials}
          </button>
        </div>

        {/* Suchleiste – aufklappbar */}
        <AnimatePresence>
          {tab === TAB.COLLECTION && searchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="max-w-3xl mx-auto px-5 pb-3 pt-1">
                <label className="flex items-center gap-2.5 border-b border-ink-900 pb-2">
                  <Search size={16} className="text-muted flex-shrink-0" />
                  <input
                    autoFocus
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      kind === KIND.CLOTHING ? "Blaues Leinenhemd, Sommer, Wolle …"
                      : kind === KIND.WATCHES ? "Automatik, Stahl, Taucheruhr …"
                      : kind === KIND.FRAGRANCES ? "Holzig, Abend, Eau de Parfum …"
                      : "Leder, Ring, Silber …"
                    }
                    className="min-w-0 flex-1 bg-transparent text-[16px] text-ink-900 placeholder:text-muted/70 outline-none [&::-webkit-search-cancel-button]:appearance-none"
                  />
                </label>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {tab === TAB.COLLECTION && (
          <div className="max-w-3xl mx-auto px-5 border-b border-hairline">
            <DepartmentTabs kinds={KINDS} kind={kind} setKind={changeKind} counts={counts} />
          </div>
        )}
        {tab !== TAB.COLLECTION && <div className="border-b border-hairline" />}
      </header>

      <main className="max-w-3xl mx-auto px-5 pt-5">
        {error && (
          <div className="rounded-xl bg-clay-500/10 text-clay-600 text-sm px-4 py-3 mb-4">
            {error}
          </div>
        )}

        <ErrorBoundary resetKey={tab}>
        <AnimatePresence mode="wait">
          {/* ─────────── Sammlung ─────────── */}
          {tab === TAB.COLLECTION && (
            <motion.div
              key="collection"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              <SwipeArea onPrev={() => !openGroup && stepKind(-1)} onNext={() => !openGroup && stepKind(1)} className="min-h-[60vh]">
              <motion.div
                key={kind}
                initial={{ opacity: 0, x: kindDir * 40 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              >
              {/* Hinweis auf migrierte Einträge ohne technische Daten */}
              {pending.total > 0 && kind === KIND.WATCHES && pending.watches > 0 && (
                <div className="rounded-2xl bg-amber-400/10 px-4 py-3 mb-6">
                  <p className="text-sm text-ink-800">
                    {pending.watches === 1
                      ? "Eine Uhr wurde aus der Kleidungs-Garderobe übernommen und wartet noch auf die KI-Erfassung."
                      : `${pending.watches} Uhren wurden aus der Kleidungs-Garderobe übernommen und warten noch auf die KI-Erfassung.`}{" "}
                    Öffne sie und tippe auf „Jetzt per KI erfassen".
                  </p>
                </div>
              )}
              {pending.total > 0 && kind === KIND.ACCESSORIES && pending.accessories > 0 && (
                <div className="rounded-2xl bg-amber-400/10 px-4 py-3 mb-6">
                  <p className="text-sm text-ink-800">
                    {pending.accessories === 1
                      ? "Ein Accessoire wurde aus der Kleidungs-Garderobe übernommen und wartet noch auf die KI-Erfassung."
                      : `${pending.accessories} Accessoires wurden aus der Kleidungs-Garderobe übernommen und warten noch auf die KI-Erfassung.`}{" "}
                    Öffne es und tippe auf „Jetzt per KI erfassen".
                  </p>
                </div>
              )}

              {/* ── Kleidung ── */}
              {kind === KIND.CLOTHING && (
                <>
                  {loading && <Loading />}

                  {!loading && items.length === 0 && (
                    <EmptyShelf
                      title="Deine Garderobe ist noch leer"
                      text="Fotografiere dein erstes Teil. Kategorie, Farbe und Material erkennt die KI, du bestätigst nur."
                    />
                  )}

                  {!loading && items.length > 0 && (
                    <>
                      {!openGroup && !searchQuery && (
                        <>
                          <p className="mb-4 font-display text-[19px] italic text-ink-700">{greetingFor(user.name)}</p>
                          <OutfitGenerator
                            meta={meta}
                            useAiImages={useAiImages}
                            onItemClick={(id) => {
                              const item = items.find((it) => it.id === id);
                              if (item) setSelectedItem(item);
                            }}
                            onWatchClick={(id) => {
                              const w = watches.find((it) => it.id === id);
                              if (w) setSelectedWatch(w);
                            }}
                            onAccessoryClick={(id) => {
                              const a = accessories.find((it) => it.id === id);
                              if (a) setSelectedAccessory(a);
                            }}
                            onFragranceClick={(id) => {
                              const f = fragrances.find((it) => it.id === id);
                              if (f) setSelectedFragrance(f);
                            }}
                            onExport={(outfit) => {
                              setOutfitBuilderPrefill(outfit);
                              setOutfitBuilderOpen(true);
                              setTab(TAB.OUTFITS);
                            }}
                          />
                          <ImageSourceToggle useAiImages={useAiImages} setUseAiImages={setUseAiImages} />
                        </>
                      )}
                      <Shelf
                        kind="clothing"
                        allTitle="Deine Garderobe"
                        favorites={grouped.favorites}
                        groups={grouped.groups}
                        useAiImages={useAiImages}
                        viewMode={viewMode}
                        setViewMode={setViewMode}
                        onSelect={setSelectedItem}
                        openGroup={openGroup}
                        setOpenGroup={setOpenGroup}
                        searchQuery={searchQuery}
                      />
                    </>
                  )}
                </>
              )}

              {/* ── Uhren ── */}
              {kind === KIND.WATCHES && (
                <CollectionView
                  kind="watch"
                  entries={fuzzySearch(watches, searchQuery)}
                  meta={meta}
                  loading={loading}
                  viewMode={viewMode}
                  setViewMode={setViewMode}
                  useAiImages={useAiImages}
                  setUseAiImages={setUseAiImages}
                  onSelect={setSelectedWatch}
                  openGroup={openGroup}
                  setOpenGroup={setOpenGroup}
                  searchQuery={searchQuery}
                  onSelectId={(id) => {
                    const w = watches.find((it) => it.id === id);
                    if (w) setSelectedWatch(w);
                  }}
                />
              )}

              {/* ── Accessoires ── */}
              {kind === KIND.ACCESSORIES && (
                <CollectionView
                  kind="accessory"
                  entries={fuzzySearch(accessories, searchQuery)}
                  meta={meta}
                  loading={loading}
                  viewMode={viewMode}
                  setViewMode={setViewMode}
                  useAiImages={useAiImages}
                  setUseAiImages={setUseAiImages}
                  onSelect={setSelectedAccessory}
                  openGroup={openGroup}
                  setOpenGroup={setOpenGroup}
                  searchQuery={searchQuery}
                  onSelectId={(id) => {
                    const a = accessories.find((it) => it.id === id);
                    if (a) setSelectedAccessory(a);
                  }}
                />
              )}

              {/* ── Düfte ── */}
              {kind === KIND.FRAGRANCES && (
                <CollectionView
                  kind="fragrance"
                  entries={fuzzySearch(fragrances, searchQuery)}
                  meta={meta}
                  loading={loading}
                  viewMode={viewMode}
                  setViewMode={setViewMode}
                  useAiImages={useAiImages}
                  setUseAiImages={setUseAiImages}
                  onSelect={setSelectedFragrance}
                  openGroup={openGroup}
                  setOpenGroup={setOpenGroup}
                  searchQuery={searchQuery}
                  onSelectId={(id) => {
                    const f = fragrances.find((it) => it.id === id);
                    if (f) setSelectedFragrance(f);
                  }}
                />
              )}
              </motion.div>
              </SwipeArea>
            </motion.div>
          )}

          {/* ─────────── Outfits ─────────── */}
          {tab === TAB.OUTFITS && (
            <motion.div
              key="outfits"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              <SavedOutfits
                items={items}
                watches={watches}
                fragrances={fragrances}
                accessories={accessories}
                meta={meta}
                useAiImages={useAiImages}
              />
            </motion.div>
          )}

          {/* ─────────── Shopping ─────────── */}
          {tab === TAB.SHOPPING && (
            <motion.div
              key="shopping"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              <Shopping
                items={items}
                meta={meta}
                watches={watches}
                fragrances={fragrances}
                accessories={accessories}
                useAiImages={useAiImages}
                onOpen={(kind, entry) => ({ item: setSelectedItem, watch: setSelectedWatch, accessory: setSelectedAccessory, fragrance: setSelectedFragrance })[kind]?.(entry)}
                onBuy={(purchase) => {
                  setBuying(purchase);
                  setAddOpen(true);
                }}
              />
            </motion.div>
          )}

          {/* ─────────── Chat ─────────── */}
          {tab === TAB.CHAT && (
            <motion.div
              key="chat"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              // Seite minus Kopf, Abstand und Leiste; der Kopf wächst um den Notch über 0.75rem hinaus
              style={{ height: "calc(100dvh - 9.5rem - env(safe-area-inset-bottom) - max(0px, env(safe-area-inset-top) - 0.75rem))" }}
            >
              <Chat hasWatches={watches.length > 0} hasFragrances={fragrances.length > 0} />
            </motion.div>
          )}
        </AnimatePresence>
        </ErrorBoundary>
      </main>

      {/* Kontextsensitiver Add-Button */}
      <AnimatePresence>
        {tab === TAB.COLLECTION && (
          <motion.button
            key={kind}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            onClick={() => setAddOpen(true)}
            whileTap={{ scale: 0.92 }}
            className="fixed bottom-[calc(88px+env(safe-area-inset-bottom))] right-5 z-40 bg-ink-900 text-paper rounded-full shadow-[0_10px_30px_-8px_rgba(28,25,22,0.55)] pl-4 pr-5 h-12 text-[14px] font-medium flex items-center gap-2 transition"
          >
            <Plus size={18} /> {ADD_LABEL[kind]}
          </motion.button>
        )}
        {tab === TAB.OUTFITS && (
          <motion.button
            key="new-outfit"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            onClick={() => { setOutfitBuilderPrefill(null); setOutfitBuilderOpen(true); }}
            whileTap={{ scale: 0.92 }}
            className="fixed bottom-[calc(88px+env(safe-area-inset-bottom))] right-5 z-40 bg-ink-900 text-paper rounded-full shadow-[0_10px_30px_-8px_rgba(28,25,22,0.55)] pl-4 pr-5 h-12 text-[14px] font-medium flex items-center gap-2 transition"
          >
            <Plus size={18} /> Outfit erstellen
          </motion.button>
        )}
      </AnimatePresence>

      {/* Globaler OutfitBuilder (für Export aus OutfitGenerator) */}
      <OutfitBuilder
        open={outfitBuilderOpen}
        onClose={() => { setOutfitBuilderOpen(false); setOutfitBuilderPrefill(null); }}
        onSaved={(outfit) => window.dispatchEvent(new CustomEvent(OUTFIT_SAVED_EVENT, { detail: outfit }))}
        items={items}
        watches={watches}
        fragrances={fragrances}
        accessories={accessories}
        meta={meta}
        useAiImages={useAiImages}
        prefill={outfitBuilderPrefill}
      />

      {/* Bottom-Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-paper/95 backdrop-blur-md border-t border-hairline pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-3xl mx-auto flex">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={active ? "page" : undefined}
                className="flex-1 relative pt-3 pb-2.5 flex flex-col items-center gap-1 transition min-w-0"
              >
                {active && (
                  <motion.span
                    layoutId="tab-indicator"
                    className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-7 bg-ink-900"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <t.Icon size={21} strokeWidth={active ? 1.9 : 1.5} className={active ? "text-ink-900" : "text-ink-700/40"} />
                <span className={`text-[10.5px] font-medium truncate w-full px-1 ${active ? "text-ink-900" : "text-ink-700/45"}`}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Erfassung: Kleidung bzw. Uhren/Düfte */}
      {meta && addKind === "clothing" && (
        <AddItem
          open={addOpen}
          onClose={closeAdd}
          meta={meta}
          seed={buying?.seed}
          onCreated={(item) => {
            setItems((prev) => [item, ...prev]);
            buying?.onDone?.();
          }}
        />
      )}
      {meta && addKind !== "clothing" && (
        <AddCollectionItem
          open={addOpen}
          kind={addKind}
          onClose={closeAdd}
          meta={meta}
          seed={buying?.seed}
          onCreated={(entry) => {
            if (addKind === "watch") addWatch(entry);
            else if (addKind === "accessory") addAccessory(entry);
            else addFragrance(entry);
            buying?.onDone?.();
          }}
        />
      )}

      {/* Detail-Ansichten */}
      {meta && (
        <ItemDetail
          item={selectedItem}
          meta={meta}
          useAiImages={useAiImages}
          onClose={() => setSelectedItem(null)}
          onDeleted={(id) => {
            setItems((prev) => prev.filter((i) => i.id !== id));
            setSelectedItem(null);
          }}
          onUpdated={(updated) => {
            setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
            setSelectedItem(updated);
          }}
        />
      )}

      <WatchDetail
        watch={selectedWatch}
        meta={meta}
        onClose={() => setSelectedWatch(null)}
        onDeleted={(id) => {
          setWatches((prev) => prev.filter((w) => w.id !== id));
          setSelectedWatch(null);
          refreshPending();
        }}
        onUpdated={(raw) => {
          const updated = freshImages(raw);
          addWatch(updated);
          setSelectedWatch(updated);
          refreshPending();
        }}
      />

      <AccessoryDetail
        accessory={selectedAccessory}
        meta={meta}
        onClose={() => setSelectedAccessory(null)}
        onDeleted={(id) => {
          setAccessories((prev) => prev.filter((a) => a.id !== id));
          setSelectedAccessory(null);
          refreshPending();
        }}
        onUpdated={(raw) => {
          const updated = freshImages(raw);
          addAccessory(updated);
          setSelectedAccessory(updated);
          refreshPending();
        }}
      />

      <FragranceDetail
        fragrance={selectedFragrance}
        meta={meta}
        onClose={() => setSelectedFragrance(null)}
        onDeleted={(id) => {
          setFragrances((prev) => prev.filter((f) => f.id !== id));
          setSelectedFragrance(null);
          refreshPending();
        }}
        onUpdated={(raw) => {
          const updated = freshImages(raw);
          addFragrance(updated);
          setSelectedFragrance(updated);
          refreshPending();
        }}
      />

      {/* Konto */}
      <AccountMenu
        open={accountOpen}
        anchorRef={accountRef}
        user={user}
        onClose={closeAccount}
        onOpenProfile={() => setProfileOpen(true)}
        onOpenAnalytics={() => setAnalyticsOpen(true)}
        onLogout={logout}
      />

      <ConfirmHost />

      {/* Profil als eigene Seite über allem, damit es kein eigener Tab sein muss */}
      <AnimatePresence>
        {profileOpen && <Profile user={user} onUpdated={setUser} onClose={() => setProfileOpen(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {analyticsOpen && (
          <Analytics
            onClose={() => setAnalyticsOpen(false)}
            hasWatches={watches.length > 0}
            hasFragrances={fragrances.length > 0}
            hasAccessories={accessories.length > 0}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
