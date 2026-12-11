import { readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

const endpoint = "/__edit/content";
const contentFile = "src/content/site.json";

function findString(data: unknown, path: string) {
  const keys = path.split(".");
  const last = keys.pop();
  let node = data;
  for (const key of keys) {
    if (typeof node !== "object" || node === null) return;
    if (!Object.hasOwn(node, key)) return;
    node = (node as Record<string, unknown>)[key];
  }
  if (typeof node !== "object" || node === null || last === undefined) return;
  if (!Object.hasOwn(node, last)) return;
  const parent = node as Record<string, unknown>;
  if (typeof parent[last] !== "string") return;
  return { parent, key: last };
}

function applyEdits(data: Record<string, unknown>, edits: unknown) {
  if (typeof edits !== "object" || edits === null || Array.isArray(edits)) {
    return "Expected an object of path and value pairs.";
  }
  const writes: (() => void)[] = [];
  for (const [path, value] of Object.entries(edits)) {
    if (path === "intro") {
      const lines = Array.isArray(value) ? value : undefined;
      if (!lines?.every((line) => typeof line === "string")) {
        return "intro must be an array of strings.";
      }
      writes.push(() => (data.intro = lines));
      continue;
    }
    if (typeof value !== "string") return `${path} must be a string.`;
    const target =
      path.split(".")[0] === "intro" ? undefined : findString(data, path);
    if (!target) return `${path} is not a text field in ${contentFile}.`;
    writes.push(() => (target.parent[target.key] = value));
  }
  writes.forEach((write) => write());
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

async function format(json: string, file: string) {
  const prettier = await import("prettier");
  const options = await prettier.resolveConfig(file);
  return prettier.format(json, { ...options, filepath: file });
}

function reply(response: ServerResponse, status: number, body: unknown) {
  response.statusCode = status;
  response.setHeader("content-type", "application/json");
  response.setHeader("cache-control", "no-store");
  response.end(JSON.stringify(body));
}

export function contentEditor(): AstroIntegration {
  let file = contentFile;
  return {
    name: "content-editor",
    hooks: {
      "astro:config:done": ({ config }) => {
        file = fileURLToPath(new URL(contentFile, config.root));
      },
      "astro:server:setup": ({ server }) => {
        server.middlewares.use(endpoint, async (request, response) => {
          try {
            const data = JSON.parse(await readFile(file, "utf8")) as Record<
              string,
              unknown
            >;
            if (request.method === "GET") return reply(response, 200, data);
            if (request.method !== "POST") {
              return reply(response, 405, { error: "Use GET or POST." });
            }
            const type = request.headers["content-type"] ?? "";
            if (!type.startsWith("application/json")) {
              return reply(response, 415, { error: "Send JSON." });
            }
            const edits: unknown = JSON.parse(await readBody(request));
            const error = applyEdits(data, edits);
            if (error) return reply(response, 400, { error });
            const json = `${JSON.stringify(data, null, 2)}\n`;
            await writeFile(file, await format(json, file));
            reply(response, 200, { ok: true });
          } catch (error) {
            reply(response, 500, { error: String(error) });
          }
        });
      },
    },
  };
}
