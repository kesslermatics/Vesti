/** Das Urteil des Stylisten als feiner Ring mit der Punktzahl. */
export default function ScoreRing({ score, size = 38 }) {
  const r = 15;
  const circumference = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex flex-shrink-0 items-center justify-center" style={{ width: size, height: size }} title={`Stylist-Urteil: ${score} von 100`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" stroke="#e4ddd1" strokeWidth="2" />
        <circle cx="18" cy="18" r={r} fill="none" stroke="#1c1916" strokeWidth="2" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - score / 100)} />
      </svg>
      <span className="text-[12px] font-semibold tabular-nums text-ink-900">{score}</span>
    </span>
  );
}
