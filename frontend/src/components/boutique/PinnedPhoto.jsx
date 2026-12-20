import { useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useLayer } from "../layers";

/**
 * Die Anprobe als Polaroid am Moodboard. Während das Bild entsteht, "entwickelt" es sich im
 * Rahmen; sobald es da ist, fällt es leicht schräg herein, pendelt aus und wird mit einem
 * Streifen Tape festgeklebt. Antippen zeigt es groß. Ein seltener Moment, darum darf er wirken.
 */
export default function PinnedPhoto({ src, loading, caption, tilt = -2, arrive = true }) {
  const reduce = useReducedMotion();
  const [zoom, setZoom] = useState(false);
  if (!src && !loading) return null;

  return (
    <div className="flex justify-center py-3">
      <AnimatePresence mode="wait">
        {loading && !src ? (
          <motion.div
            key="developing"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, rotate: tilt }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            className="w-[78%] max-w-[300px] bg-white p-2.5 pb-11 shadow-[0_18px_40px_-18px_rgba(28,25,22,0.45)]"
          >
            <div className="relative aspect-[3/4] overflow-hidden bg-[#ece8e1]">
              {/* Das Bild entwickelt sich: ein weicher Schimmer wandert durch den Rahmen */}
              <motion.span
                className="absolute inset-0"
                style={{ background: "linear-gradient(110deg, transparent 20%, rgba(255,255,255,0.75) 45%, transparent 70%)" }}
                animate={reduce ? {} : { x: ["-100%", "100%"] }}
                transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
              />
              <motion.span
                className="absolute inset-0 bg-gradient-to-b from-[#d9d3c8] to-[#efebe4]"
                animate={reduce ? {} : { opacity: [0.35, 0.7, 0.35] }}
                transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
              />
            </div>
            <p className="mt-3 text-center font-display text-[16px] italic text-muted">Die Anprobe wird fotografiert …</p>
          </motion.div>
        ) : (
          <motion.figure
            key={src}
            // `arrive`: frisch erzeugt fällt das Foto herein; eine schon gespeicherte Anprobe liegt einfach da
            initial={!arrive ? { opacity: 1, rotate: tilt } : reduce ? { opacity: 0 } : { opacity: 0, y: -46, rotate: tilt - 9, scale: 1.06 }}
            animate={!arrive || reduce ? { opacity: 1, rotate: tilt } : { opacity: 1, y: 0, scale: 1, rotate: [tilt - 9, tilt + 1.2, tilt - 0.6, tilt] }}
            transition={reduce ? { duration: 0.3 } : {
              // Fallen und Landen weich; nur die Drehung pendelt nach.
              default: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
              rotate: { duration: 1.1, times: [0, 0.55, 0.8, 1], ease: "easeOut" },
            }}
            className="relative w-[78%] max-w-[300px] cursor-zoom-in bg-white p-2.5 pb-3 shadow-[0_24px_50px_-20px_rgba(28,25,22,0.55)]"
            role="button"
            tabIndex={0}
            aria-label="Anprobe groß ansehen"
            onClick={() => setZoom(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setZoom(true);
              }
            }}
          >
            {/* Das Tape klebt das Foto zum Schluss fest */}
            <span aria-hidden="true" className="absolute -top-3.5 left-1/2 h-7 w-24 -translate-x-1/2 rotate-[-4deg]">
              <motion.span
                initial={reduce || !arrive ? false : { scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ delay: reduce ? 0 : 0.85, duration: 0.35, ease: "easeOut" }}
                className="block h-full w-full origin-left bg-[#e8dcc6]/85 shadow-sm"
                style={{ backgroundImage: "repeating-linear-gradient(90deg, rgba(255,255,255,0.18) 0 3px, transparent 3px 7px)" }}
              />
            </span>
            <img src={src} alt={caption ? `Anprobe: ${caption}` : "Anprobe"} width={900} height={1600} className="block h-auto w-full" />
            {caption && <figcaption className="mt-2.5 px-1 text-center font-display text-[17px] italic leading-tight text-ink-800">{caption}</figcaption>}
          </motion.figure>
        )}
      </AnimatePresence>

      {zoom && src && <Zoom src={src} onClose={() => setZoom(false)} />}
    </div>
  );
}

/** Die Anprobe groß: Antippen, Escape oder Zurück schließen. */
function Zoom({ src, onClose }) {
  const layerRef = useLayer(true, onClose);
  return createPortal(
    <motion.div
      ref={layerRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Anprobe"
      className="fixed inset-0 z-[95] flex items-center justify-center overscroll-contain bg-ink-900/85 p-4 outline-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onClick={onClose}
    >
      <button aria-label="Schließen" className="absolute right-4 flex h-11 w-11 items-center justify-center rounded-full bg-paper/15 text-paper" style={{ top: "max(env(safe-area-inset-top), 1rem)" }}>
        <X size={20} />
      </button>
      <motion.img initial={{ scale: 0.94 }} animate={{ scale: 1 }} src={src} alt="Anprobe" className="max-h-full max-w-full rounded-lg object-contain" />
    </motion.div>,
    document.body
  );
}
