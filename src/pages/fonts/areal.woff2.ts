import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";

export const prerender = false;

export const GET: APIRoute = async () => {
  const font = await env.FONTS.get("areal.woff2");
  if (!font) return new Response(null, { status: 404 });
  return new Response(font.body, {
    headers: {
      "Content-Type": "font/woff2",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
};
