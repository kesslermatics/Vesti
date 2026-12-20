import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Camera, Check, Images, Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { useLayer } from "../layers";

// Der Hinzufügen-Ablauf wie eine Annahme in der Boutique: Fotos auflegen, Vesti sieht sich das
// Stück an, du prüfst das Etikett, dann wandert es in den Schrank. Gemeinsam für Kleidung,
// Uhren, Düfte und Accessoires.

export const MAX_IMAGES = 6;
const STEPS = ["Fotos", "Erkennen", "Prüfen"];

/** Bilder sammeln: Hinzufügen, Entfernen, Hauptbild wählen. */
export function useImagePicker() {
  const [images, setImages] = useState([]); // [{ file, url, id }]

  function add(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    addFiles(files);
  }
  // Auch von außen: z. B. das Bild eines Wunsches, der gekauft wurde
  function addFiles(files) {
    if (!files?.length) return;
    setImages((prev) => [
      ...prev,
      ...files.slice(0, MAX_IMAGES - prev.length).map((file) => ({
        file,
        url: URL.createObjectURL(file),
        id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
      })),
    ]);
  }
  function remove(id) {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((i) => i.id !== id);
    });
  }
  function makePrimary(id) {
    setImages((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      if (idx <= 0) return prev;
      const copy = [...prev];
      const [picked] = copy.splice(idx, 1);
      return [picked, ...copy];
    });
  }
  function clear() {
    setImages((prev) => {
      prev.forEach((img) => URL.revokeObjectURL(img.url));
      return [];
    });
  }
  return { images, add, addFiles, remove, makePrimary, clear };
}

