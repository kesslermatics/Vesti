import { useEffect, useRef, useState } from "react";
import { api, fileToBase64 } from "../api";
import { AccessoryFields, FragranceFields, WatchFields } from "./CollectionForm";
import {
  AddShell, AnalyzingStep, CaptureStep, ConfirmStep, DoneStep, PrimaryButton, RecognitionNote, SecondaryButton,
  StudioPreview, friendlyError, useImagePicker,
} from "./boutique/AddFlow";

// Alles, was pro Sammlung unterschiedlich ist, liegt hier gebündelt.
// Der Ablauf selbst ist für Uhren, Düfte und Accessoires gleich.
const KINDS = {
  watch: {
    title: "Neue Uhr",
    place: "Liegt jetzt in deiner Uhrenbox",
    intro: "Fotografiere das Zifferblatt und wenn möglich den Gehäuseboden. Dort steht meist die Referenz – damit erkennt Vesti das genaue Modell samt Werk, Durchmesser und Wasserdichte.",
    hintPlaceholder: "z. B. Omega, 42 mm, von 2021",
    slotsKey: "watches",
    analysisRows: ["Zifferblatt und Gravuren lesen", "Technische Daten zum Modell ergänzen", "Die Uhr ins Studio legen"],
    fields: WatchFields,
    loadBrands: () => api.getWatchBrands(),
    analyze: (payload) => api.analyzeWatch(payload),
    shot: (d) => api.analyzeWatchShot({ images: d.images, brand: d.brand, model: d.model, dial_color: d.dial_color, case_material: d.case_material, band_material: d.band_material }),
    create: (payload) => api.createWatch(payload),
    label: (d) => d.name || [d.brand, d.model].filter(Boolean).join(" ") || "Uhr",
    identifiedHint: "Modell erkannt – die technischen Daten stammen aus dem Modellwissen.",
    unidentifiedHint: "Das genaue Modell war nicht lesbar. Die Angaben sind nach dem Foto geschätzt, prüf sie bitte.",
  },
  accessory: {
    title: "Neues Accessoire",
    place: "Liegt jetzt bei deinen Accessoires",
    intro: "Fotografiere das Stück von vorne. Bei Taschen hilft das Label im Innenfutter, bei Schmuck der Stempel, bei Brillen die Angaben am Bügel.",
    hintPlaceholder: "z. B. Louis Vuitton Neverfull, Ray-Ban Wayfarer",
    slots: [
      { label: "Vorderseite", hint: "das Hauptbild" },
      { label: "Logo", hint: "Marke & Prägung" },
      { label: "Label", hint: "Innenseite, Bügel" },
      { label: "Stempel", hint: "Material & Echtheit" },
    ],
    analysisRows: ["Logo, Prägungen und Labels lesen", "Material, Typ und Details ergänzen", "Das Stück ins Studio legen"],
    fields: AccessoryFields,
    loadBrands: () => api.getAccessoryBrands(),
    analyze: (payload) => api.analyzeAccessory(payload),
    shot: (d) => api.analyzeAccessoryShot({ images: d.images, type: d.type, brand: d.brand, name: d.name, color: d.color, material: d.material }),
    create: (payload) => api.createAccessory(payload),
    label: (d) => d.name || [d.brand, d.type].filter(Boolean).join(" ") || "Accessoire",
    identifiedHint: "Marke und Modell erkannt – die Details stammen aus dem Modellwissen.",
    unidentifiedHint: "Das Stück war nicht eindeutig lesbar. Was nicht erkannt wurde, ist leer – trag es gern selbst ein.",
  },
  fragrance: {
    title: "Neuer Duft",
    place: "Steht jetzt in deinem Regal",
    intro: "Einen Duft kann man nicht fotografieren – Vesti liest das Etikett. Fotografiere den Flakon so, dass Name und Konzentration gut lesbar sind.",
    hintPlaceholder: "z. B. Dior Sauvage Elixir, 60 ml",
    slotsKey: "fragrances",
    analysisRows: ["Etikett und Verpackung lesen", "Duftpyramide auf Parfumo nachschlagen", "Den Flakon ins Studio stellen"],
    fields: FragranceFields,
    loadBrands: () => api.getFragranceBrands(),
    analyze: (payload) => api.analyzeFragrance(payload),
    shot: (d) => api.analyzeFragranceShot({ images: d.images, brand: d.brand, name: d.name, family: d.family }),
    create: (payload) => api.createFragrance(payload),
    label: (d) => d.name || d.brand || "Duft",
    identifiedHint: "Duft erkannt – Pyramide und Charakter stammen aus dem Modellwissen.",
    unidentifiedHint: "Der Duft war nicht eindeutig lesbar. Die Noten sind bewusst leer geblieben, statt sie zu erfinden – trag sie gern selbst ein.",
  },
};

