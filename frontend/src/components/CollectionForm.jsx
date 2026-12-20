import {
  ChipMultiSelect,
  DateField,
  GroupedSelectField,
  NumberField,
  SelectField,
  TextField,
  TokenField,
} from "./Field";
import BrandField from "./BrandField";

// Abschnitt wie im Bearbeiten-Formular der Kleidung: Etikett-Überschrift, darunter zwei Spalten
function Section({ title, children, columns = 2 }) {
  return (
    <section>
      <h3 className="label-caps mb-4 border-b border-hairline pb-2 text-ink-900">{title}</h3>
      <div className={columns === 2 ? "grid grid-cols-2 gap-x-5 gap-y-6" : "space-y-6"}>{children}</div>
    </section>
  );
}

function Hint({ children }) {
  return <p className="text-[12.5px] leading-relaxed text-muted">{children}</p>;
}

function Wide({ children }) {
  return <div className="col-span-2">{children}</div>;
}

// Alle Duftnoten aus den Gruppen zu einer flachen Vorschlagsliste
export function flatNotes(meta) {
  const groups = meta?.fragrances?.note_groups || [];
  return groups.flatMap((g) => g.items);
}

// ══════════════════════════════════════════════════════════════
//  Uhren-Formular
// ══════════════════════════════════════════════════════════════

