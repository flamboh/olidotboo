export type Host = "spotify" | "apple" | "youtube" | "soundcloud" | "bandcamp";

export interface TrackLink {
  host: Host;
  url: string;
  id?: string;
}

export interface Song {
  artist: string;
  title: string;
}

export interface LibraryTrack extends Song {
  url: string;
  playcount: number;
}

const youtubeHosts = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);

export function parseTrackLink(input: string): TrackLink | null {
  const text = input.trim();
  if (text.length === 0 || text.length > 300) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  if (host === "open.spotify.com") {
    const id = /^\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{10,30})\/?$/.exec(
      path,
    )?.[1];
    return id
      ? { host: "spotify", url: `https://open.spotify.com/track/${id}`, id }
      : null;
  }

  if (host === "music.apple.com") {
    const id =
      url.searchParams.get("i") ??
      /^\/[a-z]{2}\/song\/.*?(\d+)$/.exec(path)?.[1];
    if (!id || !/^\d{1,20}$/.test(id)) return null;
    return { host: "apple", url: `https://music.apple.com${path}?i=${id}`, id };
  }

  if (youtubeHosts.has(host) || host === "youtu.be") {
    const id =
      host === "youtu.be"
        ? path.slice(1)
        : path === "/watch"
          ? url.searchParams.get("v")
          : null;
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    return {
      host: "youtube",
      url: `https://www.youtube.com/watch?v=${id}`,
      id,
    };
  }

  if (host === "soundcloud.com" || host === "m.soundcloud.com") {
    const match = /^\/([\w-]+)\/([\w-]+)\/?$/.exec(path);
    if (!match || match[2] === "sets") return null;
    return {
      host: "soundcloud",
      url: `https://soundcloud.com/${match[1]}/${match[2]}`,
    };
  }

  if (/^[a-z0-9-]+\.bandcamp\.com$/.test(host)) {
    const slug = /^\/track\/([\w-]+)\/?$/.exec(path)?.[1];
    return slug
      ? { host: "bandcamp", url: `https://${host}/track/${slug}` }
      : null;
  }

  return null;
}

const entities: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  nbsp: " ",
};

export function decodeEntities(text: string) {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, code: string) => {
      if (code[0] !== "#") return entities[code.toLowerCase()] ?? match;
      const point =
        code[1].toLowerCase() === "x"
          ? Number.parseInt(code.slice(2), 16)
          : Number.parseInt(code.slice(1), 10);
      return point > 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : match;
    },
  );
}

export function metaContent(html: string, property: string) {
  const tag = new RegExp(
    `<meta[^>]+property=["']${property}["'][^>]*>`,
    "i",
  ).exec(html)?.[0];
  const content = tag && /content=(["'])(.*?)\1/i.exec(tag)?.[2];
  return content ? decodeEntities(content).trim() : null;
}

function song(artist: string | undefined, title: string | undefined) {
  const cleanArtist = artist?.trim().slice(0, 200);
  const cleanTitle = title?.trim().slice(0, 200);
  return cleanArtist && cleanTitle
    ? ({ artist: cleanArtist, title: cleanTitle } satisfies Song)
    : null;
}

export function songFromSpotify(title: string, description: string) {
  return song(description.split(" · ")[0], title);
}

export function songFromApple(title: string) {
  const clean = title.replace(/ on Apple\u00a0?\s?Music$/, "");
  const index = clean.lastIndexOf(" by ");
  return index > 0 ? song(clean.slice(index + 4), clean.slice(0, index)) : null;
}

const videoNoise =
  /\s*[([][^)\]]*(official|video|audio|lyric|remaster|visuali[sz]er|\bhd\b|\b4k\b|\bmv\b)[^)\]]*[)\]]/gi;

export function songFromYoutube(title: string, author: string) {
  const clean = title.replace(videoNoise, "").trim();
  const channel = author.replace(/\s+-\s+Topic$/i, "").replace(/VEVO$/i, "");
  const split = /^(.+?)\s+[-–—]\s+(.+)$/.exec(clean);
  return split ? song(split[1], split[2]) : song(channel, clean);
}

export function songFromSoundcloud(title: string, author: string) {
  const index = title.lastIndexOf(" by ");
  return index > 0
    ? song(title.slice(index + 4), title.slice(0, index))
    : song(author, title);
}

export function songFromBandcamp(title: string) {
  const index = title.lastIndexOf(", by ");
  return index > 0 ? song(title.slice(index + 5), title.slice(0, index)) : null;
}

export function normalize(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export function leadArtist(artist: string) {
  return artist.split(/,| & | feat\.? | ft\.? | featuring | x /i)[0].trim();
}

export function pickRandom<T>(items: T[], random: () => number) {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))];
}

export type Reason =
  | { kind: "similar"; artist: string }
  | { kind: "tag"; tag: string }
  | { kind: "random" };

export interface Trade {
  track: LibraryTrack;
  reason: Reason;
}

export interface Signals {
  similar: string[];
  tags: Array<{ name: string; artists: string[] }>;
}