/** Rahmen: Kopf mit Titel und den drei Schritten, Inhalt, Fußleiste mit der Hauptaktion. */
export function AddShell({ open, title, step, onClose, error, footer, children }) {
  const index = step === "capture" ? 0 : step === "analyzing" ? 1 : 2;
  const layerRef = useLayer(open, onClose);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={layerRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="fixed inset-0 z-50 flex flex-col bg-paper outline-none"
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 28 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flex-shrink-0 bg-paper/90 backdrop-blur-md" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
            <div className="mx-auto flex max-w-lg items-center gap-3 px-5 pt-2">
              <h2 className="min-w-0 flex-1 truncate font-display text-[28px] font-semibold leading-tight text-ink-900">{title}</h2>
              <button onClick={onClose} aria-label="Schließen" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-ink-900 hover:bg-linen">
                <X size={20} />
              </button>
            </div>
            {step !== "done" && (
              <ol className="mx-auto mt-2 grid max-w-lg grid-cols-3 gap-2 px-5 pb-3">
                {STEPS.map((label, i) => (
                  <li key={label}>
                    <div className="relative h-[2px] overflow-hidden bg-hairline">
                      <motion.span
                        className="absolute inset-y-0 left-0 bg-ink-900"
                        initial={false}
                        animate={{ width: i < index ? "100%" : i === index ? "45%" : "0%" }}
                        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </div>
                    <p className={`label-caps mt-1.5 transition-colors ${i <= index ? "text-ink-900" : "text-muted/70"}`}>{label}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto max-w-lg px-5 pb-8 pt-3">
              <AnimatePresence>
                {error && (
                  <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>
              <AnimatePresence mode="wait">{children}</AnimatePresence>
            </div>
          </div>

          {footer && (
            <div className="flex-shrink-0 border-t border-hairline bg-paper/95 px-5 pt-3 backdrop-blur-md" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.85rem)" }}>
              <div className="mx-auto flex max-w-lg items-center gap-2">{footer}</div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const stepMotion = {
  initial: { opacity: 0, x: 24 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -24 },
  transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
};

/** Schritt 1: Die Foto-Plätze sind zugleich die Tipps – Vorderseite, Rückseite, Etikett … */
export function CaptureStep({ picker, intro, slots, hint, onHint, hintPlaceholder }) {
  const { images, add, remove, makePrimary } = picker;
  const total = Math.min(MAX_IMAGES, Math.max(slots.length, images.length + 1));
  const galleryRef = useRef(null);
  const cameraRef = useRef(null);

  return (
    <motion.div key="capture" {...stepMotion} className="space-y-6">
      <p className="font-display text-[19px] italic leading-snug text-ink-700">{intro}</p>

      <div className="grid grid-cols-3 gap-x-3 gap-y-4">
        {Array.from({ length: total }).map((_, i) => {
          const img = images[i];
          const slot = slots[i];
          return (
            <div key={img?.id || `slot-${i}`}>
              <AnimatePresence mode="popLayout" initial={false}>
                {img ? (
                  <motion.div
                    key={img.id}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="relative aspect-square overflow-hidden rounded-[18px] bg-[#efede8]"
                  >
                    <img src={img.url} alt={`Aufnahme ${i + 1}`} className="h-full w-full object-contain" />
                    <button onClick={() => remove(img.id)} aria-label="Foto entfernen" className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-paper/90 text-ink-900 shadow-sm">
                      <X size={14} />
                    </button>
                  </motion.div>
                ) : (
                  <motion.button
                    key={`empty-${i}`}
                    layout
                    onClick={() => galleryRef.current?.click()}
                    className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-[18px] border border-dashed border-ink-900/20 text-muted transition hover:border-ink-900/40 hover:text-ink-900"
                  >
                    <span className="text-[22px] font-light leading-none">+</span>
                  </motion.button>
                )}
              </AnimatePresence>
              <div className="mt-1.5 min-h-[30px] text-center">
                {img && i === 0 ? (
                  <p className="label-caps text-ink-900">Hauptbild</p>
                ) : img ? (
                  <button onClick={() => makePrimary(img.id)} className="text-[12px] text-muted underline decoration-hairline underline-offset-2 hover:text-ink-900">Als Hauptbild</button>
                ) : (
                  <>
                    <p className="text-[12.5px] font-medium leading-tight text-ink-800">{slot?.label || "Weiteres Foto"}</p>
                    {slot?.hint && <p className="text-[11px] leading-tight text-muted">{slot.hint}</p>}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {images.length < MAX_IMAGES && (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => cameraRef.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-full border border-ink-900 text-[14px] font-medium text-ink-900">
            <Camera size={17} /> Foto aufnehmen
          </button>
          <button onClick={() => galleryRef.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-full border border-hairline text-[14px] font-medium text-ink-900 hover:border-ink-900/40">
            <Images size={17} /> Aus der Galerie
          </button>
        </div>
      )}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={add} />
      <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={add} />

      <AnimatePresence>
        {images.length > 0 && (
          <motion.label initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="block">
            <span className="label-caps text-muted">Hinweis für Vesti <span className="normal-case tracking-normal text-muted/70">optional</span></span>
            <input
              value={hint}
              onChange={(e) => onHint(e.target.value)}
              placeholder={hintPlaceholder}
              className="mt-1 w-full border-b border-ink-900/30 bg-transparent py-2 text-[16px] text-ink-900 outline-none placeholder:text-muted/60 focus:border-ink-900"
            />
          </motion.label>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/**
 * Schritt 2: Die Fotos liegen wie Abzüge übereinander, ein feiner Lichtstreifen fährt über das
 * oberste – darunter, was Vesti gerade tut. `rows`: [{ label, state: "done"|"active"|"todo", result }]
 */
export function AnalyzingStep({ images, rows, note }) {
  const reduce = useReducedMotion();
  return (
    <motion.div key="analyzing" {...stepMotion} className="space-y-8 pt-2">
      <div className="relative mx-auto h-56 w-48">
        {images.slice(0, 3).reverse().map((img, ri, arr) => {
          const i = arr.length - 1 - ri; // 0 = oben
          return (
            <motion.div
              key={img.id}
              className="absolute inset-0 bg-white p-2 pb-8 shadow-[0_18px_40px_-20px_rgba(28,25,22,0.5)]"
              initial={{ rotate: 0, y: 10, opacity: 0 }}
              animate={{ rotate: i === 0 ? -1.5 : i === 1 ? -7 : 6, y: i * 4, opacity: 1 }}
              transition={{ delay: (arr.length - ri) * 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="relative h-full w-full overflow-hidden bg-[#efede8]">
                <img src={img.url} alt="" className="h-full w-full object-contain" />
                {i === 0 && !reduce && (
                  <motion.span
                    className="absolute inset-x-0 h-16"
                    style={{ background: "linear-gradient(180deg, transparent, rgba(255,255,255,0.65), transparent)" }}
                    animate={{ top: ["-30%", "100%"] }}
                    transition={{ repeat: Infinity, duration: 2.2, ease: "easeInOut" }}
                  />
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      <ol className="space-y-4">
        {rows.map((row, i) => (
          <li key={row.label} className="flex items-start gap-3.5">
            <span className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border text-[11px] tabular-nums transition ${
              row.state === "done" ? "border-ink-900 bg-ink-900 text-paper" : row.state === "active" ? "border-ink-900 text-ink-900" : "border-hairline text-muted"
            }`}>
              {row.state === "done" ? <Check size={13} /> : row.state === "active" ? <Loader2 size={13} className="animate-spin" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={`font-display text-[19px] leading-snug transition-colors ${row.state === "todo" ? "text-muted/70" : "text-ink-900"}`}>{row.label}</p>
              {row.result && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="truncate text-[13px] text-muted">{row.result}</motion.p>}
            </div>
          </li>
        ))}
      </ol>

      {note && <p className="text-center text-[12.5px] text-muted">{note}</p>}
    </motion.div>
  );
}

/** Kopf von Schritt 3: das Studiofoto groß, umschaltbar auf das eigene Foto, neu erstellbar. */
export function StudioPreview({ aiImage, original, photos, regenerating, onRegenerate }) {
  const [showOriginal, setShowOriginal] = useState(false);
  useEffect(() => { setShowOriginal(false); }, [aiImage]);
  const src = aiImage && !showOriginal ? `data:${aiImage.mime};base64,${aiImage.base64}` : original;

  return (
    <div>
      <div className={`relative aspect-square overflow-hidden rounded-[26px] ${aiImage && !showOriginal ? "" : "bg-[#efede8]"}`}>
        <AnimatePresence mode="wait">
          <motion.img key={src} src={src} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="absolute inset-0 h-full w-full object-contain" />
        </AnimatePresence>
        <AnimatePresence>
          {regenerating && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-paper/70 backdrop-blur-sm">
              <div className="relative h-px w-32 overflow-hidden bg-hairline">
                <motion.span className="absolute inset-y-0 w-1/3 bg-ink-900" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.3, ease: "easeInOut" }} />
              </div>
              <p className="font-display text-[17px] italic text-ink-700">Das Studiofoto entsteht …</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-3 flex items-center gap-4">
        {aiImage ? (
          <div className="flex gap-4" role="tablist">
            {[["Studio", false], ["Dein Foto", true]].map(([label, orig]) => (
              <button key={label} role="tab" aria-selected={showOriginal === orig} onClick={() => setShowOriginal(orig)} className="relative pb-1">
                <span className={`label-caps transition-colors ${showOriginal === orig ? "text-ink-900" : "text-muted/70"}`}>{label}</span>
                {showOriginal === orig && <motion.span layoutId="studio-toggle" className="absolute inset-x-0 bottom-0 h-px bg-ink-900" />}
              </button>
            ))}
          </div>
        ) : (
          <p className="label-caps text-muted">Dein Foto</p>
        )}
        <button onClick={onRegenerate} disabled={regenerating} className="ml-auto flex items-center gap-1.5 text-[13px] font-medium text-ink-900 disabled:opacity-50">
          {aiImage ? <RefreshCw size={14} /> : <Sparkles size={14} />} {aiImage ? "Neu erstellen" : "Studiofoto erstellen"}
        </button>
      </div>

      {photos.length > 1 && (
        <div className="rail -mx-5 mt-4 flex gap-2 overflow-x-auto px-5">
          {photos.map((img, i) => (
            <img key={img.id} src={img.url} alt={`Aufnahme ${i + 1}`} className={`h-16 w-16 flex-shrink-0 rounded-xl bg-[#efede8] object-contain ${i === 0 ? "ring-1 ring-ink-900" : ""}`} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Wie sicher die Erkennung ist – ehrlich, aber ruhig. */
export function RecognitionNote({ identified, text, confidence }) {
  return (
    <div className={`border-l-2 pl-4 ${identified ? "border-ink-900" : "border-clay-500"}`}>
      <p className={`label-caps ${identified ? "text-ink-900" : "text-clay-600"}`}>{identified ? "Erkannt" : "Bitte prüfen"}</p>
      <p className="mt-1 text-[14.5px] leading-relaxed text-ink-800">{text}</p>
      {confidence && <p className="mt-0.5 text-[12.5px] text-muted">Sicherheit der Erkennung: {confidence}</p>}
    </div>
  );
}

export function ConfirmStep({ children }) {
  return <motion.div key="confirm" {...stepMotion} className="space-y-9">{children}</motion.div>;
}

/** Der Abschluss: das Stück wandert in den Schrank. Ein kurzer, seltener Moment. */
export function DoneStep({ image, name, place }) {
  const reduce = useReducedMotion();
  return (
    <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }} className="flex flex-col items-center pt-10 text-center">
      <motion.div
        initial={reduce ? { opacity: 0 } : { scale: 1.15, opacity: 0, y: -20 }}
        animate={reduce ? { opacity: 1 } : { scale: [1.15, 1, 0.94], opacity: 1, y: 0 }}
        transition={{ default: { duration: 0.35, ease: "easeOut" }, scale: { duration: 0.7, times: [0, 0.55, 1], ease: [0.22, 1, 0.36, 1] } }}
        className="relative h-56 w-56 overflow-hidden rounded-[26px] bg-[#efede8]"
      >
        {image && <img src={image} alt="" className="h-full w-full object-contain" />}
      </motion.div>
      <motion.span
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ delay: 0.3, type: "spring", stiffness: 420, damping: 18 }}
        className="-mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-ink-900 text-paper ring-4 ring-paper"
      >
        <Check size={22} />
      </motion.span>
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.3 }}>
        <p className="label-caps mt-5 text-muted">{place}</p>
        <p className="mt-1 font-display text-[28px] font-semibold leading-tight text-ink-900">{name}</p>
      </motion.div>
    </motion.div>
  );
}

/** Die schwarze Hauptaktion in der Fußleiste. */
export function PrimaryButton({ onClick, disabled, busy, children }) {
  return (
    <motion.button whileTap={{ scale: 0.98 }} onClick={onClick} disabled={disabled || busy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper disabled:opacity-40">
      {busy && <Loader2 size={17} className="animate-spin" />}{children}
    </motion.button>
  );
}

export function SecondaryButton({ onClick, children }) {
  return <button onClick={onClick} className="h-12 rounded-full px-5 text-[15px] font-medium text-ink-700 hover:bg-linen">{children}</button>;
}

/** Fehlermeldung der KI in verständliche Worte. */
export function friendlyError(err, fallback = "Die Erkennung hat nicht geklappt.") {
  const msg = err?.message || "";
  if (msg.toLowerCase().includes("demand") || msg.includes("503") || msg.includes("502")) return "Die KI ist gerade überlastet – versuch es in ein paar Sekunden noch einmal.";
  return msg || fallback;
}
