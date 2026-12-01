import Picker from "./boutique/Picker";

// Boutique-Formularfelder: kleine Etikett-Beschriftung, darunter eine feine Linie statt
// eines Kastens. Auswahlfelder öffnen den eigenen Auswahl-Dialog statt des System-Dropdowns.

const LINE_INPUT =
  "mt-1 w-full border-b border-ink-900/25 bg-transparent py-2.5 text-[16px] text-ink-900 placeholder:text-muted/60 outline-none transition focus:border-ink-900";

function Label({ children, hint }) {
  return (
    <>
      <span className="label-caps block text-muted">{children}</span>
      {hint && <span className="mt-0.5 block text-[12px] text-muted/80">{hint}</span>}
    </>
  );
}

export function SelectField({ label, value, onChange, options }) {
  return <Picker label={label} value={value} onChange={onChange} options={options} />;
}

export function GroupedSelectField({ label, value, onChange, groups }) {
  return <Picker label={label} value={value} onChange={onChange} groups={groups} />;
}

export function TextField({ label, value, onChange, placeholder, multiline = false }) {
  return (
    <label className="block">
      <Label>{label}</Label>
      {multiline ? (
        <textarea
          value={value || ""}
          placeholder={placeholder}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
          className={`${LINE_INPUT} resize-none leading-relaxed`}
        />
      ) : (
        <input type="text" value={value || ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={LINE_INPUT} />
      )}
    </label>
  );
}

// Zahlenfeld mit optionaler Einheit (z.B. Gehäusedurchmesser in mm)
export function NumberField({ label, value, onChange, unit, placeholder, step = "any", min, max }) {
  return (
    <label className="block">
      <Label>{label}</Label>
      <div className="relative">
        <input
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          max={max}
          value={value ?? ""}
          placeholder={placeholder}
          onChange={(e) => {
            const raw = e.target.value;
            onChange(raw === "" ? null : Number(raw));
          }}
          className={`${LINE_INPUT} tabular-nums ${unit ? "pr-12" : ""}`}
        />
        {unit && <span className="pointer-events-none absolute bottom-3 right-0 text-[13px] text-muted">{unit}</span>}
      </div>
    </label>
  );
}

// Datumsfeld. Speichert als ISO-Datum, zeigt den Date-Picker des Geräts.
export function DateField({ label, value, onChange }) {
  // Backend liefert ISO mit Uhrzeit, das Input braucht YYYY-MM-DD
  const asDate = value ? String(value).slice(0, 10) : "";
  return (
    <label className="block">
      <Label>{label}</Label>
      <input type="date" value={asDate} onChange={(e) => onChange(e.target.value || null)} className={LINE_INPUT} />
    </label>
  );
}

// Mehrfachauswahl (Anlässe, Jahreszeiten, Komplikationen): ein Feld mit der Auswahl als Text,
// gewählt wird im Auswahl-Dialog mit Häkchen.
export function ChipMultiSelect({ label, value = [], onChange, options, hint }) {
  return (
    <div>
      <Picker label={label} value={value} onChange={onChange} options={options} multiple placeholder="Keine Auswahl" />
      {hint && <p className="mt-1 text-[12px] text-muted/80">{hint}</p>}
    </div>
  );
}

// Freie Mehrfacheingabe mit Vorschlägen – für Duftnoten.
// Die Notenliste ist bewusst unvollständig, deshalb sind eigene Einträge erlaubt:
// eine korrekt gelesene, seltene Note ist wertvoller als eine verworfene.
export function TokenField({ label, value = [], onChange, suggestions = [], placeholder }) {
  const selected = Array.isArray(value) ? value : [];
  const listId = `tokens-${label.replace(/\s+/g, "-").toLowerCase()}`;

  function add(raw) {
    const entry = (raw || "").trim();
    if (!entry) return;
    if (selected.some((v) => v.toLowerCase() === entry.toLowerCase())) return;
    onChange([...selected, entry]);
  }

  function remove(entry) {
    onChange(selected.filter((v) => v !== entry));
  }

  function onKeyDown(e) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(e.target.value);
      e.target.value = "";
    } else if (e.key === "Backspace" && !e.target.value && selected.length) {
      remove(selected[selected.length - 1]);
    }
  }

  return (
    <div className="block">
      <Label>{label}</Label>
      <div className="mt-1 border-b border-ink-900/25 pb-2 transition focus-within:border-ink-900">
        {selected.length > 0 && (
          <p className="flex flex-wrap gap-x-1 gap-y-1 pt-2 text-[15px] text-ink-900">
            {selected.map((entry, i) => (
              <span key={entry} className="inline-flex items-center">
                {entry}
                <button
                  type="button"
                  onClick={() => remove(entry)}
                  className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full text-muted hover:bg-linen hover:text-ink-900"
                  aria-label={`${entry} entfernen`}
                >
                  ×
                </button>
                {i < selected.length - 1 && <span className="text-muted">,</span>}
              </span>
            ))}
          </p>
        )}
        <input
          type="text"
          list={listId}
          placeholder={placeholder || "Eintragen und Enter drücken"}
          onKeyDown={onKeyDown}
          onBlur={(e) => {
            add(e.target.value);
            e.target.value = "";
          }}
          className="w-full bg-transparent pt-2 text-[16px] text-ink-900 placeholder:text-muted/60 outline-none"
        />
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