const vagueTags =
  /^(seen live|favou?rites?|favou?rite (songs|artists|albums)|(fe)?male vocalists?|all|love|loved|awesome|beautiful|cool|good|great|best|albums i own|spotify|under \d+ listeners|\d{2,4}s?|american|british|english|canadian|australian|german|french|swedish|japanese|korean|usa|uk)$/;

export function usefulTags(
  tags: Array<{ name: string; count: number }>,
  artist: string,
  limit = 3,
) {
  const own = normalize(artist);
  return tags
    .filter(
      (tag) =>
        tag.count >= 10 &&
        !vagueTags.test(tag.name.toLowerCase()) &&
        normalize(tag.name) !== own,
    )
    .slice(0, limit)
    .map((tag) => tag.name.toLowerCase());
}

function artistKeys(artist: string) {
  return [normalize(artist), normalize(leadArtist(artist))].filter(Boolean);
}

export function pickTrade(
  library: LibraryTrack[],
  received: Song | null,
  signals: Signals = { similar: [], tags: [] },
  random: () => number = Math.random,
): Trade | null {
  const theirs = new Set(received ? artistKeys(received.artist) : []);
  const pool = library.filter(
    (track) => !artistKeys(track.artist).some((key) => theirs.has(key)),
  );
  if (pool.length === 0) return null;

  const byArtist = new Map<string, LibraryTrack[]>();
  for (const track of pool) {
    const key = normalize(track.artist);
    byArtist.set(key, [...(byArtist.get(key) ?? []), track]);
  }

  const close = signals.similar
    .flatMap((name) => {
      const tracks = byArtist.get(normalize(name));
      return tracks ? [tracks] : [];
    })
    .slice(0, 3);
  if (close.length > 0) {
    const track = pickRandom(pickRandom(close, random), random);
    return { track, reason: { kind: "similar", artist: track.artist } };
  }

  for (const tag of signals.tags) {
    const artists = new Set(tag.artists.map(normalize));
    const tagged = [...byArtist]
      .filter(([key]) => artists.has(key))
      .map(([, tracks]) => tracks);
    if (tagged.length > 0) {
      const track = pickRandom(pickRandom(tagged, random), random);
      return { track, reason: { kind: "tag", tag: tag.name } };
    }
  }

  return { track: pickRandom(pool, random), reason: { kind: "random" } };
}

export type Heard =
  | "loveTrack"
  | "loveArtist"
  | "heardTrack"
  | "heardArtist"
  | "new";

export interface Plays {
  track: number;
  artist: number;
}

export function howHeard(plays: Plays): Heard {
  if (plays.track >= 10) return "loveTrack";
  if (plays.artist >= 50) return "loveArtist";
  if (plays.track >= 1) return "heardTrack";
  if (plays.artist >= 1) return "heardArtist";
  return "new";
}

export interface TradeResponse {
  received: Song | null;
  heard: Heard;
  track: Song & { url: string; artwork: string | null };
}

export function describeTrade(
  trade: Pick<TradeResponse, "received" | "heard">,
) {
  const { received, heard } = trade;
  const next = "You should listen to:";
  if (!received) return `Thanks, I'll check it out. ${next}`;
  if (heard === "loveTrack") return `I love ${received.title}. ${next}`;
  if (heard === "loveArtist") {
    return `I love ${leadArtist(received.artist)}. ${next}`;
  }
  if (heard === "heardTrack") return `I've heard that, good one. ${next}`;
  if (heard === "heardArtist") {
    return `I know ${leadArtist(received.artist)}, but not this one. I'll check it out. ${next}`;
  }
  return `Nice, I'll check it out. ${next}`;
}

export function serviceLink(host: Host, song: Song) {
  const term = encodeURIComponent(`${song.artist} ${song.title}`);
  if (host === "spotify") return `https://open.spotify.com/search/${term}`;
  if (host === "apple") return `https://music.apple.com/us/search?term=${term}`;
  if (host === "youtube") {
    return `https://www.youtube.com/results?search_query=${term}`;
  }
  if (host === "soundcloud") {
    return `https://soundcloud.com/search/sounds?q=${term}`;
  }
  return null;
}

export async function readLimited(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
  onOverflow: "truncate" | "reject",
) {
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      if (onOverflow === "reject") return null;
      text += decoder.decode(
        value.subarray(0, value.byteLength - (size - maxBytes)),
      );
      return text;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

export function sameSong(a: Song, b: Song) {
  const [artistA, artistB] = [normalize(a.artist), normalize(b.artist)];
  const [leadA, leadB] = [
    normalize(leadArtist(a.artist)),
    normalize(leadArtist(b.artist)),
  ];
  const [titleA, titleB] = [normalize(a.title), normalize(b.title)];
  if (!titleA || !titleB || !leadA || !leadB) return false;
  const artists = artistA === artistB || leadA === leadB;
  const titles =
    titleA === titleB || titleA.startsWith(titleB) || titleB.startsWith(titleA);
  return artists && titles;
}
