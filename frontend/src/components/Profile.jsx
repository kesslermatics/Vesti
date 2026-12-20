import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Copy, HelpCircle, KeyRound, Loader2 } from "lucide-react";
import { api } from "../api";
import { TextField } from "./Field";
import Picker from "./boutique/Picker";
import { useLayer } from "./layers";

// Das Profil als Maßkarte beim Schneider: oben dein Name, dann die Maße mit gepunkteter Linie
// bis zum Wert, darunter Größen und Vorlieben. Gespeichert wird unten in der festen Leiste.

const initialsOf = (user, name) =>
  (name || user.name || user.email || "?").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");

/** Fortschritt als Maßband: ein Strich pro Maß, ausgefüllt was erfasst ist. */
function Tape({ filled, total }) {
  return (
    <div>
      <div className="relative h-7 overflow-hidden rounded-[6px] border border-[#d9cfbf] bg-[#f3ecdf]">
        <motion.div
          className="absolute inset-y-0 left-0 bg-[#e2d3b6]"
          initial={false}
          animate={{ width: `${total ? (filled / total) * 100 : 0}%` }}
          transition={{ type: "spring", stiffness: 160, damping: 26 }}
        />
        {Array.from({ length: total * 4 + 1 }).map((_, i) => (
          <span
            key={i}
            className="absolute top-0 w-px bg-ink-900/35"
            style={{ left: `${(i / (total * 4)) * 100}%`, height: i % 4 === 0 ? "55%" : "28%" }}
          />
        ))}
      </div>
      <p className="mt-2 text-[13px] text-muted">
        <span className="font-semibold tabular-nums text-ink-900">{filled}</span> von <span className="tabular-nums">{total}</span> Maßen erfasst – je mehr, desto genauer die Größenberatung.
      </p>
    </div>
  );
}

