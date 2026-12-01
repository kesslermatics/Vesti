import { Camera, Sparkles } from "lucide-react";

// Eigene Fotos oder die inszenierten Studiobilder – gilt für alle Sammlungen
export default function ImageSourceToggle({ useAiImages, setUseAiImages }) {
  return (
    <div className="mb-7 flex items-center justify-between gap-3">
      <p className="label-caps text-muted">Bilder</p>
      <div className="inline-flex rounded-full border border-hairline p-0.5" role="radiogroup" aria-label="Bildquelle">
        {[[false, Camera, "Eigene Fotos"], [true, Sparkles, "Studio"]].map(([value, Icon, label]) => (
          <button
            key={label}
            role="radio"
            aria-checked={useAiImages === value}
            onClick={() => setUseAiImages(value)}
            className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition ${useAiImages === value ? "bg-ink-900 text-paper" : "text-muted"}`}
          >
            <Icon size={13} />{label}
          </button>
        ))}
      </div>
    </div>
  );
}
