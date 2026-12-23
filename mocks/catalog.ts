import type { Garment } from "@/lib/types";

/** Fictional store. Every garment here is invented for the demo. */
export const STORE_NAME = "Atelier Sora";

export const CATALOG: Garment[] = [
  { id: "sena-midi", family: "sena", name: "Sena Midi", title: "Short-sleeve A-line midi dress, scoop neck, aubergine crepe", kind: "dress", colour: "#5A2A4B", colourName: "Aubergine", silhouette: "aline", covers: { arm: 0.34, leg: 0.68, neck: 0.42 }, price: 118, photo: "/garments/sena-midi.jpg" },
  { id: "sena-sleeve", family: "sena", name: "Sena Sleeve", title: "Long-sleeve A-line midi dress, scoop neck, aubergine crepe", kind: "dress", colour: "#5A2A4B", colourName: "Aubergine", silhouette: "aline", covers: { arm: 1, leg: 0.68, neck: 0.42 }, price: 132, photo: "/garments/sena-sleeve.jpg" },
  { id: "sena-long", family: "sena", name: "Sena Long", title: "Long-sleeve A-line maxi dress, ankle length, high neck, aubergine crepe", kind: "dress", colour: "#5A2A4B", colourName: "Aubergine", silhouette: "aline", covers: { arm: 1, leg: 1, neck: 0.72 }, price: 146, photo: "/garments/sena-long.jpg" },
  { id: "livia-slip", family: "livia", name: "Livia Slip", title: "Thin-strap column midi dress, straight neckline, petrol satin", kind: "dress", colour: "#1F4F5C", colourName: "Petrol", silhouette: "column", covers: { arm: 0, leg: 0.8, neck: 0.3 }, price: 104, photo: "/garments/livia-slip.jpg" },
  { id: "livia-column", family: "livia", name: "Livia Column", title: "Three-quarter sleeve column maxi dress, bateau neck, petrol satin", kind: "dress", colour: "#1F4F5C", colourName: "Petrol", silhouette: "column", covers: { arm: 0.74, leg: 0.98, neck: 0.58 }, price: 138 },
  { id: "marga-wrap", family: "marga", name: "Marga Wrap", title: "Elbow-sleeve wrap dress, V neck, knee length, saffron viscose", kind: "dress", colour: "#C98A1E", colourName: "Saffron", silhouette: "wrap", covers: { arm: 0.52, leg: 0.52, neck: 0.22 }, price: 96 },
  { id: "marga-long", family: "marga", name: "Marga Long", title: "Long-sleeve wrap maxi dress, V neck, ankle length, saffron viscose", kind: "dress", colour: "#C98A1E", colourName: "Saffron", silhouette: "wrap", covers: { arm: 1, leg: 0.97, neck: 0.36 }, price: 124 },
  { id: "nila-jacket", family: "nila", name: "Nila Jacket", title: "Open-front cropped jacket with long sleeves, ivory linen", kind: "layer", colour: "#F1ECDF", colourName: "Ivory", silhouette: "column", covers: { arm: 1, leg: 0, neck: 0 }, price: 72, photo: "/garments/nila-jacket.jpg" },
];

/** What can be tried on. A real try-on needs a product photo, so a garment without one is never offered or suggested there. */
export const storeFor = (live: boolean) => (live ? CATALOG.filter((g) => g.photo) : CATALOG);

export const DRESSES = CATALOG.filter((g) => g.kind === "dress");

export function garment(id: string): Garment {
  const g = CATALOG.find((x) => x.id === id);
  if (!g) throw new Error(`Unknown garment ${id}`);
  return g;
}
