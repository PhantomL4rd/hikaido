import type { RequestEvent } from "@sveltejs/kit";
import { fromJsx } from "@takumi-rs/helpers/jsx";
import { type Font, initSync, Renderer } from "@takumi-rs/wasm";
import wasm from "@takumi-rs/wasm/takumi_wasm_bg.wasm?module";
import type { ReactNode } from "react";
import { base } from "#lib/paths";
import { FONT_700_BASE64, FONT_900_BASE64 } from "./assets.generated.js";
import { OG_HEIGHT, OG_WIDTH } from "./templates";

const boldFont = Uint8Array.from(atob(FONT_700_BASE64), (c) =>
  c.charCodeAt(0),
).buffer;
initSync({ module: wasm });
const renderer = new Renderer();
let fullFont: ArrayBuffer | undefined;
const blackFont = Uint8Array.from(atob(FONT_900_BASE64), (c) =>
  c.charCodeAt(0),
).buffer;
async function fonts(e: RequestEvent): Promise<Font[]> {
  if (!fullFont) {
    const path = `${base}/fonts/ZenMaruGothic-Bold.ttf`;
    const r = import.meta.env.DEV
      ? await e.fetch(path)
      : await e.locals.env.ASSETS.fetch(`https://assets.internal${path}`);
    if (!r.ok) throw new Error("OGP font could not be loaded");
    fullFont = await r.arrayBuffer();
  }
  return [
    {
      name: "Zen Maru Gothic Full",
      data: fullFont,
      weight: 900,
      style: "normal",
    },
    { name: "Zen Maru Gothic", data: boldFont, weight: 700, style: "normal" },
    { name: "Zen Maru Gothic", data: blackFont, weight: 900, style: "normal" },
  ];
}
export async function renderPng(element: ReactNode, e: RequestEvent) {
  const { node, css } = await fromJsx(element, { defaultStyles: false });
  const png = await renderer.render(node, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    format: "png",
    fonts: await fonts(e),
    css,
  });
  return png.buffer;
}
export async function ogResponse(e: RequestEvent, element: ReactNode) {
  const cache = (globalThis.caches as CacheStorage & { default?: Cache })
    .default;
  const key = new Request(`${e.url.origin}${e.url.pathname}?version=brand-5`);
  const cached = await cache?.match(key);
  const internal =
    cached ||
    new Response(await renderPng(element, e), {
      headers: {
        "content-type": "image/png",
        "cache-control": "public, max-age=86400",
      },
    });
  if (!cached && cache) e.locals.waitUntil(cache.put(key, internal.clone()));
  return new Response(internal.body, {
    headers: {
      "content-type": "image/png",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
}
