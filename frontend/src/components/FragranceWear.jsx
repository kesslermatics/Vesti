import { motion } from "framer-motion";
import { Flower2, Leaf, Moon, Snowflake, Sun, Sunset, SunMoon } from "lucide-react";

// "Auf der Haut" und "Wann tragen" auf der Duft-Seite. Stammen die Werte von Parfumo, zeigt
// die Seite die Community-Bewertung als feine Strich-Skala; sonst die geschätzte Stufe.

const num = (v, d = 1) => Number(v).toLocaleString("de-DE", { maximumFractionDigits: d });
const short = (level) => String(level || "").replace(/\s*\(.*\)$/, "");
const SEASONS = [
  { key: "Frühling", Icon: Flower2 },
  { key: "Sommer", Icon: Sun },
  { key: "Herbst", Icon: Leaf },
  { key: "Winter", Icon: Snowflake },
];
const TIME_ICON = { Tag: Sun, Abend: Sunset, Nacht: Moon, Universal: SunMoon };

/** Zehn schmale Segmente wie die Skala auf einem Flakon; das letzte füllt sich anteilig. */
function Scale({ score }) {
  return (
    <div className="flex h-[7px] gap-[3px]" aria-hidden="true">
      {Array.from({ length: 10 }).map((_, i) => {
        const fill = Math.max(0, Math.min(1, score - i));
        return (
          <span key={i} className="relative h-full flex-1 overflow-hidden rounded-full bg-[#e7e0d4]">
            <motion.span
              className="absolute inset-y-0 left-0 rounded-full bg-ink-900"
              initial={{ width: 0 }}
              whileInView={{ width: `${fill * 100}%` }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05, duration: 0.35, ease: "easeOut" }}
            />
          </span>
        );
      })}
    </div>
  );
}

function Measure({ label, entry, level }) {
  if (!entry && !level) return null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="label-caps text-muted">{label}</span>
        <span className="font-display text-[18px] font-semibold text-ink-900">{short(level) || "–"}</span>
      </div>
      {entry ? (
        <>
          <div className="mt-2.5"><Scale score={entry.score} /></div>
          <p className="mt-1.5 text-[12.5px] text-muted">
            <span className="font-semibold tabular-nums text-ink-900">{num(entry.score)}</span> von 10
            {entry.votes ? <> · <span className="tabular-nums">{num(entry.votes, 0)}</span> Stimmen</> : null}
          </p>
        </>
      ) : (
        <p className="mt-1 text-[12.5px] text-muted">geschätzt</p>
      )}
    </div>
  );
}

export function SkinFeel({ fragrance }) {
  const c = fragrance.community || {};
  if (!c.longevity && !c.sillage && !fragrance.longevity && !fragrance.sillage) return null;
  const extras = [
    c.bottle && `Flakon ${num(c.bottle.score)}`,
    c.value && `Preis-Leistung ${num(c.value.score)}`,
  ].filter(Boolean);
  return (
    <section>
      <h3 className="font-display text-[24px] font-semibold leading-tight text-ink-900">Auf der Haut</h3>
      <div className="mt-4 space-y-5">
        <Measure label="Haltbarkeit" entry={c.longevity} level={fragrance.longevity} />
        <Measure label="Sillage" entry={c.sillage} level={fragrance.sillage} />
      </div>
      {(extras.length > 0 || c.longevity) && (
        <p className="mt-4 border-t border-hairline pt-3 text-[12.5px] text-muted">
          {extras.length > 0 && <>{extras.join(" · ")} · </>}Bewertungen der Community auf {fragrance.notes_source || "Parfumo"}
        </p>
      )}
    </section>
  );
}

export function WhenToWear({ fragrance }) {
  const wear = fragrance.community?.wear;
  const seasons = fragrance.seasons || [];
  const allYear = seasons.includes("ganzjährig");
  const occasions = fragrance.occasions || [];
  const TimeIcon = TIME_ICON[fragrance.time_of_day];
  if (!seasons.length && !occasions.length && !fragrance.time_of_day && !wear?.summary) return null;

  return (
    <section>
      <h3 className="font-display text-[24px] font-semibold leading-tight text-ink-900">Wann tragen</h3>

      <div className="mt-4 grid grid-cols-4 gap-2">
        {SEASONS.map(({ key, Icon }, i) => {
          const on = allYear || seasons.includes(key);
          return (
            <motion.div
              key={key}
              initial={{ opacity: 0, y: 6 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
              className={`flex flex-col items-center gap-1.5 rounded-[16px] py-3 transition ${on ? "bg-ink-900 text-paper" : "border border-hairline text-muted/60"}`}
            >
              <Icon size={18} strokeWidth={1.6} />
              <span className="text-[12px] font-medium">{key}</span>
            </motion.div>
          );
        })}
      </div>

      {(fragrance.time_of_day || occasions.length > 0) && (
        <dl className="mt-4 divide-y divide-hairline border-y border-hairline">
          {fragrance.time_of_day && (
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[13px] text-muted">Tageszeit</dt>
              <dd className="flex items-center gap-1.5 text-[14.5px] text-ink-900">{TimeIcon && <TimeIcon size={15} strokeWidth={1.7} />}{fragrance.time_of_day}</dd>
            </div>
          )}
          {occasions.length > 0 && (
            <div className="flex items-baseline justify-between gap-3 py-2.5">
              <dt className="flex-shrink-0 text-[13px] text-muted">Passt zu</dt>
              <dd className="text-right text-[14.5px] text-ink-900">{occasions.join(" · ")}</dd>
            </div>
          )}
        </dl>
      )}

      {wear?.summary ? (
        <figure className="mt-4 border-l-2 border-ink-900 pl-4">
          <blockquote className="font-display text-[18px] italic leading-snug text-ink-800">„{wear.summary}“</blockquote>
          <figcaption className="mt-1 text-[12.5px] text-muted">
            Aus {wear.reviews_used > 1 ? `${wear.reviews_used} Rezensionen` : "Rezensionen"} auf {fragrance.notes_source || "Parfumo"}
          </figcaption>
        </figure>
      ) : (
        <p className="mt-3 text-[12.5px] text-muted">Von der KI geschätzt.</p>
      )}
    </section>
  );
}
