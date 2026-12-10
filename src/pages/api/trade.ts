import { LASTFM_API_KEY } from "astro:env/server";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  getArtistTags,
  getSimilarArtists,
  getTagArtists,
  getTopTracks,
} from "@/lib/lastfm";
import {
  leadArtist,
  normalize,
  parseTrackLink,
  pickTrade,
  readLimited,
  usefulTags,
  type LibraryTrack,
  type Song,
} from "@/lib/trade";
import { findListing, lookupSong } from "@/lib/trade-lookup";

export const prerender = false;

function fail(status: number, error: string) {
  return Response.json({ error }, { status });
}

async function cached<T>(
  request: Request,
  key: string,
  maxAge: number,
  load: () => Promise<T>,
) {
  const cache = await caches.open("trade");
  const cacheKey = new Request(new URL(`/api/trade/${key}`, request.url));
  const hit = await cache.match(cacheKey);
  if (hit) return (await hit.json()) as T;
  const value = await load();
  if (value !== null) {
    await cache.put(
      cacheKey,
      Response.json(value, {
        headers: { "Cache-Control": `public, s-maxage=${maxAge}` },
      }),
    );
  }
  return value;
}

function getLibrary(request: Request) {
  return cached<LibraryTrack[]>(request, "library", 21600, () =>
    getTopTracks(LASTFM_API_KEY),
  );
}

async function quiet<T>(work: Promise<T[]>) {
  try {
    return await work;
  } catch (error) {
    console.error("Last.fm match lookup failed", error);
    return [];
  }
}

function getSignals(request: Request, artist: string) {
  return cached(
    request,
    `artist/${encodeURIComponent(normalize(artist))}`,
    86400,
    async () => {
      const [similar, tags] = await Promise.all([
        quiet(getSimilarArtists(artist, LASTFM_API_KEY)),
        quiet(getArtistTags(artist, LASTFM_API_KEY)),
      ]);
      return similar.length + tags.length > 0
        ? { similar, tags: usefulTags(tags, artist) }
        : null;
    },
  );
}

async function match(
  request: Request,
  library: LibraryTrack[],
  received: Song | null,
) {
  const direct = pickTrade(library, received);
  if (!received || direct?.reason.kind !== "random") return direct;
  const artists = [...new Set([received.artist, leadArtist(received.artist)])];
  const known = await Promise.all(
    artists.map((artist) => getSignals(request, artist)),
  );
  const similar = known.flatMap((signals) => signals?.similar ?? []);
  const close = pickTrade(library, received, { similar, tags: [] });
  if (close?.reason.kind !== "random") return close;
  const names = [
    ...new Set(known.flatMap((signals) => signals?.tags ?? [])),
  ].slice(0, 3);
  const tags = await Promise.all(
    names.map(async (name) => ({
      name,
      artists: await quiet(
        cached(request, `tag/${encodeURIComponent(name)}`, 86400, () =>
          getTagArtists(name, LASTFM_API_KEY),
        ),
      ),
    })),
  );
  return pickTrade(library, received, { similar, tags });
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const limit = await env.TRADE_LIMIT.limit({ key: clientAddress });
  if (!limit.success) {
    return fail(429, "That's a lot of trades. Try again in a minute.");
  }

  const tooLong = fail(413, "That link is too long.");
  if (Number(request.headers.get("content-length")) > 2000) return tooLong;
  let body: string | null;
  try {
    body = await readLimited(request.body, 2000, "reject");
  } catch {
    return fail(400, "Send a track link.");
  }
  if (body === null) return tooLong;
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
      cached(request, `song/${encodeURIComponent(link.url)}`, 86400, () =>
        lookupSong(link),
      ),
      getLibrary(request),
    ]);
    const trade = await match(request, library, received);
    if (!trade) return fail(502, "I couldn't find a song to trade right now.");
    const listing = await cached(
      request,
      `listing/${encodeURIComponent(normalize(trade.track.artist) + "/" + normalize(trade.track.title))}`,
      86400,
      () => findListing(trade.track),
    );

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
        "tag" in trade.reason
          ? `tag:${trade.reason.tag}`
          : "artist" in trade.reason
            ? `${trade.reason.kind}:${trade.reason.artist}`
            : trade.reason.kind,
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
