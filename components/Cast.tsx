import { asset } from "@/lib/device";

/** A dress from the catalogue. `sizes` says how wide it's shown, so a small screen gets the small file. */
export function Cast({ id, alt = "", sizes, eager = false, className = "" }: { id: string; alt?: string; sizes: string; eager?: boolean; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={asset(`/film/cast/${id}.webp`)} srcSet={`${asset(`/film/cast/${id}-480.webp`)} 480w, ${asset(`/film/cast/${id}.webp`)} 960w`} sizes={sizes} alt={alt} width={960} height={1280} loading={eager ? "eager" : "lazy"} decoding="async" className={className} />
  );
}
