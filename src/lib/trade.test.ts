import { describe, expect, test } from "bun:test";

import { youtubeMatch } from "./trade-lookup";
import {
  albumFromSpotify,
  decodeEntities,
  describeTrade,
  howHeard,
  leadArtist,
  metaContent,
  parseTrackLink,
  pickTrade,
  readLimited,
  readSeen,
  sameSong,
  serviceLink,
  songFromApple,
  songFromBandcamp,
  songFromSoundcloud,
  songFromSpotify,
  songFromYoutube,
  songKey,
  usefulTags,
} from "./trade";

describe("parseTrackLink", () => {
  test("accepts track links and strips tracking", () => {
    expect(
      parseTrackLink(
        "https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT?si=abc",
      ),
    ).toEqual({
      host: "spotify",
      kind: "track",
      url: "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
      id: "4cOdK2wGLETKBW3PvgPWqT",
    });
    expect(
      parseTrackLink(
        "https://music.apple.com/us/album/alison/292885238?i=292885253&uo=4",
      ),
    ).toEqual({
      host: "apple",
      kind: "track",
      url: "https://music.apple.com/us/album/alison/292885238?i=292885253",
      id: "292885253",
    });
    expect(parseTrackLink("youtu.be/dQw4w9WgXcQ")?.url).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
    expect(
      parseTrackLink("https://music.youtube.com/watch?v=lYBUbBu4W08&list=x")
        ?.url,
    ).toBe("https://www.youtube.com/watch?v=lYBUbBu4W08");
    expect(
      parseTrackLink("https://soundcloud.com/forss/flickermood?in=a")?.url,
    ).toBe("https://soundcloud.com/forss/flickermood");
    expect(
      parseTrackLink("https://slowdive.bandcamp.com/track/kisses"),
    ).toEqual({
      host: "bandcamp",
      kind: "track",
      url: "https://slowdive.bandcamp.com/track/kisses",
    });
  });

  test("rejects everything else", () => {
    for (const input of [
      "",
      "hello",
      "https://example.com/track/1",
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
      "https://open.spotify.com.evil.com/track/4cOdK2wGLETKBW3PvgPWqT",
      "https://user@open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
      "https://music.apple.com/us/playlist/chill/pl.292885238",
      "https://www.youtube.com/playlist?list=abc",
      "https://soundcloud.com/forss",
      "https://evilbandcamp.com/track/kisses",
      "https://a.b.bandcamp.com/track/kisses",
      "javascript:alert(1)",
      `https://open.spotify.com/track/${"a".repeat(400)}`,
    ]) {
      expect(parseTrackLink(input)).toBeNull();
    }
  });
});

describe("reading song names", () => {
  test("Spotify", () => {
    expect(
      songFromSpotify(
        "Never Gonna Give You Up",
        "Rick Astley · Whenever You Need Somebody · Song · 1987",
      ),
    ).toEqual({ artist: "Rick Astley", title: "Never Gonna Give You Up" });
    expect(songFromSpotify("", "")).toBeNull();
  });

  test("Apple Music", () => {
    expect(songFromApple("Alison by Slowdive on Apple Music")).toEqual({
      artist: "Slowdive",
      title: "Alison",
    });
    expect(songFromApple("Apple Music")).toBeNull();
  });

  test("YouTube", () => {
    expect(
      songFromYoutube(
        "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
        "Rick Astley",
      ),
    ).toEqual({ artist: "Rick Astley", title: "Never Gonna Give You Up" });
    expect(
      songFromYoutube("Never Gonna Give You Up", "Rick Astley - Topic"),
    ).toEqual({ artist: "Rick Astley", title: "Never Gonna Give You Up" });
  });

  test("SoundCloud and Bandcamp", () => {
    expect(songFromSoundcloud("Flickermood by Forss", "Forss")).toEqual({
      artist: "Forss",
      title: "Flickermood",
    });
    expect(songFromBandcamp("kisses, by Slowdive")).toEqual({
      artist: "Slowdive",
      title: "kisses",
    });
  });

  test("meta tags", () => {
    const html = `<meta property="og:title" content="Rock &amp; Roll &#39;n&#x27; &quot;Soul&quot;" />`;
    expect(metaContent(html, "og:title")).toBe(`Rock & Roll 'n' "Soul"`);
    expect(metaContent(html, "og:image")).toBeNull();
    expect(decodeEntities("&bogus; &#0;")).toBe("&bogus; &#0;");
  });
});

