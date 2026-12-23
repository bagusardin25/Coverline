import { notFound } from "next/navigation";
import { Lab } from "@/components/Lab";

/** Local bench for the on-device check. Not part of the product. */
export default function LabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Lab />;
}
