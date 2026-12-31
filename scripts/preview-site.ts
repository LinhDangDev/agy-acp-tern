#!/usr/bin/env bun
// Serve the static site from site/ and resolve the shared docs assets directly,
// mirroring how the Pages workflow stages them:
//   /assets/screenshots/* -> docs/screenshots/*
//   /assets/icon.*        -> docs/assets/icon.*
// Usage: bun run scripts/preview-site.ts   (PORT=4173 by default)

import { join, resolve, sep } from "node:path";

const root = resolve(import.meta.dir, "..");
const site = join(root, "site");
const docs = join(root, "docs");
const port = Number(process.env.PORT ?? 4173);

const resolveFile = (pathname: string) => {
  if (pathname.startsWith("/assets/screenshots/")) {
    return join(docs, "screenshots", pathname.slice("/assets/screenshots/".length));
  }
  if (/^\/assets\/icon\.(png|svg|ico)$/.test(pathname)) {
    return join(docs, "assets", pathname.slice("/assets/".length));
  }
  return join(site, pathname === "/" ? "index.html" : pathname);
};

const server = Bun.serve({
  port,
  async fetch(request) {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);
    const filePath = resolveFile(pathname);
    const sharedAsset =
      pathname.startsWith("/assets/screenshots/") || /^\/assets\/icon\.(png|svg|ico)$/.test(pathname);
    const base = sharedAsset ? docs : site;
    if (filePath !== base && !filePath.startsWith(base + sep)) {
      return new Response("Not found", { status: 404 });
    }
    const file = Bun.file(filePath);
    if (await file.exists()) return new Response(file);
    return new Response("Not found", { status: 404 });
  },
});

console.log(`Site preview: http://localhost:${server.port}/`);
