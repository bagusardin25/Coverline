import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/** One version for the film, pictures and 3D. It follows their contents, so a new render gets a new address. */
function assetVersion() {
  const hash = createHash("sha256");
  for (const dir of ["film", "figure"]) {
    const root = path.join(process.cwd(), "public", dir);
    for (const f of readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort()) hash.update(path.relative(root, f).replaceAll("\\", "/")).update(readFileSync(f));
  }
  return hash.digest("hex").slice(0, 10);
}

const config: NextConfig = {
  reactStrictMode: true,
  // The server reads product photos from `public`, and the model photos to recognise a borrowed one. The film and 3D are only for browsers, so its functions leave them behind and start faster.
  outputFileTracingIncludes: { "/api/**": ["./public/garments/**", "./public/models/**"] },
  outputFileTracingExcludes: { "/api/**": ["film", "figure", "vendor"].map((dir) => `./public/${dir}/**`) },
  env: { NEXT_PUBLIC_ASSETS: assetVersion() },
  // Files under `public` are checked again on every visit unless we say otherwise. With a version in the address they never change.
  headers: async () => ["/film/:path*", "/figure/:path*"].map((source) => ({
    source, has: [{ type: "query" as const, key: "v" }], headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
  })),
};

export default config;
