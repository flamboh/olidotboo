import { describe, expect, test } from "bun:test";

import {
  decodeEntities,
  describeTrade,
  metaContent,
  parseTrackLink,
  pickTrade,
  songFromApple,
  songFromBandcamp,
  songFromSoundcloud,
  songFromSpotify,
  songFromYoutube,
} from "./trade";

describe("parseTrackLink", () => {
  test("accepts track links and strips tracking", () => {
    expect(
      parseTrackLink(
        "https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT?si=abc",
      ),
    ).toEqual({
      host: "spotify",
      url: "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
      id: "4cOdK2wGLETKBW3PvgPWqT",
    });
    expect(
      parseTrackLink(
        "https://music.apple.com/us/album/alison/292885238?i=292885253&uo=4",
      ),
    ).toEqual({
      host: "apple",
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
      url: "https://slowdive.bandcamp.com/track/kisses",
    });
  });

  test("rejects everything else", () => {
    for (const input of [
      "",
      "hello",
      "https://example.com/track/1",
      "https://open.spotify.com/album/4cOdK2wGLETKBW3PvgPWqT",
      "https://open.spotify.com.evil.com/track/4cOdK2wGLETKBW3PvgPWqT",
      "https://user@open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
      "https://music.apple.com/us/album/souvlaki/292885238",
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
    {
      artist: "Jane Remover",
      title: "Dancing with your eyes closed",
      url: "b",
      playcount: 5,
    },
  ];

  test("never hands back the song it was given", () => {
    for (const roll of [0, 0.4, 0.99]) {
      expect(
        pickTrade(library, { artist: "slowdive", title: "ALISON" }, () => roll)
          ?.track.title,
      ).toBe("Dancing with your eyes closed");
    }
  });

  test("returns nothing from an empty library", () => {
    expect(pickTrade([], null)).toBeNull();
  });

  test("describes the trade", () => {
    expect(
      describeTrade({
        received: { artist: "Slowdive", title: "Alison" },
        reason: { kind: "random" },
      }),
    ).toBe("Thanks for Alison by Slowdive. Here's one I've had on repeat.");
    expect(describeTrade({ received: null, reason: { kind: "random" } })).toBe(
      "Thanks, I'll give it a listen. Here's one I've had on repeat.",
    );
  });
});
