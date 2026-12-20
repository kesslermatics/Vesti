import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLayer } from "./layers";

/**
 * Vestis eigene Rückfrage statt des System-Dialogs `confirm()`:
 *   if (!(await confirmDialog({ title: "„Hemd“ löschen?", confirmLabel: "Löschen" }))) return;
 * Der Dialog hängt einmal in der App (<ConfirmHost />).
 */

let show = null;

export function confirmDialog({ title, text = "", confirmLabel = "Löschen", cancelLabel = "Abbrechen", danger = true }) {
  // Ohne Host (sollte nicht vorkommen) lieber den System-Dialog als gar keine Rückfrage
  if (!show) return Promise.resolve(window.confirm(title));
  return new Promise((resolve) => show({ title, text, confirmLabel, cancelLabel, danger, resolve }));
}

export default function ConfirmHost() {
  const [request, setRequest] = useState(null);

  useEffect(() => {
    show = (next) => setRequest((prev) => {
      prev?.resolve(false);
      return next;
    });
    return () => { show = null; };
  }, []);

  const answer = (value) => {
    request?.resolve(value);
    setRequest(null);
  };

  return (
    <AnimatePresence>
      {request && <ConfirmSheet key="confirm" request={request} onAnswer={answer} />}
    </AnimatePresence>
  );
}

function ConfirmSheet({ request, onAnswer }) {
  const ref = useLayer(true, () => onAnswer(false));
  return (
    <motion.div
      className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <div className="absolute inset-0 bg-ink-900/35 backdrop-blur-[2px]" onClick={() => onAnswer(false)} aria-hidden="true" />
      <motion.div
        ref={ref}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby={request.text ? "confirm-text" : undefined}
        className="relative w-full rounded-t-[28px] bg-[#fbfaf7] p-6 sm:max-w-sm sm:rounded-[28px]"
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1.5rem)" }}
        initial={{ y: 40 }}
        animate={{ y: 0 }}
        exit={{ y: 40 }}
        transition={{ type: "spring", stiffness: 420, damping: 38 }}
      >
        <h2 id="confirm-title" className="text-balance font-display text-[24px] font-semibold leading-snug text-ink-900">{request.title}</h2>
        {request.text && <p id="confirm-text" className="mt-2 text-[14.5px] leading-relaxed text-muted">{request.text}</p>}
        <div className="mt-6 flex gap-2">
          <button onClick={() => onAnswer(false)} className="h-12 flex-1 rounded-full border border-hairline text-[15px] font-medium text-ink-900 transition-colors hover:bg-linen">
            {request.cancelLabel}
          </button>
          <button
            onClick={() => onAnswer(true)}
            className={`h-12 flex-1 rounded-full text-[15px] font-medium text-paper transition-colors ${request.danger ? "bg-clay-600 hover:bg-clay-500" : "bg-ink-900 hover:bg-ink-800"}`}
          >
            {request.confirmLabel}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
