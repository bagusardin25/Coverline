import type { Garment, Measurement, ModelId } from "@/lib/types";
import { MODELS } from "./people";

/** Stand-in for the on-device check: reads coverage from the drawn garment. */
export function simulateMeasurement(dress: Garment, layer: Garment | null, model: ModelId): Measurement {
  const scarf = MODELS[model].headscarf !== null;
  return {
    arm: Math.max(dress.covers.arm, layer?.covers.arm ?? 0),
    leg: dress.covers.leg,
    neck: scarf ? 1 : dress.covers.neck,
    hairVisible: !scarf,
  };
}
