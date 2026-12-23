import type { ModelId } from "@/lib/types";

export interface ModelLook {
  id: ModelId;
  label: string;
  skin: string;
  hair: { style: "long" | "bun" | "bob" | "curls"; colour: string };
  headscarf: string | null;
  /** An AI-generated person who can stand in for your own photo in a live try-on. Not a real person. */
  photo?: string;
}

/** Drawn figures for the simulated previews. Not real people. */
export const MODELS: Record<ModelId, ModelLook> = {
  aisyah: { id: "aisyah", label: "With headscarf", skin: "#C6936F", hair: { style: "bun", colour: "#2A1C18" }, headscarf: "#B9A2B0", photo: "/models/hana.jpg" },
  maya: { id: "maya", label: "Curly hair", skin: "#7A4A32", hair: { style: "curls", colour: "#1E1512" }, headscarf: null, photo: "/models/thea.jpg" },
  priya: { id: "priya", label: "Long hair", skin: "#A86F4B", hair: { style: "long", colour: "#1B1413" }, headscarf: null },
  hannah: { id: "hannah", label: "Short bob", skin: "#D6A482", hair: { style: "bob", colour: "#8A5432" }, headscarf: null },
};