export default function AddCollectionItem({ open, kind, onClose, meta, onCreated, seed }) {
  const config = KINDS[kind] || KINDS.watch;
  const picker = useImagePicker();
  const { images } = picker;
  const [step, setStep] = useState("capture");
  const [hint, setHint] = useState("");
  const [phase, setPhase] = useState(0); // 0/1 = lesen und ergänzen (ein Aufruf), 2 = Studiofoto
  const [data, setData] = useState(null);
  const [encoded, setEncoded] = useState([]);
  const [identified, setIdentified] = useState(false);
  const [confidence, setConfidence] = useState("");
  const [aiImage, setAiImage] = useState(null);
  const [regenerating, setRegenerating] = useState(false);
  const [brands, setBrands] = useState({ mine: [], suggestions: [] });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) config.loadBrands().then(setBrands).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind]);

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
    setStep("capture"); setHint(""); setPhase(0); setData(null); setEncoded([]); setIdentified(false);
    setConfidence(""); setAiImage(null); setRegenerating(false); setError(""); setSaving(false);
    onClose();
  }

  async function analyze() {
    if (!images.length) return;
    setError("");
    setPhase(0);
    setStep("analyzing");
    try {
      const payloadImages = await Promise.all(
        images.map(async (img) => ({ image_base64: await fileToBase64(img.file), image_mime: img.file.type || "image/jpeg" }))
      );
      setEncoded(payloadImages);

      // Lesen und Ergänzen passieren in einem Aufruf – nach ein paar Sekunden springt die Anzeige weiter.
      setPhase(0);
      const timer = setTimeout(() => setPhase((p) => (p === 0 ? 1 : p)), 7000);
      const result = await config.analyze({ images: payloadImages, hint: hint.trim() });
      clearTimeout(timer);
      setData(result.metadata);
      setIdentified(result.identified);
      setConfidence(result.confidence || "");

      setPhase(2);
      try {
        const shot = await config.shot({ ...result.metadata, images: payloadImages });
        if (shot?.ai_image_base64) setAiImage({ base64: shot.ai_image_base64, mime: shot.ai_image_mime });
      } catch {
        // das Studiofoto ist eine Zugabe
      }
      setStep("confirm");
    } catch (err) {
      setError(friendlyError(err));
      setStep("capture");
    }
  }

  const update = (key, value) => setData((d) => ({ ...d, [key]: value }));

  async function regenerateShot() {
    if (!encoded.length || !data) return;
    setRegenerating(true);
    setError("");
    try {
      const shot = await config.shot({ ...data, images: encoded });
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
      const created = await config.create({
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

  const slots = config.slots || (meta?.[config.slotsKey]?.shot_hints || []).map(({ label, hint: h }) => ({ label, hint: h }));
  const rowState = (i) => (phase > i ? "done" : phase === i ? "active" : "todo");
  const Fields = config.fields;

  const footer = step === "capture" ? (
    <PrimaryButton onClick={analyze} disabled={!images.length}>
      {images.length ? `${images.length} ${images.length === 1 ? "Foto" : "Fotos"} auswerten` : "Erst ein Foto auflegen"}
    </PrimaryButton>
  ) : step === "analyzing" ? (
    <SecondaryButton onClick={() => setStep("capture")}>Abbrechen</SecondaryButton>
  ) : step === "confirm" ? (
    <>
      <SecondaryButton onClick={() => setStep("capture")}>Zurück</SecondaryButton>
      <PrimaryButton onClick={save} busy={saving}>Zur Sammlung</PrimaryButton>
    </>
  ) : null;

  return (
    <AddShell open={open} title={config.title} step={step} onClose={close} error={error} footer={footer}>
      {step === "capture" && (
        <CaptureStep picker={picker} intro={config.intro} slots={slots} hint={hint} onHint={setHint} hintPlaceholder={config.hintPlaceholder} />
      )}

      {step === "analyzing" && (
        <AnalyzingStep
          images={images}
          rows={config.analysisRows.map((label, i) => ({ label, state: rowState(i) }))}
          note={images.length > 1 ? `${images.length} Fotos werden gemeinsam ausgewertet.` : "Das dauert meist eine halbe Minute."}
        />
      )}

      {step === "confirm" && data && (
        <ConfirmStep>
          <StudioPreview aiImage={aiImage} original={images[0]?.url} photos={images} regenerating={regenerating} onRegenerate={regenerateShot} />
          <RecognitionNote
            identified={identified}
            text={kind === "fragrance" && identified
              ? (data.notes_source
                ? `Duft erkannt – die Noten stammen von ${data.notes_source}${data.notes_verified ? " (geprüfter Eintrag)" : ""}.${data.versions?.length > 1 ? ` Es gibt ${data.versions.length} Versionen; die passende wählst du später auf der Duft-Seite.` : ""}`
                : "Duft erkannt, aber auf Parfumo und Fragrantica nicht gefunden. Die Noten sind von der KI geschätzt – prüf sie bitte.")
              : identified ? config.identifiedHint : config.unidentifiedHint}
            confidence={confidence}
          />
          <Fields data={data} update={update} meta={meta} brands={brands} />
        </ConfirmStep>
      )}

      {step === "done" && (
        <DoneStep
          image={aiImage ? `data:${aiImage.mime};base64,${aiImage.base64}` : images[0]?.url}
          name={config.label(data || {})}
          place={config.place}
        />
      )}
    </AddShell>
  );
}
