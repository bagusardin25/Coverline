import type { Metadata } from "next";
import { PartyBoard } from "@/components/PartyBoard";

export const metadata: Metadata = { title: "Party", robots: { index: false } };

export default async function PartyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PartyBoard token={token} />;
}
