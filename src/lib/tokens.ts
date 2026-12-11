export type Segment =
  | { type: "text"; value: string }
  | { type: "token"; name: string };

const tokenPattern = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

export function parseTokens(
  source: string,
  known: readonly string[],
): Segment[] {
  const segments: Segment[] = [];
  let text = "";
  let cursor = 0;
  for (const match of source.matchAll(tokenPattern)) {
    const name = match[1]!;
    if (!known.includes(name)) continue;
    text += source.slice(cursor, match.index);
    if (text) segments.push({ type: "text", value: text });
    segments.push({ type: "token", name });
    text = "";
    cursor = match.index + match[0].length;
  }
  text += source.slice(cursor);
  if (text) segments.push({ type: "text", value: text });
  return segments;
}

export function serialiseSegments(segments: readonly Segment[]): string {
  return segments
    .map((segment) =>
      segment.type === "text" ? segment.value : `{${segment.name}}`,
    )
    .join("");
}

export function normaliseText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
