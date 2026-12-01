import { useRef } from "react";

const MIN_DISTANCE = 70;

/**
 * Swiping sideways over the page switches the department (Kleidung → Uhren → …). Gestures that
 * start on a rail stay with the rail, form fields are left alone, and vertical scrolling wins
 * whenever the movement is more up/down than sideways.
 */
export default function SwipeArea({ onPrev, onNext, children, className = "" }) {
  const start = useRef(null);

  const down = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest(".rail, input, textarea, select, [data-no-swipe]")) return;
    start.current = { x: event.clientX, y: event.clientY };
  };
  const up = (event) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = event.clientX - s.x;
    const dy = event.clientY - s.y;
    if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    if (dx < 0) onNext?.();
    else onPrev?.();
  };

  return (
    <div className={className} style={{ touchAction: "pan-y" }} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { start.current = null; }}>
      {children}
    </div>
  );
}
