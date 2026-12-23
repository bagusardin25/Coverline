import type { Metadata } from "next";
import { JoinFlow } from "@/components/JoinFlow";

export const metadata: Metadata = { title: "Your fitting", robots: { index: false } };

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <JoinFlow token={token} />;
}
