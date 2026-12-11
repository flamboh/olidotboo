import type { LibraryTrack } from "@/lib/trade";

export const periods = {
  "30": "1month",
  "90": "3month",
  "180": "6month",
} as const;

export type Period = keyof typeof periods;

export const limits = ["4", "8"] as const;

export type Limit = (typeof limits)[number];

export const kinds = ["artists", "tracks", "albums"] as const;

export type Kind = (typeof kinds)[number];

export interface TopEntry {
  name: string;
  artist?: string;
  playcount: number;
  url: string;
}

interface TopRow {
  name?: string;
  playcount?: string;
  url?: string;
  artist?: { name?: string };
}

interface TopResponse {
  topartists?: { artist?: TopRow[] };
  toptracks?: { track?: TopRow[] };
  topalbums?: { album?: TopRow[] };
  error?: number;
  message?: string;
}

interface TopTracksResponse {
  toptracks?: {
    track?: Array<{
      name?: string;
      playcount?: string;
      url?: string;
      artist?: { name?: string };
    }>;
  };
  error?: number;
  message?: string;
}

async function request<T extends { error?: number; message?: string }>(
  params: Record<string, string>,
  apiKey: string,
) {
  const query = new URLSearchParams({
    ...params,
    format: "json",
    api_key: apiKey,
  });
  const response = await fetch(`https://ws.audioscrobbler.com/2.0/?${query}`, {
    headers: { "User-Agent": "olidotboo/1.0 (https://oli.boo)" },
    signal: AbortSignal.timeout(6000),
  });
  const data = (await response.json()) as T;
  if (!response.ok || data.error) {
    throw new Error(data.message ?? "Last.fm request failed");
  }
  return data;
}

export async function getTopTracks(apiKey: string) {
  const data = await request<TopTracksResponse>(
    {
      method: "user.gettoptracks",
      user: "flamboh",
      period: "12month",
      limit: "300",
    },
    apiKey,
  );
  if (!Array.isArray(data.toptracks?.track)) {
    throw new Error("Last.fm request failed");
  }
  return data.toptracks.track.flatMap((track) => {
    const playcount = Number(track.playcount);
    if (
      !track.name ||
      !track.url ||
      !track.artist?.name ||
      !Number.isFinite(playcount)
    ) {
      return [];
    }
    return [
      {
        artist: track.artist.name,
        title: track.name,
        url: track.url,
        playcount,
      } satisfies LibraryTrack,
    ];
  });
}

interface SimilarResponse {
  similarartists?: { artist?: Array<{ name?: string }> };
  error?: number;
  message?: string;
}

interface TopTagsResponse {
  toptags?: { tag?: Array<{ name?: string; count?: number }> };
  error?: number;
  message?: string;
}

interface TagArtistsResponse {
  topartists?: { artist?: Array<{ name?: string }> };
  error?: number;
  message?: string;
}

function names(items: Array<{ name?: string }> | undefined) {
  return Array.isArray(items)
    ? items.flatMap((item) => (item.name ? [item.name] : []))
    : [];
}

export async function getSimilarArtists(artist: string, apiKey: string) {
  const data = await request<SimilarResponse>(
    { method: "artist.getsimilar", artist, autocorrect: "1", limit: "100" },
    apiKey,
  );
  return names(data.similarartists?.artist);
}

export async function getArtistTags(artist: string, apiKey: string) {
  const data = await request<TopTagsResponse>(
    { method: "artist.gettoptags", artist, autocorrect: "1" },
    apiKey,
  );
  const tags = data.toptags?.tag;
  return Array.isArray(tags)
    ? tags.flatMap((tag) =>
        tag.name ? [{ name: tag.name, count: Number(tag.count) || 0 }] : [],
      )
    : [];
}

export async function getTagArtists(tag: string, apiKey: string) {
  const data = await request<TagArtistsResponse>(
    { method: "tag.gettopartists", tag, limit: "500" },
    apiKey,
  );
  return names(data.topartists?.artist);
}

