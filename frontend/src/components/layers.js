import { useEffect, useRef, useState } from "react";

/**
 * Everything that lies over the page (detail pages, sheets, dialogs, an opened group) registers
 * here as a layer. The topmost layer:
 *  - closes with the phone's back button / back gesture (each layer owns one history entry),
 *  - closes with Escape,
 *  - and, if it is a dialog, keeps Tab inside itself, takes the focus while open and gives it
 *    back afterwards. While a dialog is open the page underneath does not scroll.
 */

const layers = [];
let skipPops = 0;
let scrollLocks = 0;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function topLayer() {
  return layers[layers.length - 1];
}

function onKeyDown(event) {
  const top = topLayer();
  if (!top) return;
  // A dropdown inside the layer handles its own Escape first and marks it as done.
  if (event.key === "Escape" && !event.defaultPrevented) {
    event.preventDefault();
    top.close.current();
    return;
  }
  if (event.key !== "Tab" || !top.dialog) return;
  const root = top.ref.current;
  if (!root) return;
  const items = [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!items.length) {
    event.preventDefault();
    root.focus();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const inside = root.contains(document.activeElement);
  if (event.shiftKey && (document.activeElement === first || !inside)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
    event.preventDefault();
    first.focus();
  }
}

function onPopState() {
  if (skipPops > 0) {
    skipPops -= 1;
    return;
  }
  const top = layers.pop();
  if (!top) return;
  top.popped = true;
  top.close.current();
  // Not every close closes the layer (e.g. "back" while editing only ends the editing).
  // If it is still open afterwards, it takes a fresh history entry.
  setTimeout(() => {
    if (!top.ended && top.open.current) top.revive();
  }, 0);
}

if (typeof window !== "undefined") {
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("popstate", onPopState);
}

/**
 * @param {boolean} open    whether the layer is showing
 * @param {() => void} onClose  closes it (called by Escape and the back button)
 * @param {{ dialog?: boolean }} options  dialog: focus handling, Tab trap and scroll lock
 * @returns a ref for the layer's root element (needs tabIndex={-1} when it is a dialog)
 */
export function useLayer(open, onClose, { dialog = true } = {}) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const openRef = useRef(open);
  openRef.current = open;
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (!open) return undefined;
    const entry = { ref, close, dialog, popped: false, ended: false, open: openRef, revive: () => setGeneration((g) => g + 1) };
    const before = document.activeElement;
    layers.push(entry);
    history.pushState({ vestiLayer: layers.length }, "");

    if (dialog) {
      if (scrollLocks++ === 0) document.documentElement.classList.add("layer-open");
      requestAnimationFrame(() => {
        const root = ref.current;
        if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
      });
    }

    return () => {
      entry.ended = true;
      const index = layers.indexOf(entry);
      if (index >= 0) layers.splice(index, 1);
      // Closed by a button or Escape: take our history entry back off again.
      if (!entry.popped) {
        skipPops += 1;
        history.back();
      }
      if (dialog) {
        if (--scrollLocks === 0) document.documentElement.classList.remove("layer-open");
        if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
      }
    };
  }, [open, dialog, generation]);

  return ref;
}
