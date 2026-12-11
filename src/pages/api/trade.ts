import { LASTFM_API_KEY } from "astro:env/server";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  getAlbumFavourite,
  getArtistPlays,
  getArtistTags,
  getSimilarArtists,
  getLoveBars,
  getTagArtists,
  getTopTracks,
  getTrackPlays,
} from "@/lib/lastfm";
import {
  defaultBars,
  howHeard,
  leadArtist,
  normalize,
  parseTrackLink,
  pickTrade,
  readLimited,
  readSeen,
  serviceLink,
  usefulTags,
  type LibraryTrack,
  type Received,
  type Song,
} from "@/lib/trade";
import { findListing, findYoutube, lookupSong } from "@/lib/trade-lookup";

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

function creditedArtists(song: Song) {
  return [...new Set([song.artist, leadArtist(song.artist)])];
}

async function getPlays(request: Request, received: Received | null) {
  if (!received) return { track: 0, artist: 0, favourite: null };
  const artists = creditedArtists(received);
  const album = received.kind === "album";
  const [track, artist, favourite] = await Promise.all([
    album
      ? [0]
      : Promise.all(
          artists.map((name) =>
            getTrackPlays(name, received.title, LASTFM_API_KEY),
          ),
        ),
    Promise.all(artists.map((name) => getArtistPlays(name, LASTFM_API_KEY))),
    album
      ? cached(
          request,
          `favourite/${encodeURIComponent(normalize(received.artist) + "/" + normalize(received.title))}`,
          86400,
          async () => ({
            title: await getAlbumFavourite(
              leadArtist(received.artist),
              received.title,
              LASTFM_API_KEY,
            ),
          }),
        )
      : { title: null },
  ]);
  return {
    track: Math.max(...track),
    artist: Math.max(...artist),
    favourite: favourite.title,
  };
}

async function getBars(request: Request) {
  try {
    return await cached(request, "bars", 21600, () =>
      getLoveBars(LASTFM_API_KEY),
    );
  } catch (error) {
    console.error("Last.fm bars lookup failed", error);
    return defaultBars;
  }
}

async function match(
  request: Request,
  library: LibraryTrack[],
  received: Song | null,
  seen: string[],
) {
  if (!received)
    return pickTrade(library, received, undefined, undefined, seen);
  const known = await Promise.all(
    creditedArtists(received).map((artist) => getSignals(request, artist)),
  );
  const similar = known.flatMap((signals) => signals?.similar ?? []);
  const close = pickTrade(
    library,
    received,
    { similar, tags: [] },
    undefined,
    seen,
  );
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
  return pickTrade(library, received, { similar, tags }, undefined, seen);
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const limit = await env.TRADE_LIMIT.limit({ key: clientAddress });
  if (!limit.success) {
    return fail(429, "That's a lot of trades. Try again in a minute.");
  }

  const tooLong = fail(413, "That link is too long.");
  if (Number(request.headers.get("content-length")) > 4000) return tooLong;
  let body: string | null;
  try {
    body = await readLimited(request.body, 4000, "reject");
  } catch {
    return fail(400, "Send a track link.");
  }
  if (body === null) return tooLong;
  let input: unknown;
  let seen: string[];
  try {
    const sent = JSON.parse(body) as { url?: unknown; seen?: unknown };
    input = sent.url;
    seen = readSeen(sent.seen);
  } catch {
    return fail(400, "Send a track link.");
  }
  const link = typeof input === "string" ? parseTrackLink(input) : null;
  if (!link) {
    return fail(
      400,
      "I need an album or track link from Spotify, Apple Music, YouTube, SoundCloud or Bandcamp.",
    );
  }

  try {
    const [received, library] = await Promise.all([
      cached(request, `received/${encodeURIComponent(link.url)}`, 86400, () =>
        lookupSong(link),
      ),
      getLibrary(request),
    ]);
    const [trade, plays, bars] = await Promise.all([
      match(request, library, received, seen),
      getPlays(request, received),
      getBars(request),
    ]);
    if (!trade) return fail(502, "I couldn't find a song to trade right now.");
    const listing = await cached(
      request,
      `listing/${encodeURIComponent(normalize(trade.track.artist) + "/" + normalize(trade.track.title))}`,
      86400,
      () => findListing(trade.track),
    );
    const direct =
      link.host === "youtube"
        ? (
            await cached(
              request,
              `youtube/${encodeURIComponent(normalize(trade.track.artist) + "/" + normalize(trade.track.title))}`,
              86400,
              async () => ({ url: await findYoutube(trade.track) }),
            )
          ).url
        : null;
    const heard = howHeard(plays, bars);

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
        trade.reason.kind === "tag"
          ? `tag:${trade.reason.tag}`
          : trade.reason.kind === "similar"
            ? `similar:${trade.reason.artist}`
            : "random",
      )
      .run();

    return Response.json(
      {
        received,
        track: {
          artist: trade.track.artist,
          title: trade.track.title,
          url: direct ?? serviceLink(link.host, trade.track) ?? listing.url,
          artwork: listing.artwork,
        },
        heard,
        favourite: heard === "favourite" ? plays.favourite : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Trade failed", error);
    return fail(502, "The trade fell through. Try again in a bit.");
  }
};
