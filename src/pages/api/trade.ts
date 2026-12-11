import { LASTFM_API_KEY } from "astro:env/server";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getTopTracks } from "@/lib/lastfm";
import { parseTrackLink, pickTrade, type LibraryTrack } from "@/lib/trade";
import { findListing, lookupSong } from "@/lib/trade-lookup";

export const prerender = false;

function fail(status: number, error: string) {
  return Response.json({ error }, { status });
}

async function getLibrary(request: Request) {
  const cache = await caches.open("trade");
  const cacheKey = new Request(new URL("/api/trade/library", request.url));
  const cached = await cache.match(cacheKey);
  if (cached) return (await cached.json()) as LibraryTrack[];
  const library = await getTopTracks(LASTFM_API_KEY);
  await cache.put(
    cacheKey,
    Response.json(library, {
      headers: { "Cache-Control": "public, s-maxage=21600" },
    }),
  );
  return library;
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const limit = await env.TRADE_LIMIT.limit({ key: clientAddress });
  if (!limit.success) {
    return fail(429, "That's a lot of trades. Try again in a minute.");
  }

  const body = (await request.text()).slice(0, 2000);
  let input: unknown;
  try {
    input = (JSON.parse(body) as { url?: unknown }).url;
  } catch {
    return fail(400, "Send a track link.");
  }
  const link = typeof input === "string" ? parseTrackLink(input) : null;
  if (!link) {
    return fail(
      400,
      "I need a track link from Spotify, Apple Music, YouTube, SoundCloud or Bandcamp.",
    );
  }

  try {
    const [received, library] = await Promise.all([
      lookupSong(link),
      getLibrary(request),
    ]);
    const trade = pickTrade(library, received);
    if (!trade) return fail(502, "I couldn't find a song to trade right now.");
    const listing = await findListing(trade.track);

    await env.TRADES.prepare(
      "INSERT INTO trades (url, host, artist, title, gave_artist, gave_title, reason) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        link.url,
        link.host,
        received?.artist ?? null,
        received?.title ?? null,
        trade.track.artist,
        trade.track.title,
        trade.reason.kind,
      )
      .run();

    return Response.json(
      {
        received,
        track: {
          artist: trade.track.artist,
          title: trade.track.title,
          url: listing.url,
          artwork: listing.artwork,
        },
        reason: trade.reason,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Trade failed", error);
    return fail(502, "The trade fell through. Try again in a bit.");
  }
};
