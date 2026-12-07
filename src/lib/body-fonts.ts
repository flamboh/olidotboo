import type { CssVariable } from "astro:assets";

const arealCssVariable = "--font-areal";

type BodyFont = {
  id: string;
  label: string;
  cssVariable: CssVariable | typeof arealCssVariable;
  tracking?: string;
};

type AstroBodyFont = BodyFont & { cssVariable: CssVariable };

export const bodyFonts: BodyFont[] = [
  { id: "allo", label: "Allo", cssVariable: "--font-allo" },
  {
    id: "areal",
    label: "Areal",
    cssVariable: arealCssVariable,
  },
  {
    id: "hedvig",
    label: "Hedvig Letters Sans",
    cssVariable: "--font-hedvig-letters-sans",
  },
  {
    id: "instrument",
    label: "Instrument Sans",
    cssVariable: "--font-instrument-sans",
  },
  {
    id: "familjen",
    label: "Familjen Grotesk",
    cssVariable: "--font-familjen-grotesk",
  },
  {
    id: "uncut",
    label: "Uncut Sans",
    cssVariable: "--font-uncut-sans",
  },
  {
    id: "paysage",
    label: "Paysage",
    cssVariable: "--font-paysage",
    tracking: "-0.015em",
  },
  {
    id: "absans",
    label: "Absans",
    cssVariable: "--font-absans",
  },
  {
    id: "azeret",
    label: "Azeret Mono (old)",
    cssVariable: "--font-azeret-mono",
    tracking: "-0.04em",
  },
];

export const defaultBodyFont = "allo";

export const isAstroFont = (font: BodyFont): font is AstroBodyFont =>
  font.cssVariable !== arealCssVariable;

export const bodyFontVariables = Object.fromEntries(
  bodyFonts.map((font) => [font.id, font.cssVariable]),
);

export const arealFontUrl = "/fonts/areal/ABCArealSuperfamilyVariable.woff2";

export const bodyFontCss = [
  `@font-face { font-family: "Areal"; src: url("${arealFontUrl}") format("woff2"); font-weight: 400 700; font-style: normal; font-display: swap; }`,
  `:root { ${arealCssVariable}: "Areal", sans-serif; }`,
  ...bodyFonts.map(
    (font) =>
      `html[data-body-font="${font.id}"] { --body-font-family: var(${font.cssVariable}); --body-tracking: ${font.tracking ?? "0em"}; }`,
  ),
  `html[data-theme="dark"][data-body-font="areal"] body { font-variation-settings: "DRKM" 1; }`,
].join("\n");
