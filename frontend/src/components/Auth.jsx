import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { api, auth } from "../api";

// Der Eingang der Boutique: eine Kleiderstange, an der die Bügel beim Öffnen sacht auspendeln,
// darunter Anmelden oder Registrieren. Ein seltener Moment, darum darf er etwas wirken.

const MODES = [
  { id: "login", label: "Anmelden" },
  { id: "register", label: "Registrieren" },
];

/** Die Kleiderstange mit vier Bügeln, die beim Laden einmal auspendeln. */
function Rail() {
  const reduce = useReducedMotion();
  const hangers = [
    { x: 22, swing: -9, delay: 0.15 },
    { x: 41, swing: 7, delay: 0.25 },
    { x: 59, swing: -6, delay: 0.35 },
    { x: 78, swing: 8, delay: 0.45 },
  ];
  return (
    <div className="relative mx-auto h-16 w-full max-w-[300px]" aria-hidden="true">
      <span className="absolute inset-x-0 top-3 h-[2px] rounded-full bg-ink-900/80" />
      <span className="absolute left-0 top-1.5 h-4 w-[2px] rounded-full bg-ink-900/80" />
      <span className="absolute right-0 top-1.5 h-4 w-[2px] rounded-full bg-ink-900/80" />
      {hangers.map((h) => (
        <motion.svg
          key={h.x}
          viewBox="0 0 40 60"
          className="absolute top-[7px] h-[64px] w-[42px]"
          style={{ left: `${h.x}%`, x: "-50%", transformOrigin: "50% 8%" }}
          initial={reduce ? false : { rotate: h.swing }}
          animate={{ rotate: 0 }}
          transition={{ delay: h.delay, type: "spring", stiffness: 60, damping: 5 }}
          fill="none"
          stroke="#1c1916"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 14 C20 11 23 10 23 7 C23 4.5 21.5 3 20 3 C18.3 3 17 4.3 17 6" />
          <path d="M20 14 L4 26 C2.5 27 3 28.5 4.5 28.5 L35.5 28.5 C37 28.5 37.5 27 36 26 Z" />
        </motion.svg>
      ))}
    </div>
  );
}

function Field({ label, type = "text", value, onChange, autoComplete, inputMode, required, trailing }) {
  return (
    <label className="block">
      <span className="label-caps block text-muted">{label}</span>
      <span className="mt-1 flex items-center border-b border-ink-900/25 transition focus-within:border-ink-900">
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          inputMode={inputMode}
          required={required}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-[16px] text-ink-900 outline-none"
        />
        {trailing}
      </span>
    </label>
  );
}

export default function Auth({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const isRegister = mode === "register";

  async function submit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = isRegister ? await api.register({ email, password, name }) : await api.login({ email, password });
      auth.set(res.access_token);
      onAuth(res.user);
    } catch (err) {
      setError(err.message || "Das hat nicht geklappt.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-6 py-12" style={{ paddingTop: "max(env(safe-area-inset-top), 3rem)" }}>
      <div className="w-full max-w-sm">
        <Rail />

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="mt-8 text-center">
          <h1 className="pl-[0.32em] font-display text-[40px] font-semibold tracking-[0.32em] text-ink-900">VESTI</h1>
          <p className="mt-2 font-display text-[19px] italic text-ink-700">Deine Garderobe, wie eine Boutique.</p>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="mt-10">
          <div className="flex justify-center gap-7" role="tablist">
            {MODES.map((m) => (
              <button
                key={m.id}
                role="tab"
                aria-selected={mode === m.id}
                onClick={() => { setMode(m.id); setError(""); }}
                className="relative pb-2"
              >
                <span className={`font-display text-[20px] font-semibold transition-colors ${mode === m.id ? "text-ink-900" : "text-ink-700/40"}`}>{m.label}</span>
                {mode === m.id && <motion.span layoutId="auth-line" className="absolute inset-x-0 bottom-0 h-[1.5px] bg-ink-900" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-8 space-y-6">
            <AnimatePresence initial={false}>
              {isRegister && (
                <motion.div key="name" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <Field label="Name" value={name} onChange={setName} autoComplete="name" />
                </motion.div>
              )}
            </AnimatePresence>
            <Field label="E-Mail" type="email" value={email} onChange={setEmail} autoComplete="email" inputMode="email" required />
            <Field
              label="Passwort"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={setPassword}
              autoComplete={isRegister ? "new-password" : "current-password"}
              required
              trailing={
                <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Passwort verbergen" : "Passwort zeigen"} className="flex h-9 w-9 flex-shrink-0 items-center justify-center text-muted hover:text-ink-900">
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              }
            />

            <AnimatePresence>
              {error && (
                <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-2xl bg-clay-500/10 px-4 py-3 text-[13.5px] text-clay-600">
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            <motion.button whileTap={{ scale: 0.98 }} type="submit" disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-medium text-paper disabled:opacity-60">
              {loading && <Loader2 size={17} className="animate-spin" />}
              {isRegister ? "Konto eröffnen" : "Eintreten"}
            </motion.button>
          </form>
        </motion.div>

        <p className="mt-10 text-center text-[12.5px] text-muted">Privat und nur für dich.</p>
      </div>
    </div>
  );
}
