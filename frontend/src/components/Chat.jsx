import { Fragment, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ArrowUp, ImagePlus, RotateCcw, X } from "lucide-react";
import { api } from "../api";

// Der Stylist als Gespräch im Salon: seine Antworten stehen frei wie Text in einem Magazin,
// deine Fragen leise rechts. Keine Chat-Blasen-Wand, keine Emojis.

/** Inline-Formatierung (**fett**, *kursiv*) als React-Elemente – nie als HTML eingesetzt. */
function inline(text) {
  const parts = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(m[1] ? <strong key={m.index} className="font-semibold text-ink-900">{m[1]}</strong> : <em key={m.index}>{m[2]}</em>);
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Absätze, Aufzählungen und Zwischenüberschriften aus der Antwort der KI. */
function Formatted({ text }) {
  const blocks = [];
  for (const line of String(text || "").split("\n")) {
    const bullet = line.match(/^\s*[-*•]\s+(.*)/);
    const number = line.match(/^\s*(\d+)[.)]\s+(.*)/);
    const heading = line.match(/^\s*#{1,4}\s+(.*)/);
    const last = blocks[blocks.length - 1];
    if (bullet || number) {
      const type = bullet ? "ul" : "ol";
      const item = bullet ? bullet[1] : number[2];
      if (last?.type === type) last.items.push(item);
      else blocks.push({ type, items: [item] });
    } else if (heading) {
      blocks.push({ type: "h", text: heading[1] });
    } else if (!line.trim()) {
      blocks.push({ type: "gap" });
    } else if (last?.type === "p") {
      last.lines.push(line);
    } else {
      blocks.push({ type: "p", lines: [line] });
    }
  }
  return (
    <div className="space-y-3">
      {blocks.filter((b) => b.type !== "gap").map((b, i) => {
        if (b.type === "h") return <p key={i} className="pt-1 font-display text-[19px] font-semibold text-ink-900">{inline(b.text)}</p>;
        if (b.type === "ul") return (
          <ul key={i} className="space-y-1.5">
            {b.items.map((it, j) => <li key={j} className="flex gap-2.5"><span className="mt-[0.7em] h-1 w-1 flex-shrink-0 rounded-full bg-ink-900/50" /><span>{inline(it)}</span></li>)}
          </ul>
        );
        if (b.type === "ol") return (
          <ol key={i} className="space-y-1.5">
            {b.items.map((it, j) => <li key={j} className="flex gap-3"><span className="w-5 flex-shrink-0 pt-[0.15em] text-[12px] font-semibold tabular-nums text-muted">{String(j + 1).padStart(2, "0")}</span><span>{inline(it)}</span></li>)}
          </ol>
        );
        return <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l)}</Fragment>)}</p>;
      })}
    </div>
  );
}

// Fragen zum Einstieg. Uhren und Düfte nur, wenn dort auch etwas erfasst ist.
function starterPrompts(hasWatches, hasFragrances) {
  const prompts = ["Was ziehe ich heute an?"];
  if (hasWatches) prompts.push("Welche Uhr passt zum Anzug?");
  if (hasFragrances) prompts.push("Welcher Duft passt fürs Büro?");
  prompts.push("Was fehlt meiner Garderobe?");
  if (hasFragrances) prompts.push("Ist meine Duftsammlung zu einseitig?");
  return prompts.slice(0, 4);
}

// Das Gespräch überlebt den Wechsel zwischen den Tabs (nicht aber einen Neustart der App).
let kept = null;

