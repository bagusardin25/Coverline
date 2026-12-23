import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[640px] px-5 py-20 sm:px-8">
      <h1 className="text-4xl">This page doesn&apos;t exist</h1>
      <p className="mt-4 text-lg text-ink-soft">The link may be incomplete.</p>
      <Link href="/" className="btn btn-primary mt-6">Go to the start</Link>
    </div>
  );
}
