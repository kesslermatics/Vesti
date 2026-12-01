// Nach "Studiofoto neu erstellen", "Neu analysieren" oder neuen Fotos bleibt die Bild-Adresse gleich.
// Eine Versionsnummer in der Adresse sorgt dafür, dass der Browser sofort das neue Bild lädt.
const KEYS = ["image_url", "thumbnail_url", "ai_image_url", "ai_thumbnail_url"];
const LISTS = ["image_urls", "thumbnail_urls"];

function bump(url, version) {
  if (!url) return url;
  const clean = url.replace(/([?&])v=\d+(&|$)/, "$1").replace(/[?&]$/, "");
  return `${clean}${clean.includes("?") ? "&" : "?"}v=${version}`;
}

export default function freshImages(entry) {
  if (!entry) return entry;
  const version = Date.now();
  const out = { ...entry };
  for (const key of KEYS) if (out[key]) out[key] = bump(out[key], version);
  for (const key of LISTS) if (Array.isArray(out[key])) out[key] = out[key].map((u) => bump(u, version));
  return out;
}