interface PlaysResponse {
  track?: { userplaycount?: string };
  artist?: { stats?: { userplaycount?: string } };
  error?: number;
  message?: string;
}

async function plays(params: Record<string, string>, apiKey: string) {
  try {
    const data = await request<PlaysResponse>(
      { ...params, username: "flamboh", autocorrect: "1" },
      apiKey,
    );
    const count = Number(
      data.track?.userplaycount ?? data.artist?.stats?.userplaycount,
    );
    return Number.isFinite(count) ? count : 0;
  } catch {
    return 0;
  }
}

export function getTrackPlays(artist: string, track: string, apiKey: string) {
  return plays({ method: "track.getInfo", artist, track }, apiKey);
}

export function getArtistPlays(artist: string, apiKey: string) {
  return plays({ method: "artist.getInfo", artist }, apiKey);
}

interface AlbumResponse {
  album?: {
    userplaycount?: number | string;
    tracks?: { track?: Array<{ name?: string }> | { name?: string } };
  };
  error?: number;
  message?: string;
}

export async function getAlbumFavourite(
  artist: string,
  album: string,
  apiKey: string,
) {
  try {
    const data = await request<AlbumResponse>(
      {
        method: "album.getInfo",
        artist,
        album,
        username: "flamboh",
        autocorrect: "1",
      },
      apiKey,
    );
    if (!(Number(data.album?.userplaycount) > 0)) return null;
    const listed = data.album?.tracks?.track;
    const tracks = names(
      Array.isArray(listed) ? listed : listed ? [listed] : [],
    ).slice(0, 20);
    const counts = await Promise.all(
      tracks.map((track) => getTrackPlays(artist, track, apiKey)),
    );
    const most = Math.max(0, ...counts);
    return most > 0 ? tracks[counts.indexOf(most)] : null;
  } catch {
    return null;
  }
}

interface BarResponse {
  topartists?: { artist?: Array<{ playcount?: string }> };
  toptracks?: { track?: Array<{ playcount?: string }> };
  error?: number;
  message?: string;
}

async function lowestOfTop(method: string, limit: number, apiKey: string) {
  const data = await request<BarResponse>(
    { method, user: "flamboh", period: "overall", limit: String(limit) },
    apiKey,
  );
  const rows = data.topartists?.artist ?? data.toptracks?.track;
  const count = Array.isArray(rows) ? Number(rows.at(-1)?.playcount) : NaN;
  if (!Number.isFinite(count) || count <= 0) {
    throw new Error("Last.fm request failed");
  }
  return count;
}

export async function getLoveBars(apiKey: string) {
  const [loveArtist, loveTrack] = await Promise.all([
    lowestOfTop("user.gettopartists", 40, apiKey),
    lowestOfTop("user.gettoptracks", 100, apiKey),
  ]);
  return { loveArtist, loveTrack };
}

export function isPeriod(value: string): value is Period {
  return value in periods;
}

export function isLimit(value: string): value is Limit {
  return limits.some((limit) => limit === value);
}

export function isKind(value: string): value is Kind {
  return kinds.some((kind) => kind === value);
}

export function readTop(data: TopResponse, limit: number) {
  const rows =
    data.topartists?.artist ?? data.toptracks?.track ?? data.topalbums?.album;
  if (!Array.isArray(rows)) throw new Error("Last.fm request failed");
  return rows.slice(0, limit).flatMap((row) => {
    const playcount = Number(row.playcount);
    if (!row.name || !row.url || !Number.isFinite(playcount)) return [];
    return [
      {
        name: row.name,
        ...(row.artist?.name ? { artist: row.artist.name } : {}),
        playcount,
        url: row.url,
      } satisfies TopEntry,
    ];
  });
}

export async function getTop(
  kind: Kind,
  period: Period,
  limit: Limit,
  apiKey: string,
) {
  const data = await request<TopResponse>(
    {
      method: `user.gettop${kind}`,
      user: "flamboh",
      period: periods[period],
      limit,
    },
    apiKey,
  );
  return readTop(data, Number(limit));
}
