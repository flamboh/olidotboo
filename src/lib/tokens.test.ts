import { describe, expect, test } from "bun:test";

import site from "../content/site.json";
import { normaliseText, parseTokens, serialiseSegments } from "./tokens";

const known = ["crescent", "t3Code", "email", "socials"];

describe("parseTokens", () => {
  test("returns plain text as one segment", () => {
    expect(parseTokens("Hii I'm Oliver!", known)).toEqual([
      { type: "text", value: "Hii I'm Oliver!" },
    ]);
  });

  test("returns nothing for an empty string", () => {
    expect(parseTokens("", known)).toEqual([]);
  });

  test("splits text around tokens and keeps the spacing", () => {
    expect(parseTokens("Working at {crescent}. Also {t3Code}", known)).toEqual([
      { type: "text", value: "Working at " },
      { type: "token", name: "crescent" },
      { type: "text", value: ". Also " },
      { type: "token", name: "t3Code" },
    ]);
  });

  test("handles tokens that touch each other", () => {
    expect(parseTokens("{email}{socials}", known)).toEqual([
      { type: "token", name: "email" },
      { type: "token", name: "socials" },
    ]);
  });

  test("leaves unknown tokens and stray braces as text", () => {
    expect(parseTokens("a {nope} b {crescent} c { d }", known)).toEqual([
      { type: "text", value: "a {nope} b " },
      { type: "token", name: "crescent" },
      { type: "text", value: " c { d }" },
    ]);
  });
});

describe("serialiseSegments", () => {
  test("writes tokens back in braces", () => {
    expect(
      serialiseSegments([
        { type: "text", value: "Reach me by " },
        { type: "token", name: "email" },
        { type: "text", value: "." },
      ]),
    ).toBe("Reach me by {email}.");
  });

  test("round-trips every intro line in the content file", () => {
    const tokens = [...Object.keys(site.mentions), "email", "socials"];
    for (const line of site.intro) {
      expect(serialiseSegments(parseTokens(line, tokens))).toBe(line);
    }
  });
});

describe("normaliseText", () => {
  test("collapses whitespace, including non-breaking spaces and newlines", () => {
    expect(normaliseText("  Director  of\n Finance ")).toBe(
      "Director of Finance",
    );
  });
});
