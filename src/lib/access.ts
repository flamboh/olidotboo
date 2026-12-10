export interface AccessKey extends JsonWebKey {
  kid?: string;
}

export interface AccessOptions {
  teamDomain: string;
  audience: string;
  getKeys?: (teamDomain: string) => Promise<AccessKey[]>;
  now?: number;
}

function decode(part: string) {
  const text = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

function readJson(part: string) {
  return JSON.parse(new TextDecoder().decode(decode(part))) as Record<
    string,
    unknown
  >;
}

async function fetchKeys(teamDomain: string) {
  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Access keys request failed");
  const data = (await response.json()) as { keys?: AccessKey[] };
  return Array.isArray(data.keys) ? data.keys : [];
}

export async function verifyAccess(
  token: string | null,
  {
    teamDomain,
    audience,
    getKeys = fetchKeys,
    now = Date.now(),
  }: AccessOptions,
) {
  if (!token || !audience) return null;
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(teamDomain)) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const header = readJson(parts[0]);
    if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
    const jwk = (await getKeys(teamDomain)).find(
      (key) => key.kid === header.kid,
    );
    if (!jwk) return null;
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, [
      "verify",
    ]);
    const valid = await crypto.subtle.verify(
      algorithm,
      key,
      decode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!valid) return null;
    const claims = readJson(parts[1]);
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(audience)) return null;
    if (claims.iss !== `https://${teamDomain}`) return null;
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= now) return null;
    return typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}
