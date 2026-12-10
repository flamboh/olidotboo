import { describe, expect, test } from "bun:test";

import { verifyAccess } from "./access";

const teamDomain = "example.cloudflareaccess.com";
const audience = "aud-123";
const now = 1_800_000_000_000;

function encode(value: object | Uint8Array) {
  const bytes =
    value instanceof Uint8Array
      ? value
      : new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function setup() {
  const algorithm = {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  };
  const pair = await crypto.subtle.generateKey(algorithm, true, [
    "sign",
    "verify",
  ]);
  const jwk = {
    ...(await crypto.subtle.exportKey("jwk", pair.publicKey)),
    kid: "key-1",
  };
  const sign = async (claims: object, header: object = {}) => {
    const body = `${encode({ alg: "RS256", kid: "key-1", ...header })}.${encode(claims)}`;
    const signature = await crypto.subtle.sign(
      algorithm.name,
      pair.privateKey,
      new TextEncoder().encode(body),
    );
    return `${body}.${encode(new Uint8Array(signature))}`;
  };
  const check = (token: string | null, options: object = {}) =>
    verifyAccess(token, {
      teamDomain,
      audience,
      getKeys: async () => [jwk],
      now,
      ...options,
    });
  return { sign, check };
}

const claims = {
  aud: [audience],
  iss: `https://${teamDomain}`,
  exp: now / 1000 + 600,
  email: "me@example.com",
};

describe("verifyAccess", () => {
  test("accepts a token Cloudflare Access signed for this page", async () => {
    const { sign, check } = await setup();
    expect(await check(await sign(claims))).toBe("me@example.com");
  });

  test("rejects everything else", async () => {
    const { sign, check } = await setup();
    const other = await setup();
    const good = await sign(claims);
    expect(await check(null)).toBeNull();
    expect(await check("nope")).toBeNull();
    expect(await check(await other.sign(claims))).toBeNull();
    expect(await check(await sign({ ...claims, aud: ["other"] }))).toBeNull();
    expect(
      await check(await sign({ ...claims, iss: "https://evil.example" })),
    ).toBeNull();
    expect(
      await check(await sign({ ...claims, exp: now / 1000 - 1 })),
    ).toBeNull();
    expect(await check(await sign(claims, { alg: "none" }))).toBeNull();
    expect(await check(good.slice(0, -4) + "AAAA")).toBeNull();
    expect(await check(good, { audience: "" })).toBeNull();
    expect(await check(good, { teamDomain: "evil.example" })).toBeNull();
    const [head, , signature] = good.split(".");
    expect(
      await check(
        `${head}.${encode({ ...claims, email: "x@example.com" })}.${signature}`,
      ),
    ).toBeNull();
  });
});
