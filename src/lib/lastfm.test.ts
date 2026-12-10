import { expect, test } from "bun:test";

import { isKind, readTop } from "./lastfm";

test("reads top artists, tracks and albums", () => {
  expect(
    readTop(
      {
        topartists: {
          artist: [
            { name: "brakence", playcount: "382", url: "a" },
            { name: "broken", url: "b" },
            { name: "Jane Remover", playcount: "328", url: "c" },
            { name: "2hollis", playcount: "300", url: "d" },
          ],
        },
      },
      3,
    ),
  ).toEqual([
    { name: "brakence", playcount: 382, url: "a" },
    { name: "Jane Remover", playcount: 328, url: "c" },
  ]);
  expect(
    readTop(
      {
        toptracks: {
          track: [
            {
              name: "Cheerleader",
              playcount: "40",
              url: "t",
              artist: { name: "Porter Robinson" },
            },
          ],
        },
      },
      8,
    ),
  ).toEqual([
    { name: "Cheerleader", artist: "Porter Robinson", playcount: 40, url: "t" },
  ]);
  expect(
    readTop(
      {
        topalbums: {
          album: [
            {
              name: "BRAT",
              playcount: "90",
              url: "l",
              artist: { name: "Charli xcx" },
            },
          ],
        },
      },
      8,
    )[0].artist,
  ).toBe("Charli xcx");
  expect(() => readTop({}, 4)).toThrow();
  expect(isKind("albums")).toBe(true);
  expect(isKind("playlists")).toBe(false);
});
