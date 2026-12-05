import { describe, expect, test } from "bun:test";

import { bentoLayout, maxVisibleTiles, type Span } from "./bento";

function place(columns: number, spans: Span[]) {
  const filled: boolean[][] = [];
  const free = (row: number, column: number, span: Span) => {
    if (column + span.columns > columns) return false;
    for (let r = row; r < row + span.rows; r++) {
      for (let c = column; c < column + span.columns; c++) {
        if (filled[r]?.[c]) return false;
      }
    }
    return true;
  };
  for (const span of spans) {
    let placed = false;
    for (let row = 0; !placed; row++) {
      for (let column = 0; column < columns && !placed; column++) {
        if (!free(row, column, span)) continue;
        for (let r = row; r < row + span.rows; r++) {
          filled[r] ??= Array<boolean>(columns).fill(false);
          for (let c = column; c < column + span.columns; c++) {
            filled[r]![c] = true;
          }
        }
        placed = true;
      }
    }
  }
  return filled;
}

describe("bentoLayout", () => {
  test("every work count fills a rectangle with no holes", () => {
    for (let count = 1; count <= maxVisibleTiles + 1; count++) {
      const layout = bentoLayout(count);
      const desktop = place(
        layout.columns,
        layout.tiles.map((tile) => tile.desktop),
      );
      const mobile = place(
        layout.mobileColumns,
        layout.tiles.map((tile) => tile.mobile),
      );
      expect(desktop.flat().every(Boolean)).toBe(true);
      expect(mobile.flat().every(Boolean)).toBe(true);
    }
  });

  test("caps the visible tiles and counts the rest", () => {
    const layout = bentoLayout(9);
    expect(layout.tiles).toHaveLength(maxVisibleTiles);
    expect(layout.hidden).toBe(9 - maxVisibleTiles);
  });
});
