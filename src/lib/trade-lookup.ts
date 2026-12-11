import {
  metaContent,
  readLimited,
  sameSong,
  songFromApple,
  songFromBandcamp,
  songFromSoundcloud,
  songFromSpotify,
  songFromYoutube,
  type LibraryTrack,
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
    return songFromSpotify(
      metaContent(html, "og:title") ?? "",
      metaContent(html, "og:description") ?? "",
    );
  }
  if (link.host === "apple") {
    const html = await getText(`https://music.apple.com/us/song/_/${link.id}`);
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

export async function lookupSong(link: TrackLink) {
  try {
    return await lookup(link);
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