export default function Chat({ hasWatches = false, hasFragrances = false }) {
  const [messages, setMessages] = useState(() => kept?.messages || []);
  const [input, setInput] = useState("");
  const [image, setImage] = useState(null); // { file, url }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { kept = { messages }; }, [messages]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const scope = ["deine Garderobe", hasWatches && "deine Uhren", hasFragrances && "deine Düfte"]
    .filter(Boolean).join(", ").replace(/, ([^,]*)$/, " und $1");

  function pickImage(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImage({ file, url: URL.createObjectURL(file) });
  }

  async function send(text = input) {
    const message = text.trim();
    if ((!message && !image) || loading) return;
    const attached = image;
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: message, image: attached?.url }]);
    setInput("");
    setImage(null);
    setError("");
    setLoading(true);
    if (inputRef.current) inputRef.current.style.height = "";
    try {
      const result = await api.chat(message || "Was sagst du zu diesem Bild?", history, attached?.file || null);
      setMessages((prev) => [...prev, { role: "assistant", content: result.response }]);
    } catch (err) {
      setError(err.message || "Die Nachricht ist nicht angekommen.");
    } finally {
      setLoading(false);
    }
  }

  function restart() {
    setMessages([]);
    setError("");
    kept = null;
  }

  const empty = messages.length === 0;

  return (
    <div className="flex h-full flex-col">
      <header className="flex-shrink-0 pb-3">
        <div className="flex h-5 items-center justify-between gap-3">
          <p className="label-caps text-muted">Stylist</p>
          {!empty && (
            <button onClick={restart} disabled={loading} className="flex items-center gap-1.5 text-[13px] font-medium text-ink-900 disabled:opacity-40">
              <RotateCcw size={14} /> Neues Gespräch
            </button>
          )}
        </div>
        <h2 className={`mt-1 font-display font-semibold leading-none text-ink-900 ${empty ? "text-[34px]" : "text-[26px]"}`}>Frag deinen Stylisten</h2>
      </header>

      <div ref={scrollRef} className="rail -mx-5 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5" role="log" aria-live="polite" aria-label="Gespräch mit dem Stylisten">
        {empty ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pb-4 pt-2">
            <p className="font-display text-[20px] italic leading-snug text-ink-700">
              Ich kenne {scope} und berate dich mit dem, was du wirklich besitzt: Outfits, die passende Uhr zum Anlass, der richtige Duft. Du kannst mir auch ein Foto zeigen.
            </p>
            <p className="label-caps mb-1 mt-8 text-muted">Zum Beispiel</p>
            <ul className="divide-y divide-hairline border-y border-hairline">
              {starterPrompts(hasWatches, hasFragrances).map((p, i) => (
                <motion.li key={p} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.06 }}>
                  <button onClick={() => send(p)} className="group flex w-full items-center gap-3 py-3.5 text-left">
                    <span className="flex-1 font-display text-[19px] text-ink-900">{p}</span>
                    <ArrowRight size={16} className="text-muted transition group-hover:translate-x-0.5 group-hover:text-ink-900" />
                  </button>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        ) : (
          <div className="space-y-6 pb-4 pt-2">
            <AnimatePresence initial={false}>
              {messages.map((msg, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  {msg.role === "user" ? (
                    <div className="ml-auto flex max-w-[82%] flex-col items-end gap-2">
                      {msg.image && <img src={msg.image} alt="Dein Foto" className="max-h-60 rounded-[18px] bg-[#efede8] object-contain" />}
                      {msg.content && <p className="whitespace-pre-wrap rounded-[20px] rounded-br-md bg-linen px-4 py-2.5 text-[15px] leading-relaxed text-ink-900">{msg.content}</p>}
                    </div>
                  ) : (
                    <div className="max-w-[94%]">
                      {messages[i - 1]?.role !== "assistant" && <p className="label-caps mb-1.5 text-muted">Vesti</p>}
                      <div className="text-[15.5px] leading-relaxed text-ink-800"><Formatted text={msg.content} /></div>
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
            {loading && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <p className="label-caps mb-1.5 text-muted">Vesti</p>
                <div className="flex items-center gap-1.5 py-1.5" role="status" aria-label="Vesti schreibt …">
                  {[0, 1, 2].map((d) => (
                    <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-ink-900" animate={{ opacity: [0.2, 0.9, 0.2] }} transition={{ repeat: Infinity, duration: 1.2, delay: d * 0.18 }} />
                  ))}
                </div>
              </motion.div>
            )}
            {error && <p className="rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">{error}</p>}
          </div>
        )}
      </div>

      {/* Eingabe */}
      <div className="flex-shrink-0 pb-2 pt-2">
        <AnimatePresence>
          {image && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="relative mb-2 inline-block">
              <img src={image.url} alt="Ausgewähltes Foto" className="h-20 w-20 rounded-[14px] bg-[#efede8] object-contain" />
              <button onClick={() => setImage(null)} aria-label="Foto entfernen" className="hit absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink-900 text-paper">
                <X size={13} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex items-end gap-1.5 rounded-[24px] border border-hairline bg-[#fbfaf7] py-1.5 pl-1.5 pr-1.5 transition focus-within:border-ink-900/30">
          <button onClick={() => fileRef.current?.click()} aria-label="Foto anhängen" className="hit flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-ink-700 hover:bg-linen">
            <ImagePlus size={18} strokeWidth={1.7} />
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickImage} />
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              // Am Rechner schickt Enter ab (Umschalt+Enter = neue Zeile). Am Handy macht Enter eine
              // neue Zeile, abgeschickt wird mit dem Knopf.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            aria-label="Nachricht an den Stylisten"
            enterKeyHint="enter"
            placeholder="Frag deinen Stylisten …"
            className="min-w-0 flex-1 resize-none bg-transparent py-1.5 text-[16px] leading-6 text-ink-900 outline-none placeholder:text-muted/60"
          />
          <button onClick={() => send()} disabled={loading || (!input.trim() && !image)} aria-label="Senden" className="hit flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-900 text-paper transition disabled:opacity-20">
            <ArrowUp size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
