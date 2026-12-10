// @ts-check
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { defineConfig, envField, fontProviders } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import { redact } from "@tanstack/redact/vite";
import { contentEditor } from "./src/editor/integration.ts";

// https://astro.build/config
export default defineConfig({
  adapter: cloudflare({ imageService: "compile" }),
  integrations: [react(), contentEditor()],
  fonts: [
    {
      provider: fontProviders.fontshare(),
      name: "Chillax",
      cssVariable: "--font-chillax",
      weights: [400, 500, 600, 700],
      styles: ["normal"],
      fallbacks: ["sans-serif"],
    },
    {
      provider: fontProviders.local(),
      name: "Allo",
      cssVariable: "--font-allo",
      fallbacks: ["sans-serif"],
      options: {
        variants: [
          {
            src: ["./src/assets/fonts/AlloVariable.woff2"],
            weight: "100 900",
            style: "normal",
          },
        ],
      },
    },
  ],
  env: {
    schema: {
      LASTFM_API_KEY: envField.string({ context: "server", access: "secret" }),
      ACCESS_TEAM_DOMAIN: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      ACCESS_AUD: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
    },
  },
  vite: {
    plugins: [tailwindcss(), redact({ environments: ["client"] })],
  },
});
