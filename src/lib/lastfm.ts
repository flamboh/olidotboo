import type { LibraryTrack } from "@/lib/trade";

export const periods = {
  "30": "1month",
  "90": "3month",
  "180": "6month",
} as const;

export type Period = keyof typeof periods;

export const limits = ["4", "8"] as const;

export type Limit = (typeof limits)[number];

export interface Artist {
  name: string;
  playcount: number;
  url: string;
}

interface LastfmResponse {
  topartists?: {
    artist?: Array<{
      name?: string;
      playcount?: string;
      url?: string;
    }>;
  };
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

export function isPeriod(value: string): value is Period {
  return value in periods;
}

export function isLimit(value: string): value is Limit {
  return limits.some((limit) => limit === value);
}

export async function getTopArtists(
  period: Period,
  limit: Limit,
  apiKey: string,
) {
  const params = new URLSearchParams({
    method: "user.gettopartists",
    user: "flamboh",
    period: periods[period],
    limit,
    format: "json",
    api_key: apiKey,
  });
  const response = await fetch(`https://ws.audioscrobbler.com/2.0/?${params}`, {
    headers: { "User-Agent": "olidotboo/1.0 (https://oli.boo)" },
  });
  const data = (await response.json()) as LastfmResponse;

  if (!response.ok || data.error || !Array.isArray(data.topartists?.artist)) {
    throw new Error(data.message ?? "Last.fm request failed");
  }

  return data.topartists.artist.slice(0, Number(limit)).flatMap((artist) => {
    const playcount = Number(artist.playcount);
    if (!artist.name || !artist.url || !Number.isFinite(playcount)) return [];
    return [{ name: artist.name, playcount, url: artist.url } satisfies Artist];
  });
}