export function WatchFields({ data, update, meta, brands }) {
  const w = meta?.watches || {};

  return (
    <div className="space-y-9">
      <Section title="Identifikation">
        <Wide>
          <TextField
            label="Name"
            value={data.name}
            onChange={(v) => update("name", v)}
            placeholder="z. B. Omega Speedmaster Professional"
          />
        </Wide>
        <BrandField
          value={data.brand}
          onChange={(v) => update("brand", v)}
          mine={brands?.mine || []}
          suggestions={brands?.suggestions || []}
        />
        <TextField
          label="Modell"
          value={data.model}
          onChange={(v) => update("model", v)}
          placeholder="z. B. Moonwatch"
        />
        <TextField
          label="Referenznummer"
          value={data.reference}
          onChange={(v) => update("reference", v)}
          placeholder="z. B. 310.30.42.50"
        />
        <NumberField
          label="Baujahr"
          value={data.year}
          onChange={(v) => update("year", v)}
          step="1"
          placeholder="z. B. 2021"
        />
      </Section>

      <Section title="Technik">
        <SelectField
          label="Werk"
          value={data.movement}
          onChange={(v) => update("movement", v)}
          options={w.movements || []}
        />
        <SelectField
          label="Gehäusematerial"
          value={data.case_material}
          onChange={(v) => update("case_material", v)}
          options={w.case_materials || []}
        />
        <NumberField
          label="Durchmesser"
          value={data.case_diameter}
          onChange={(v) => update("case_diameter", v)}
          unit="mm"
          step="0.1"
        />
        <NumberField
          label="Höhe"
          value={data.case_thickness}
          onChange={(v) => update("case_thickness", v)}
          unit="mm"
          step="0.1"
        />
        <NumberField
          label="Bandanstoß"
          value={data.lug_width}
          onChange={(v) => update("lug_width", v)}
          unit="mm"
          step="0.5"
        />
        <NumberField
          label="Wasserdichte"
          value={data.water_resistance}
          onChange={(v) => update("water_resistance", v)}
          unit="m"
          step="10"
        />
        <Wide>
          <SelectField
            label="Glas"
            value={data.crystal}
            onChange={(v) => update("crystal", v)}
            options={w.crystals || []}
          />
        </Wide>
        <Wide>
          <ChipMultiSelect
            label="Funktionen"
            value={data.complications}
            onChange={(v) => update("complications", v)}
            options={w.complications || []}
          />
        </Wide>
      </Section>

      <Section title="Optik">
        <TextField
          label="Zifferblatt-Farbe"
          value={data.dial_color}
          onChange={(v) => update("dial_color", v)}
        />
        <TextField
          label="Armband-Farbe"
          value={data.band_color}
          onChange={(v) => update("band_color", v)}
        />
        <SelectField
          label="Armband-Art"
          value={data.band_type}
          onChange={(v) => update("band_type", v)}
          options={w.band_types || []}
        />
        <SelectField
          label="Armband-Material"
          value={data.band_material}
          onChange={(v) => update("band_material", v)}
          options={w.band_materials || []}
        />
        <Wide>
          <SelectField
            label="Schließe"
            value={data.clasp}
            onChange={(v) => update("clasp", v)}
            options={w.clasps || []}
          />
        </Wide>
      </Section>

      <Section title="Einsatz">
        <Wide>
          <SelectField
            label="Uhrentyp"
            value={data.style}
            onChange={(v) => update("style", v)}
            options={w.styles || []}
          />
        </Wide>
        <Wide>
          <ChipMultiSelect
            label="Anlässe"
            value={data.occasions}
            onChange={(v) => update("occasions", v)}
            options={w.occasions || []}
          />
        </Wide>
      </Section>

      <Section title="Zustand & Kauf">
        <SelectField
          label="Zustand"
          value={data.condition}
          onChange={(v) => update("condition", v)}
          options={w.conditions || []}
        />
        <SelectField
          label="Lieferumfang"
          value={data.box_papers}
          onChange={(v) => update("box_papers", v)}
          options={w.sets || []}
        />
        <DateField
          label="Kaufdatum"
          value={data.purchase_date}
          onChange={(v) => update("purchase_date", v)}
        />
        <NumberField
          label="Kaufpreis"
          value={data.purchase_price}
          onChange={(v) => update("purchase_price", v)}
          unit={data.currency || "EUR"}
          step="1"
        />
        <NumberField
          label="Aktueller Wert"
          value={data.current_value}
          onChange={(v) => update("current_value", v)}
          unit={data.currency || "EUR"}
          step="1"
        />
        <DateField
          label="Garantie bis"
          value={data.warranty_until}
          onChange={(v) => update("warranty_until", v)}
        />
      </Section>

      <Section title="Service">
        <DateField
          label="Letzter Service"
          value={data.serviced_at}
          onChange={(v) => update("serviced_at", v)}
        />
        <NumberField
          label="Intervall"
          value={data.service_interval_years}
          onChange={(v) => update("service_interval_years", v)}
          unit="Jahre"
          step="1"
          min="1"
        />
        <Wide>
          <Hint>Nur für mechanische Werke relevant. Ohne Angabe wird mit fünf Jahren gerechnet, gemessen ab dem letzten Service oder dem Kaufdatum.</Hint>
        </Wide>
      </Section>

      <Section title="Notizen" columns={1}>
        <TextField
          label="Beschreibung"
          multiline
          value={data.description}
          onChange={(v) => update("description", v)}
        />
        <TextField
          label="Eigene Notizen"
          value={data.notes}
          onChange={(v) => update("notes", v)}
          placeholder="z. B. Geschenk zum Abschluss"
        />
      </Section>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
//  Duft-Formular
// ══════════════════════════════════════════════════════════════

export function FragranceFields({ data, update, meta, brands }) {
  const f = meta?.fragrances || {};
  const notes = flatNotes(meta);

  return (
    <div className="space-y-9">
      <Section title="Identifikation">
        <Wide>
          <TextField
            label="Duftname"
            value={data.name}
            onChange={(v) => update("name", v)}
            placeholder="z. B. Sauvage Elixir"
          />
        </Wide>
        <BrandField
          label="Haus"
          value={data.brand}
          onChange={(v) => update("brand", v)}
          mine={brands?.mine || []}
          suggestions={brands?.suggestions || []}
        />
        <TextField
          label="Linie"
          value={data.line}
          onChange={(v) => update("line", v)}
          placeholder="z. B. Private Collection"
        />
        <SelectField
          label="Konzentration"
          value={data.concentration}
          onChange={(v) => update("concentration", v)}
          options={f.concentrations || []}
        />
        <SelectField
          label="Zielgruppe"
          value={data.audience}
          onChange={(v) => update("audience", v)}
          options={f.audiences || []}
        />
        <NumberField
          label="Erscheinungsjahr"
          value={data.year}
          onChange={(v) => update("year", v)}
          step="1"
        />
        <TextField
          label="Parfumeur"
          value={data.perfumer}
          onChange={(v) => update("perfumer", v)}
        />
      </Section>

      <Section title="Duftprofil">
        <SelectField
          label="Duftfamilie"
          value={data.family}
          onChange={(v) => update("family", v)}
          options={f.families || []}
        />
        <SelectField
          label="Zweite Familie"
          value={data.secondary_family}
          onChange={(v) => update("secondary_family", v)}
          options={f.families || []}
        />
        {data.notes_layout === "linear" ? (
          <Wide>
            <TokenField
              label="Duftnoten"
              value={[...(data.top_notes || []), ...(data.heart_notes || []), ...(data.base_notes || [])]}
              onChange={(v) => { update("top_notes", []); update("heart_notes", v); update("base_notes", []); }}
              suggestions={notes}
              placeholder="z. B. Lavendel"
            />
          </Wide>
        ) : (
          <>
        <Wide>
          <TokenField
            label="Kopfnoten"
            value={data.top_notes}
            onChange={(v) => update("top_notes", v)}
            suggestions={notes}
            placeholder="z. B. Bergamotte"
          />
            </Wide>
            <Wide>
          <TokenField
            label="Herznoten"
            value={data.heart_notes}
            onChange={(v) => update("heart_notes", v)}
            suggestions={notes}
            placeholder="z. B. Lavendel"
          />
            </Wide>
            <Wide>
          <TokenField
            label="Basisnoten"
            value={data.base_notes}
            onChange={(v) => update("base_notes", v)}
            suggestions={notes}
            placeholder="z. B. Vanille"
          />
            </Wide>
          </>
        )}
        <SelectField
          label="Sillage"
          value={data.sillage}
          onChange={(v) => update("sillage", v)}
          options={f.sillages || []}
        />
        <SelectField
          label="Haltbarkeit"
          value={data.longevity}
          onChange={(v) => update("longevity", v)}
          options={f.longevities || []}
        />
      </Section>

      <Section title="Einsatz">
        <Wide>
          <SelectField
            label="Tageszeit"
            value={data.time_of_day}
            onChange={(v) => update("time_of_day", v)}
            options={f.times || []}
          />
        </Wide>
        <Wide>
          <ChipMultiSelect
            label="Jahreszeiten"
            value={data.seasons}
            onChange={(v) => update("seasons", v)}
            options={f.seasons || []}
          />
        </Wide>
        <Wide>
          <ChipMultiSelect
            label="Anlässe"
            value={data.occasions}
            onChange={(v) => update("occasions", v)}
            options={f.occasions || []}
          />
        </Wide>
      </Section>

      <Section title="Flakon & Bestand">
        <NumberField
          label="Füllmenge"
          value={data.bottle_size}
          onChange={(v) => update("bottle_size", v)}
          unit="ml"
          step="5"
        />
        <NumberField
          label="Anzahl Flakons"
          value={data.quantity}
          onChange={(v) => update("quantity", v || 1)}
          step="1"
          min="1"
        />
        <Wide>
          <FillLevelSlider
            value={data.fill_level}
            onChange={(v) => update("fill_level", v)}
            bottleSize={data.bottle_size}
          />
        </Wide>
        <TextField
          label="Batch-Code"
          value={data.batch_code}
          onChange={(v) => update("batch_code", v)}
        />
        <DateField
          label="Geöffnet am"
          value={data.opened_at}
          onChange={(v) => update("opened_at", v)}
        />
        <DateField
          label="Kaufdatum"
          value={data.purchase_date}
          onChange={(v) => update("purchase_date", v)}
        />
        <NumberField
          label="Kaufpreis"
          value={data.purchase_price}
          onChange={(v) => update("purchase_price", v)}
          unit={data.currency || "EUR"}
          step="1"
        />
        <Wide>
          <Hint>Das Öffnungsdatum bestimmt, wann Vesti vor dem Kippen warnt. Zitrische und frische Düfte halten deutlich kürzer als schwere, harzige Basen.</Hint>
        </Wide>
      </Section>

      <Section title="Notizen" columns={1}>
        <TextField
          label="Beschreibung"
          multiline
          value={data.description}
          onChange={(v) => update("description", v)}
        />
        <TextField
          label="Eigene Notizen"
          value={data.notes}
          onChange={(v) => update("notes", v)}
          placeholder="z. B. hält an mir nur 4 Stunden"
        />
      </Section>
    </div>
  );
}

// Füllstand als Flakon-Pegel: ziehen oder tippen. `onCommit` meldet erst den losgelassenen Wert,
// damit beim Ziehen nicht jeder Zwischenschritt gespeichert wird.
export function FillLevelSlider({ value, onChange, onCommit, bottleSize }) {
  const level = value ?? 100;
  const low = level <= 15;
  const commit = (e) => onCommit?.(Number(e.currentTarget.value));
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="label-caps text-muted">Füllstand</span>
        <span className={`text-[15px] font-semibold tabular-nums ${low ? "text-clay-600" : "text-ink-900"}`}>
          {level} %{bottleSize ? <span className="ml-1.5 text-[13px] font-normal text-muted">≈ {Math.round((bottleSize * level) / 100)} ml</span> : null}
        </span>
      </div>
      <div className="relative mt-2.5 h-9 overflow-hidden rounded-[12px] border border-hairline bg-[#fbfaf7]">
        <div
          className={`absolute inset-y-0 left-0 transition-[width] duration-150 ${low ? "bg-clay-500/70" : "bg-[#d9cfbf]"}`}
          style={{ width: `${level}%` }}
        />
        {[25, 50, 75].map((t) => <span key={t} className="absolute inset-y-2 w-px bg-ink-900/10" style={{ left: `${t}%` }} />)}
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          value={level}
          aria-label="Füllstand"
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      {low && <p className="mt-1.5 text-[12.5px] text-clay-600">Wird knapp – taucht in der Analyse als Nachkauf-Hinweis auf.</p>}
    </div>
  );
}


// ══════════════════════════════════════════════════════════════════════
//  Accessoires-Formular
// ══════════════════════════════════════════════════════════════════════

export function AccessoryFields({ data, update, meta, brands }) {
  const a = meta?.accessories || {};

  // Shot-Hints je nach Typ, damit der Hinweis oben im Wizard passt
  // (wird hier nicht benötigt, nur als Referenz)

  return (
    <div className="space-y-9">
      <Section title="Identifikation">
        <Wide>
          <TextField
            label="Name"
            value={data.name}
            onChange={(v) => update("name", v)}
            placeholder="z. B. Goldener Solitär-Ring oder Louis Vuitton Neverfull MM"
          />
        </Wide>
        <BrandField
          value={data.brand}
          onChange={(v) => update("brand", v)}
          mine={brands?.mine || []}
          suggestions={brands?.suggestions || []}
        />
        <Wide>
          <GroupedSelectField
            label="Typ"
            value={data.type}
            onChange={(v) => update("type", v)}
            groups={a.type_groups || []}
          />
        </Wide>
        <TextField
          label="Modell"
          value={data.model}
          onChange={(v) => update("model", v)}
          placeholder="z. B. Neverfull MM oder Wayfarer"
        />
        <TextField
          label="Referenz / Seriennummer"
          value={data.reference}
          onChange={(v) => update("reference", v)}
        />
        <NumberField
          label="Baujahr / Ära"
          value={data.year}
          onChange={(v) => update("year", v)}
          step="1"
        />
      </Section>

      <Section title="Material & Optik">
        <TextField
          label="Hauptmaterial"
          value={data.material}
          onChange={(v) => update("material", v)}
          placeholder="z. B. Gelbgold, Kalbsleder, Acetat"
        />
        <TextField
          label="Zweites Material"
          value={data.secondary_material}
          onChange={(v) => update("secondary_material", v)}
          placeholder="z. B. Leder-Futter, Edelstahl-Scharniere"
        />
        <TextField
          label="Farbe"
          value={data.color}
          onChange={(v) => update("color", v)}
        />
        <TextField
          label="Stein / Besatz"
          value={data.stone}
          onChange={(v) => update("stone", v)}
          placeholder="z. B. Diamant, Saphir, ohne Stein"
        />
      </Section>

      <Section title="Einsatz">
        <Wide>
          <SelectField
            label="Stil"
            value={data.style}
            onChange={(v) => update("style", v)}
            options={a.styles || []}
          />
        </Wide>
        <Wide>
          <ChipMultiSelect
            label="Anlässe"
            value={data.occasions}
            onChange={(v) => update("occasions", v)}
            options={a.occasions || []}
          />
        </Wide>
      </Section>

      <Section title="Zustand & Kauf">
        <TextField
          label="Zustand"
          value={data.condition}
          onChange={(v) => update("condition", v)}
          placeholder="z. B. neu, sehr gut, gebraucht"
        />
        <button
          type="button"
          role="switch"
          aria-checked={!!data.authenticity_card}
          onClick={() => update("authenticity_card", data.authenticity_card ? 0 : 1)}
          className="flex items-end gap-3 border-b border-ink-900/25 pb-2.5 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="label-caps block text-muted">Papiere</span>
            <span className="mt-1 block text-[15px] text-ink-900">{data.authenticity_card ? "Zertifikat vorhanden" : "Keine Papiere"}</span>
          </span>
          <span className={`relative mb-0.5 h-6 w-10 flex-shrink-0 rounded-full transition ${data.authenticity_card ? "bg-ink-900" : "bg-hairline"}`}>
            <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-paper shadow transition-transform ${data.authenticity_card ? "translate-x-4" : ""}`} />
          </span>
        </button>
        <DateField
          label="Kaufdatum"
          value={data.purchase_date}
          onChange={(v) => update("purchase_date", v)}
        />
        <NumberField
          label="Kaufpreis"
          value={data.purchase_price}
          onChange={(v) => update("purchase_price", v)}
          unit={data.currency || "EUR"}
          step="1"
        />
        <NumberField
          label="Aktueller Wert"
          value={data.current_value}
          onChange={(v) => update("current_value", v)}
          unit={data.currency || "EUR"}
          step="1"
        />
        <DateField
          label="Garantie bis"
          value={data.warranty_until}
          onChange={(v) => update("warranty_until", v)}
        />
      </Section>

      <Section title="Notizen" columns={1}>
        <TextField
          label="Beschreibung"
          multiline
          value={data.description}
          onChange={(v) => update("description", v)}
        />
        <TextField
          label="Eigene Notizen"
          value={data.notes}
          onChange={(v) => update("notes", v)}
          placeholder="z. B. Geschenk zur Hochzeit, braucht Schuhputze"
        />
      </Section>
    </div>
  );
}
