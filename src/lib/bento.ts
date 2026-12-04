export interface Span {
  columns: number;
  rows: number;
}

export interface BentoTile {
  desktop: Span;
  mobile: Span;
}

export interface BentoLayout {
  columns: number;
  mobileColumns: number;
  tiles: BentoTile[];
  hidden: number;
}

export const maxVisibleTiles = 6;

const small: Span = { columns: 1, rows: 1 };
const hero: Span = { columns: 2, rows: 2 };

const desktopTemplates: Record<number, { columns: number; hero: boolean }> = {
  1: { columns: 1, hero: false },
  2: { columns: 2, hero: false },
  3: { columns: 3, hero: true },
  4: { columns: 2, hero: false },
  5: { columns: 4, hero: true },
  6: { columns: 3, hero: true },
};

function mobileSpan(index: number, visible: number): Span {
  if (visible === 1) return small;
  if (index === 0) return hero;
  const rest = visible - 1;
  const isLast = index === visible - 1;
  if (isLast && rest % 2 === 1) return hero;
  return small;
}

export function bentoLayout(count: number): BentoLayout {
  const visible = Math.min(count, maxVisibleTiles);
  const template = desktopTemplates[visible] ?? { columns: 1, hero: false };
  const tiles = Array.from({ length: visible }, (_, index) => ({
    desktop: index === 0 && template.hero ? hero : small,
    mobile: mobileSpan(index, visible),
  }));
  return {
    columns: template.columns,
    mobileColumns: visible > 1 ? 2 : 1,
    tiles,
    hidden: count - visible,
  };
}
