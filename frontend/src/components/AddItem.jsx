import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { GroupedSelectField, NumberField, SelectField, TextField } from "./Field";
import BrandField from "./BrandField";
import { CareLabel, EditSection, MATERIAL_LABELS, detailLabel } from "./ItemDetail";
import {
  AddShell, AnalyzingStep, CaptureStep, ConfirmStep, DoneStep, PrimaryButton, SecondaryButton,
  StudioPreview, friendlyError, useImagePicker,
} from "./boutique/AddFlow";

// Welche Fotos sich lohnen – zugleich die Beschriftung der Foto-Plätze.
const SLOTS = [
  { label: "Vorderseite", hint: "das Hauptbild" },
  { label: "Rückseite", hint: "Schnitt & Details" },
  { label: "Etikett", hint: "Material & Pflege" },
  { label: "Innenseite", hint: "Futter" },
];

/**
 * Ein neues Kleidungsstück erfassen: Fotos auflegen, Vesti erkennt Kategorie, Material und
 * Details und setzt das Teil ins Studio, du prüfst das Etikett und speicherst.
 */
export default function AddItem({ open, onClose, meta, onCreated, seed }) {
  const picker = useImagePicker();
  const { images } = picker;
  const [step, setStep] = useState("capture");
  const [hint, setHint] = useState("");
  const [phase, setPhase] = useState(0); // 0 = Kategorie, 1 = Details, 2 = Studiofoto
  const [quick, setQuick] = useState(null);
  const [data, setData] = useState(null);
  const [encoded, setEncoded] = useState([]);
  const [aiImage, setAiImage] = useState(null); // { base64, mime }
  const [regenerating, setRegenerating] = useState(false);
  const [brands, setBrands] = useState({ mine: [], suggestions: [] });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) api.getBrands().then(setBrands).catch(() => {});
  }, [open]);

  // Gekauft von der Wunschliste: das Bild liegt schon als erstes Foto da, Marke und Name als Hinweis
  const seededRef = useRef(null);
  useEffect(() => {
    if (!open || !seed || seededRef.current === seed) return;
    seededRef.current = seed;
    picker.addFiles(seed.files);
    setHint(seed.hint || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seed]);

  function close() {
    picker.clear();
    setStep("capture"); setHint(""); setPhase(0); setQuick(null); setData(null); setEncoded([]);
    setAiImage(null); setRegenerating(false); setError(""); setSaving(false);
    onClose();
  }

  async function analyze() {
    if (!images.length) return;
    setError("");
    setPhase(0);
    setQuick(null);
    setData(null);
    setStep("analyzing");
    try {
      const q = await api.analyzeQuick(images.map((i) => i.file), hint.trim());
      setQuick(q);
      const imgs = q.images || [{ image_base64: q.image_base64, image_mime: q.image_mime }];
      setEncoded(imgs);

      setPhase(1);
      const detail = await api.analyzeDetail({ images: imgs, category: q.category, hint: hint.trim() });
      setData({
        name: detail.name, category: q.category, color: q.color, material: detail.material, pattern: detail.pattern,
        style: detail.style, occasion: detail.occasion, season: detail.season, description: detail.description,
        details: detail.details || {}, brand: detail.brand || "", quantity: 1,
      });

      // Das Studiofoto ist eine Zugabe: klappt es nicht, geht es ohne weiter.
      setPhase(2);
      try {
        const shot = await api.analyzeProductShot({ images: imgs, category: q.category, color: q.color, material: detail.material });
        if (shot?.ai_image_base64) setAiImage({ base64: shot.ai_image_base64, mime: shot.ai_image_mime });
      } catch {
        // ohne Studiofoto weiter
      }
      setStep("confirm");
    } catch (err) {
      setError(friendlyError(err));
      setStep("capture");
    }
  }

  const update = (key, value) => setData((d) => ({ ...d, [key]: value }));
  const updateDetail = (key, value) => setData((d) => ({ ...d, details: { ...d.details, [key]: value } }));

  async function regenerateShot() {
    if (!encoded.length || !data) return;
    setRegenerating(true);
    setError("");
    try {
      const shot = await api.analyzeProductShot({ images: encoded, category: data.category, color: data.color, material: data.material });
      if (shot?.ai_image_base64) setAiImage({ base64: shot.ai_image_base64, mime: shot.ai_image_mime });
    } catch (err) {
      setError(err.message || "Das Studiofoto konnte nicht erstellt werden.");
    } finally {
      setRegenerating(false);
    }
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const [primary, ...rest] = encoded;
      const created = await api.createItem({
        ...data,
        image_base64: primary.image_base64,
        image_mime: primary.image_mime,
        extra_images: rest,
        ai_image_base64: aiImage?.base64 || "",
        ai_image_mime: aiImage?.mime || "image/png",
      });
      setStep("done");
      setTimeout(() => { onCreated(created); close(); }, 2100);
    } catch (err) {
      setError(err.message || "Speichern fehlgeschlagen.");
      setSaving(false);
    }
  }

  const rowState = (i) => (phase > i ? "done" : phase === i ? "active" : "todo");
  const details = data?.details || {};
  const materialRows = Object.entries(details.material_details || {}).filter(([, v]) => v);
  const otherDetails = Object.entries(details).filter(([k, v]) => k !== "care_instructions" && k !== "material_details" && typeof v !== "object");

  const footer = step === "capture" ? (
    <PrimaryButton onClick={analyze} disabled={!images.length}>
      {images.length ? `${images.length} ${images.length === 1 ? "Foto" : "Fotos"} auswerten` : "Erst ein Foto auflegen"}
    </PrimaryButton>
  ) : step === "analyzing" ? (
    <SecondaryButton onClick={() => setStep("capture")}>Abbrechen</SecondaryButton>
  ) : step === "confirm" ? (
    <>
      <SecondaryButton onClick={() => setStep("capture")}>Zurück</SecondaryButton>
      <PrimaryButton onClick={save} busy={saving}>In den Schrank hängen</PrimaryButton>
    </>
  ) : null;

  return (
    <AddShell open={open} title="Neues Teil" step={step} onClose={close} error={error} footer={footer}>
      {step === "capture" && (
        <CaptureStep
          picker={picker}
          intro="Leg das Teil auf. Mehrere Fotos machen die Erkennung genauer – das Etikett verrät zum Beispiel das genaue Material."
          slots={SLOTS}
          hint={hint}
          onHint={setHint}
          hintPlaceholder="z. B. Nike, Größe M, 100 % Baumwolle"
        />
      )}

      {step === "analyzing" && (
        <AnalyzingStep
          images={images}
          rows={[
            { label: "Kategorie und Farbe erkennen", state: rowState(0), result: quick && `${quick.category} · ${quick.color}` },
            { label: "Material, Schnitt und Details lesen", state: rowState(1), result: data?.material },
            { label: "Das Teil ins Studio stellen", state: rowState(2) },
          ]}
          note={images.length > 1 ? `${images.length} Fotos werden gemeinsam ausgewertet.` : "Das dauert meist eine halbe Minute."}
        />
      )}

      {step === "confirm" && data && (
        <ConfirmStep>
          <StudioPreview aiImage={aiImage} original={images[0]?.url} photos={images} regenerating={regenerating} onRegenerate={regenerateShot} />

          <div>
            <p className="font-display text-[17px] italic text-ink-700">So hat Vesti das Teil erkannt. Korrigiere, was nicht stimmt.</p>
            <label className="mt-4 block">
              <span className="label-caps block text-muted">Name</span>
              <input
                value={data.name || ""}
                onChange={(e) => update("name", e.target.value)}
                placeholder="z. B. Blaues Leinenhemd"
                className="mt-1 w-full border-b border-ink-900/25 bg-transparent py-1.5 font-display text-[28px] font-semibold leading-tight text-ink-900 outline-none placeholder:text-muted/50 focus:border-ink-900"
              />
            </label>
          </div>

          <EditSection title="Einordnung">
            <GroupedSelectField label="Kategorie" value={data.category} onChange={(v) => update("category", v)} groups={meta.category_groups} />
            <BrandField value={data.brand} onChange={(v) => update("brand", v)} mine={brands.mine} suggestions={brands.suggestions} />
          </EditSection>

          <EditSection title="Aussehen">
            <TextField label="Farbe" value={data.color} onChange={(v) => update("color", v)} />
            <TextField label="Muster" value={data.pattern} onChange={(v) => update("pattern", v)} />
            <div className="col-span-2">
              <SelectField label="Material" value={data.material} onChange={(v) => update("material", v)} options={meta.materials} />
            </div>
          </EditSection>

          <EditSection title="Tragen">
            <SelectField label="Stil" value={data.style} onChange={(v) => update("style", v)} options={meta.styles} />
            <SelectField label="Anlass" value={data.occasion} onChange={(v) => update("occasion", v)} options={meta.occasions} />
            <SelectField label="Jahreszeit" value={data.season} onChange={(v) => update("season", v)} options={meta.seasons} />
            <NumberField label="Stückzahl" value={data.quantity ?? 1} onChange={(v) => update("quantity", Math.max(1, Number(v) || 1))} step="1" min="1" unit="Stk." />
          </EditSection>

          <TextField label="Beschreibung" multiline value={data.description} onChange={(v) => update("description", v)} />

          {otherDetails.length > 0 && (
            <EditSection title="Details">
              {otherDetails.map(([key, value]) => (
                <TextField key={key} label={detailLabel(key)} value={value || ""} onChange={(v) => updateDetail(key, v)} />
              ))}
            </EditSection>
          )}

          {(materialRows.length > 0 || details.care_instructions) && (
            <section className="space-y-4">
              <h3 className="label-caps border-b border-hairline pb-2 text-ink-900">Vom Etikett gelesen</h3>
              {materialRows.length > 0 && (
                <dl className="divide-y divide-hairline">
                  {materialRows.map(([k, v]) => (
                    <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
                      <dt className="text-[13px] text-muted">{MATERIAL_LABELS[k] || detailLabel(k)}</dt>
                      <dd className="text-right text-[14.5px] text-ink-900">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <CareLabel care={details.care_instructions} />
            </section>
          )}
        </ConfirmStep>
      )}

      {step === "done" && (
        <DoneStep
          image={aiImage ? `data:${aiImage.mime};base64,${aiImage.base64}` : images[0]?.url}
          name={data?.name || data?.category || "Neues Teil"}
          place="Hängt jetzt in deinem Schrank"
        />
      )}
    </AddShell>
  );
}