describe("pickTrade", () => {
  const library = [
    { artist: "Slowdive", title: "Alison", url: "a", playcount: 9 },
    { artist: "Slowdive", title: "Sugar for the Pill", url: "b", playcount: 4 },
    { artist: "Jane Remover", title: "homeswitcher", url: "c", playcount: 5 },
    { artist: "Björk", title: "Hyperballad", url: "d", playcount: 3 },
  ];
  const none = { similar: [], tags: [] };

  test("never hands back the artist it was given", () => {
    for (const roll of [0, 0.4, 0.99]) {
      expect(
        pickTrade(
          library,
          { artist: "slowdive", title: "ALISON" },
          { similar: ["Slowdive"], tags: [] },
          () => roll,
        )?.track.artist,
      ).not.toBe("Slowdive");
    }
  });

  test("prefers an artist close to theirs", () => {
    expect(
      pickTrade(
        library,
        { artist: "Lush", title: "Sweetness and Light" },
        {
          similar: ["Ride", "bjork", "Slowdive"],
          tags: [{ name: "shoegaze", artists: ["Jane Remover"] }],
        },
        () => 0,
      ),
    ).toEqual({
      track: library[3],
      reason: { kind: "similar", artist: "Björk" },
    });
  });

  test("falls back to a shared genre, then to anything", () => {
    const received = { artist: "quannnic", title: "life imitates life" };
    expect(
      pickTrade(
        library,
        received,
        {
          similar: ["Nobody Here"],
          tags: [
            { name: "emo", artists: ["Nobody Here"] },
            { name: "shoegaze", artists: ["JANE REMOVER"] },
          ],
        },
        () => 0,
      ),
    ).toEqual({ track: library[2], reason: { kind: "tag", tag: "shoegaze" } });
    expect(pickTrade(library, received, none, () => 0)?.reason).toEqual({
      kind: "random",
    });
    expect(pickTrade(library, null, none, () => 0)?.reason).toEqual({
      kind: "random",
    });
  });

  test("finds the lead artist of a shared credit", () => {
    expect(leadArtist("Post Malone, Swae Lee")).toBe("Post Malone");
    expect(leadArtist("Charli xcx feat. Lorde")).toBe("Charli xcx");
    expect(leadArtist("Slowdive")).toBe("Slowdive");
  });

  test("leaves out the lead artist of a shared credit", () => {
    expect(
      pickTrade(
        library,
        { artist: "Jane Remover, Dazegxd", title: "Magic I Want U" },
        { similar: ["Jane Remover", "Slowdive"], tags: [] },
        () => 0,
      )?.reason,
    ).toEqual({ kind: "similar", artist: "Slowdive" });
    expect(
      pickTrade(
        [library[0]],
        { artist: "Slowdive, Someone", title: "Alison" },
        none,
      ),
    ).toBeNull();
  });

  test("recognises the same song across catalogues", () => {
    const song = { artist: "Slowdive", title: "Alison" };
    expect(
      sameSong(song, { artist: "slowdive", title: "Alison (Remastered)" }),
    ).toBe(true);
    expect(
      sameSong(song, { artist: "Slowdive", title: "When the Sun Hits" }),
    ).toBe(false);
    expect(
      sameSong(
        { artist: "Air", title: "Alison" },
        { artist: "Air Supply", title: "Alison" },
      ),
    ).toBe(false);
  });

  test("stops reading past the byte limit", async () => {
    const stream = (text: string) => new Response(text).body;
    expect(await readLimited(stream("hello"), 10, "reject")).toBe("hello");
    expect(await readLimited(stream("hello world"), 5, "reject")).toBeNull();
    expect(await readLimited(stream("hello world"), 5, "truncate")).toBe(
      "hello",
    );
    expect(await readLimited(null, 5, "reject")).toBe("");
  });

  test("returns nothing from an empty library", () => {
    expect(pickTrade([], null)).toBeNull();
  });

  test("skips tags that are not genres", () => {
    expect(
      usefulTags(
        [
          { name: "seen live", count: 100 },
          { name: "Shoegaze", count: 90 },
          { name: "british", count: 80 },
          { name: "Slowdive", count: 70 },
          { name: "90s", count: 60 },
          { name: "dream pop", count: 50 },
          { name: "ethereal", count: 40 },
          { name: "indie", count: 30 },
          { name: "noise", count: 2 },
        ],
        "Slowdive",
      ),
    ).toEqual(["shoegaze", "dream pop", "ethereal"]);
  });

  test("grades how well a song is known", () => {
    const bars = { loveTrack: 60, loveArtist: 600 };
    expect(howHeard({ track: 80, artist: 900 }, bars)).toBe("loveTrack");
    expect(howHeard({ track: 3, artist: 700 }, bars)).toBe("loveArtist");
    expect(howHeard({ track: 40, artist: 120 }, bars)).toBe("coolArtist");
    expect(howHeard({ track: 2, artist: 6 }, bars)).toBe("heardTrack");
    expect(howHeard({ track: 0, artist: 6 }, bars)).toBe("heardArtist");
    expect(howHeard({ track: 0, artist: 0 }, bars)).toBe("new");
    expect(howHeard({ track: 0, artist: 900, favourite: "Alison" }, bars)).toBe(
      "favourite",
    );
  });

  test("describes the trade", () => {
    const received = {
      artist: "Lush, Someone",
      title: "Ladykillers",
      kind: "track" as const,
    };
    const album = { artist: "Lush", title: "Split", kind: "album" as const };
    const next = "You should listen to:";
    const say = (
      heard: Parameters<typeof describeTrade>[0]["heard"],
      from: typeof received | typeof album | null = received,
      favourite: string | null = null,
    ) => describeTrade({ received: from, heard, favourite });
    expect(say("loveTrack")).toBe(`I love Ladykillers. ${next}`);
    expect(say("loveArtist")).toBe(`I love Lush. ${next}`);
    expect(say("coolArtist")).toBe(`Lush is cool. ${next}`);
    expect(say("heardTrack")).toBe(`I've heard that, good one. ${next}`);
    expect(say("heardArtist")).toBe(
      `I like Lush, but haven't heard this. I'll check it out. ${next}`,
    );
    expect(say("heardArtist", album)).toBe(
      `I like Lush, but haven't heard this. I'll check it out. ${next}`,
    );
    expect(say("favourite", album, "Hypocrite")).toBe(
      `My favorite off this album is Hypocrite. ${next}`,
    );
    expect(say("new")).toBe(`Nice, I'll check it out. ${next}`);
    expect(say("new", null)).toBe(`Cool, I'll check it out. ${next}`);
  });

  test("reads album links", () => {
    expect(
      parseTrackLink("https://open.spotify.com/album/1bt6q2SruMsBtcerNVtpZB"),
    ).toMatchObject({ host: "spotify", kind: "album" });
    expect(
      parseTrackLink("https://music.apple.com/us/album/souvlaki/1440833098"),
    ).toEqual({
      host: "apple",
      kind: "album",
      url: "https://music.apple.com/us/album/_/1440833098",
      id: "1440833098",
    });
    expect(
      parseTrackLink("https://slowdive.bandcamp.com/album/slowdive"),
    ).toMatchObject({ host: "bandcamp", kind: "album" });
    expect(
      parseTrackLink(
        "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
      ),
    ).toBeNull();
    expect(albumFromSpotify("Souvlaki - Album by Slowdive | Spotify")).toEqual({
      artist: "Slowdive",
      title: "Souvlaki",
    });
  });

  test("skips songs the visitor already got while others remain", () => {
    const seen = library.slice(1).map(songKey);
    expect(pickTrade(library, null, none, () => 0.99, seen)?.track).toBe(
      library[0],
    );
    expect(
      pickTrade(library, null, none, () => 0, library.map(songKey))?.track,
    ).toBe(library[0]);
    expect(readSeen(["a", 4, "b".repeat(200)])).toEqual(["a"]);
    expect(readSeen("nope")).toEqual([]);
  });

  test("picks the matching YouTube video", () => {
    const row = (title: string, detail: string, videoId: string) => ({
      musicResponsiveListItemRenderer: {
        flexColumns: [title, detail].map((text) => ({
          musicResponsiveListItemFlexColumnRenderer: {
            text: { runs: [{ text }] },
          },
        })),
        playlistItemData: { videoId },
      },
    });
    const data = {
      contents: {
        tabbedSearchResultsRenderer: {
          tabs: [
            {
              tabRenderer: {
                content: {
                  sectionListRenderer: {
                    contents: [
                      {
                        musicShelfRenderer: {
                          contents: [
                            row(
                              "Alison",
                              "Someone Else • X • 3:00",
                              "aaaaaaaaaaa",
                            ),
                            row(
                              "Alison",
                              "Slowdive • Souvlaki • 3:52",
                              "bbbbbbbbbbb",
                            ),
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    };
    expect(youtubeMatch(data, { artist: "Slowdive", title: "Alison" })).toBe(
      "https://www.youtube.com/watch?v=bbbbbbbbbbb",
    );
    expect(youtubeMatch(data, { artist: "Lush", title: "Alison" })).toBeNull();
  });

  test("links back on the service the visitor used", () => {
    const song = { artist: "Björk", title: "Army of Me" };
    expect(serviceLink("spotify", song)).toBe(
      "https://open.spotify.com/search/Bj%C3%B6rk%20Army%20of%20Me",
    );
    expect(serviceLink("apple", song)).toContain("music.apple.com/us/search");
    expect(serviceLink("youtube", song)).toContain("youtube.com/results");
    expect(serviceLink("soundcloud", song)).toContain("soundcloud.com/search");
    expect(serviceLink("bandcamp", song)).toBeNull();
  });
});
