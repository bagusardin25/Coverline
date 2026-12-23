import type { Metadata } from "next";
import { NewParty } from "@/components/NewParty";

export const metadata: Metadata = { title: "Start a party" };

export default function NewPartyPage() {
  return <NewParty />;
}
