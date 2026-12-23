"use client";

import { usePathname } from "next/navigation";
import { ReactLenis, useLenis } from "lenis/react";
import { useEffect } from "react";

/** Gives the wheel some weight. Touch keeps the phone's own feel, and reduced motion turns it off. */
export function SmoothScroll() {
  const path = usePathname(), lenis = useLenis();
  // A new page starts at rest, without the last page's momentum.
  useEffect(() => { lenis?.reset(); }, [path, lenis]);
  return <ReactLenis root options={{ lerp: 0.075, wheelMultiplier: 0.9, anchors: true, stopInertiaOnNavigate: true }} />;
}
