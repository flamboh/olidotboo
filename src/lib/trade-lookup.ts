import {
  albumFromSpotify,
  metaContent,
  readLimited,
  sameSong,
  songFromApple,
  songFromBandcamp,
  songFromSoundcloud,
  songFromSpotify,
  songFromYoutube,
  type LibraryTrack,
  type Received,
  type Song,
  type TrackLink,
} from "@/lib/trade";

const userAgent = "Mozilla/5.0 (compatible; olidotboo/1.0; +https://oli.boo)";

async function getText(url: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent, "Accept-Language": "en" },
    signal: AbortSignal.timeout(5000),
  });
  if (new URL(response.url).hostname !== new URL(url).hostname) {
    await response.body?.cancel();
    throw new Error("Lookup left its site");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Lookup failed with ${response.status}`);
  }
  return (await readLimited(response.body, 400_000, "truncate")) ?? "";
}

async function getJson<T>(url: string) {
  return JSON.parse(await getText(url)) as T;
}

interface Oembed {
  title?: string;
  author_name?: string;
}

interface DeezerResponse {
  data?: Array<{
    id?: number;
    title?: string;
    artist?: { name?: string };
    album?: { cover_medium?: string };
  }>;
}

async function lookup(link: TrackLink): Promise<Song | null> {
  if (link.host === "spotify") {
    const html = await getText(link.url);
    const title = metaContent(html, "og:title") ?? "";
    return (
      (link.kind === "album" ? albumFromSpotify(title) : null) ??
      songFromSpotify(title, metaContent(html, "og:description") ?? "")
    );
  }
  if (link.host === "apple") {
    const html = await getText(
      `https://music.apple.com/us/${link.kind === "album" ? "album" : "song"}/_/${link.id}`,
    );
    return songFromApple(metaContent(html, "og:title") ?? "");
  }
  if (link.host === "youtube") {
    const data = await getJson<Oembed>(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.url)}`,
    );
    return songFromYoutube(data.title ?? "", data.author_name ?? "");
  }
  if (link.host === "soundcloud") {
    const data = await getJson<Oembed>(
      `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(link.url)}`,
    );
    return songFromSoundcloud(data.title ?? "", data.author_name ?? "");
  }
  return songFromBandcamp(
    metaContent(await getText(link.url), "og:title") ?? "",
  );
}

export async function lookupSong(link: TrackLink): Promise<Received | null> {
  try {
    const found = await lookup(link);
    return found ? { ...found, kind: link.kind } : null;
  } catch (error) {
    console.error("Track lookup failed", link.host, error);
    return null;
  }
}

export interface Listing {
  url: string;
  artwork: string | null;
}

export async function findListing(track: LibraryTrack): Promise<Listing> {
  try {
    const term = encodeURIComponent(`${track.artist} ${track.title}`);
    const data = await getJson<DeezerResponse>(
      `https://api.deezer.com/search?q=${term}&limit=5`,
    );
    const match = data.data?.find(
      (result) =>
        result.id !== undefined &&
        sameSong(track, {
          artist: result.artist?.name ?? "",
          title: result.title ?? "",
        }),
    );
    if (match) {
      return {
        url: `https://song.link/d/${match.id}`,
        artwork: match.album?.cover_medium ?? null,
      };
    }
  } catch (error) {
    console.error("Listing lookup failed", error);
  }
  return { url: track.url, artwork: null };
}

interface YoutubeSearch {
  contents?: {
    tabbedSearchResultsRenderer?: {
      tabs?: Array<{
        tabRenderer?: {
          content?: {
            sectionListRenderer?: {
              contents?: Array<{
                musicShelfRenderer?: {
                  contents?: Array<{
                    musicResponsiveListItemRenderer?: {
                      flexColumns?: Array<{
                        musicResponsiveListItemFlexColumnRenderer?: {
                          text?: { runs?: Array<{ text?: string }> };
                        };
                      }>;
                      playlistItemData?: { videoId?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      }>;
    };
  };
}

export function youtubeMatch(data: YoutubeSearch, track: Song) {
  const sections =
    data.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content
      ?.sectionListRenderer?.contents ?? [];
  for (const section of sections) {
    for (const row of section.musicShelfRenderer?.contents ?? []) {
      const item = row.musicResponsiveListItemRenderer;
      const [title, detail] = (item?.flexColumns ?? []).map((column) =>
        (column.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [])
          .map((run) => run.text ?? "")
          .join(""),
      );
      const id = item?.playlistItemData?.videoId;
      if (
        id &&
        /^[\w-]{11}$/.test(id) &&
        sameSong(track, {
          artist: detail?.split(" • ")[0] ?? "",
          title: title ?? "",
        })
      ) {
        return `https://www.youtube.com/watch?v=${id}`;
      }
    }
  }
  return null;
}

export async function findYoutube(track: Song) {
  try {
    const response = await fetch(
      "https://music.youtube.com/youtubei/v1/search?prettyPrint=false",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0",
          Origin: "https://music.youtube.com",
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "WEB_REMIX",
              clientVersion: "1.20250101.01.00",
              hl: "en",
              gl: "US",
            },
          },
          query: `${track.artist} ${track.title}`,
          params: "EgWKAQIIAWoKEAkQAxAEEAoQBQ%3D%3D",
        }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const text = await readLimited(response.body, 1_000_000, "reject");
    return text ? youtubeMatch(JSON.parse(text) as YoutubeSearch, track) : null;
  } catch (error) {
    console.error("YouTube lookup failed", error);
    return null;
  }
}