/** Eine Zeile der Maßkarte: Bezeichnung … Wert Einheit, mit aufklappbarer Messanleitung. */
function MeasureRow({ field, value, onChange, helpOpen, onHelp }) {
  return (
    <div className="py-2.5">
      <div className="flex items-end gap-2">
        <label htmlFor={`m-${field.key}`} className="flex-shrink-0 text-[15px] text-ink-900">{field.label}</label>
        <button onClick={onHelp} aria-label={`So misst du: ${field.label}`} aria-expanded={helpOpen} className={`mb-0.5 flex-shrink-0 transition ${helpOpen ? "text-ink-900" : "text-muted/70 hover:text-ink-900"}`}>
          <HelpCircle size={15} strokeWidth={1.7} />
        </button>
        <span className="mb-1.5 min-w-[12px] flex-1 border-b border-dotted border-ink-900/30" />
        <input
          id={`m-${field.key}`}
          type="number"
          inputMode="decimal"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder="–"
          style={{ width: `${Math.max(2, String(value ?? "").length + 1.2)}ch` }}
          className="min-w-0 flex-shrink-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none border-b border-transparent bg-transparent text-right text-[16px] font-medium tabular-nums text-ink-900 outline-none placeholder:text-muted/50 focus:border-ink-900"
        />
        <span className="w-6 flex-shrink-0 pb-px text-[13px] text-muted">{field.unit}</span>
      </div>
      <AnimatePresence>
        {helpOpen && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="mt-2 border-l-2 border-ink-900/20 pl-3">
              <p className="font-display text-[16.5px] italic leading-snug text-ink-700">{field.how}</p>
              {field.tip && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">Tipp: {field.tip}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Section({ title, note, children }) {
  return (
    <section>
      <h3 className="label-caps border-b border-hairline pb-2 text-ink-900">{title}</h3>
      {note && <p className="mt-2 text-[13px] leading-relaxed text-muted">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Zugang für externe KI-Tools (MCP). Selten gebraucht, darum leise am Ende. */
function ApiKey() {
  const [exists, setExists] = useState(false);
  const [createdAt, setCreatedAt] = useState(null);
  const [fresh, setFresh] = useState(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  useEffect(() => {
    api.getApiKey().then((d) => { setExists(d.exists); setCreatedAt(d.created_at); }).catch(() => {});
  }, []);

  async function create() {
    setBusy(true);
    setError("");
    setFresh(null);
    try {
      const d = await api.createApiKey();
      setFresh(d.api_key);
      setExists(true);
      setCreatedAt(new Date().toISOString());
      setConfirmRevoke(false);
    } catch (e) {
      setError(e.message || "Der Schlüssel konnte nicht erstellt werden.");
    } finally {
      setBusy(false);
    }
  }
  async function revoke() {
    setBusy(true);
    setError("");
    try {
      await api.deleteApiKey();
      setExists(false);
      setCreatedAt(null);
      setFresh(null);
      setConfirmRevoke(false);
    } catch (e) {
      setError(e.message || "Der Schlüssel konnte nicht widerrufen werden.");
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!fresh) return;
    await navigator.clipboard.writeText(fresh);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Section title="Zugang für KI-Tools" note="Mit einem Schlüssel kannst du deine Vesti-Daten über MCP in Tools wie Claude oder ChatGPT einbinden. Er gilt unbegrenzt – bewahr ihn gut auf.">
      {error && <p className="mb-3 rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}

      <AnimatePresence>
        {fresh && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-4 rounded-[18px] border border-hairline bg-[#fbfaf7] p-4">
            <p className="label-caps text-ink-900">Dein neuer Schlüssel – nur jetzt sichtbar</p>
            <code className="mt-2 block select-all break-all rounded-xl bg-linen px-3 py-2.5 font-mono text-[12.5px] text-ink-900">{fresh}</code>
            <button onClick={copy} className="mt-3 flex h-10 items-center gap-2 rounded-full bg-ink-900 px-4 text-[13.5px] font-medium text-paper">
              {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Kopiert" : "Kopieren"}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {exists ? (
        <div className="flex items-center gap-3">
          <KeyRound size={18} strokeWidth={1.6} className="flex-shrink-0 text-ink-700" />
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] text-ink-900">Schlüssel aktiv</p>
            {createdAt && <p className="text-[12.5px] text-muted">erstellt am {new Date(createdAt).toLocaleDateString("de-DE")}</p>}
          </div>
          {confirmRevoke ? (
            <div className="flex items-center gap-3 text-[13px] font-medium">
              <button onClick={() => setConfirmRevoke(false)} className="text-ink-700">Abbrechen</button>
              <button onClick={revoke} disabled={busy} className="text-clay-600 disabled:opacity-50">{busy ? "…" : "Ja, widerrufen"}</button>
            </div>
          ) : (
            <div className="flex items-center gap-4 text-[13px] font-medium">
              <button onClick={create} disabled={busy} className="text-ink-900 disabled:opacity-50">Neu erstellen</button>
              <button onClick={() => setConfirmRevoke(true)} disabled={busy} className="text-clay-600 disabled:opacity-50">Widerrufen</button>
            </div>
          )}
        </div>
      ) : (
        <button onClick={create} disabled={busy} className="flex h-11 items-center gap-2 rounded-full border border-ink-900 px-5 text-[14px] font-medium text-ink-900 disabled:opacity-50">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} Schlüssel erstellen
        </button>
      )}
    </Section>
  );
}

export default function Profile({ user, onUpdated, onClose }) {
  const layerRef = useLayer(true, onClose);
  const [fields, setFields] = useState(null);
  const [name, setName] = useState(user.name || "");
  const [measurements, setMeasurements] = useState(user.measurements || {});
  const [sizes, setSizes] = useState(user.sizes || {});
  const [fitPreference, setFitPreference] = useState(user.fit_preference || "");
  const [bodyType, setBodyType] = useState(user.body_type || "");
  const [styleNotes, setStyleNotes] = useState(user.style_notes || "");
  const [openHelp, setOpenHelp] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getProfileFields().then(setFields).catch((e) => setError(e.message));
  }, []);

  const grouped = useMemo(() => {
    if (!fields) return [];
    const map = new Map();
    for (const f of fields.measurements) {
      if (!map.has(f.group)) map.set(f.group, []);
      map.get(f.group).push(f);
    }
    return [...map.entries()].map(([group, items]) => ({ group, items }));
  }, [fields]);

  const filled = Object.values(measurements).filter((v) => v !== "" && v != null).length;
  const total = fields?.measurements.length || 0;

  async function save() {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const cleanM = {};
      for (const [k, v] of Object.entries(measurements)) {
        if (v !== "" && v != null) {
          const n = Number(v);
          cleanM[k] = Number.isFinite(n) ? n : v;
        }
      }
      const cleanS = {};
      for (const [k, v] of Object.entries(sizes)) if (v !== "" && v != null) cleanS[k] = v;
      onUpdated(await api.updateProfile({ name, measurements: cleanM, sizes: cleanS, fit_preference: fitPreference, body_type: bodyType, style_notes: styleNotes }));
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
    } catch (err) {
      setError(err.message || "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div
      ref={layerRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Profil & Maße"
      className="fixed inset-0 z-50 flex flex-col bg-paper outline-none"
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex-shrink-0 bg-paper/90 backdrop-blur-md" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
        <div className="mx-auto flex max-w-lg items-center gap-2 px-4 py-2">
          <button onClick={onClose} aria-label="Zurück" className="flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
            <ArrowLeft size={20} />
          </button>
          <p className="flex-1 text-center font-display text-[19px] font-semibold text-ink-900">Profil & Maße</p>
          <span className="w-11" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-lg px-5 pb-6 pt-2">
          {!fields ? (
            <div className="py-24">
              <div className="relative mx-auto h-px w-40 overflow-hidden bg-hairline">
                <motion.span className="absolute inset-y-0 w-1/3 bg-ink-900" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }} />
              </div>
              {error && <p className="mt-4 text-center text-[13px] text-clay-600">{error}</p>}
            </div>
          ) : (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-10">
              {/* Wer */}
              <header className="flex items-center gap-4">
                <span className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-full border border-ink-900 font-display text-[26px] font-semibold text-ink-900">
                  {initialsOf(user, name)}
                </span>
                <div className="min-w-0 flex-1">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Dein Name"
                    aria-label="Name"
                    className="w-full border-b border-transparent bg-transparent font-display text-[30px] font-semibold leading-tight text-ink-900 outline-none placeholder:text-muted/50 hover:border-ink-900/20 focus:border-ink-900"
                  />
                  <p className="truncate text-[13px] text-muted">{user.email}</p>
                </div>
              </header>

              {error && <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13px] text-clay-600">{error}</p>}

              {/* Die Maßkarte */}
              <section>
                <h2 className="font-display text-[28px] font-semibold leading-tight text-ink-900">Deine Maßkarte</h2>
                <div className="mt-3"><Tape filled={filled} total={total} /></div>
                <div className="mt-6 rounded-[20px] border border-hairline bg-[#fbfaf7] px-5 py-3 shadow-[0_10px_30px_-18px_rgba(28,25,22,0.3)]">
                  {grouped.map((grp, gi) => (
                    <div key={grp.group} className={gi ? "mt-3 border-t border-hairline pt-4" : "pt-1"}>
                      <p className="label-caps text-muted">{grp.group}</p>
                      <div className="mt-1">
                        {grp.items.map((f) => (
                          <MeasureRow
                            key={f.key}
                            field={f}
                            value={measurements[f.key]}
                            onChange={(v) => setMeasurements((m) => ({ ...m, [f.key]: v }))}
                            helpOpen={openHelp === f.key}
                            onHelp={() => setOpenHelp(openHelp === f.key ? null : f.key)}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <Section title="Konfektionsgrößen">
                <div className="grid grid-cols-2 gap-x-5 gap-y-6">
                  {fields.sizes.map((f) => f.options ? (
                    <Picker key={f.key} label={f.label} value={sizes[f.key] ?? ""} onChange={(v) => setSizes((s) => ({ ...s, [f.key]: v }))} options={f.options} placeholder="–" />
                  ) : (
                    <TextField key={f.key} label={f.label} value={sizes[f.key] ?? ""} onChange={(v) => setSizes((s) => ({ ...s, [f.key]: v }))} placeholder={(f.placeholder || "").replace("z.B.", "z. B.")} />
                  ))}
                </div>
              </Section>

              <Section title="Vorlieben">
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-x-5">
                    <Picker label="Passform" value={fitPreference} onChange={setFitPreference} options={fields.fit_preferences} placeholder="Keine Angabe" />
                    <Picker label="Körpertyp" value={bodyType} onChange={setBodyType} options={fields.body_types} placeholder="Keine Angabe" />
                  </div>
                  <TextField label="Stil-Notizen" multiline value={styleNotes} onChange={setStyleNotes} placeholder="z. B. gedeckte Farben, kein Pink, lieber Naturmaterialien" />
                </div>
              </Section>

              <ApiKey />
            </motion.div>
          )}
        </div>
      </div>

      {fields && (
        <div className="flex-shrink-0 border-t border-hairline bg-paper/95 px-5 pt-3 backdrop-blur-md" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.85rem)" }}>
          <div className="mx-auto max-w-lg">
            <motion.button whileTap={{ scale: 0.98 }} onClick={save} disabled={saving} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper disabled:opacity-60">
              {saving ? <Loader2 size={17} className="animate-spin" /> : saved ? <Check size={17} /> : null}
              {saved ? "Gespeichert" : "Speichern"}
            </motion.button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
