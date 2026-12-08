import { describe, expect, test } from "bun:test";

import {
  parseActivityDays,
  recentWeekCells,
  remainingCount,
  remainingStreak,
  type ActivityDay,
} from "./activity";

function rect(date: string, count: number, level: number) {
  return `<rect class="day level-${level}" x="0" y="0" width="10" height="10" rx="2" data-date="${date}" data-count="${count}"><title>${count} contributions</title></rect>`;
}

function daysEnding(end: string, length: number): ActivityDay[] {
  const endTime = Date.parse(`${end}T00:00:00Z`);
  return Array.from({ length }, (_, index) => ({
    date: new Date(endTime - (length - 1 - index) * 86_400_000)
      .toISOString()
      .slice(0, 10),
    count: 1,
    level: 1,
  }));
}

describe("parseActivityDays", () => {
  test("reads day rects sorted by date and ignores other rects", () => {
    const svg = `<svg><style>.level-4 { fill: #196127; }</style>
      <rect class="legend level-3" data-count="9" />
      ${rect("2026-12-07", 0, 0)}
      ${rect("2026-12-06", 6, 2)}
    </svg>`;

    expect(parseActivityDays(svg)).toEqual([
      { date: "2026-12-06", count: 6, level: 2 },
      { date: "2026-12-07", count: 0, level: 0 },
    ]);
  });
});

describe("recentWeekCells", () => {
  test("ends on the last day in its weekday row and leaves later days empty", () => {
    const cells = recentWeekCells(daysEnding("2026-12-07", 366), 27);

    expect(cells).toHaveLength(189);
    expect(cells[183]?.date).toBe("2026-12-07");
    expect(cells.slice(184)).toEqual([null, null, null, null, null]);
    expect(cells[182]?.date).toBe("2026-12-06");
    expect(cells[0]?.date).toBe("2026-06-07");
  });

  test("fills the whole grid when the last day is a Saturday", () => {
    const cells = recentWeekCells(daysEnding("2026-12-05", 366), 27);

    expect(cells.at(-1)?.date).toBe("2026-12-05");
    expect(cells[0]?.date).toBe("2026-05-31");
  });

  test("pads the start when there are too few days", () => {
    const cells = recentWeekCells(daysEnding("2026-12-07", 3), 2);

    expect(cells.map((day) => day?.date ?? null)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("popped days", () => {
  const days: ActivityDay[] = [
    { date: "2026-01-01", count: 0, level: 0 },
    { date: "2026-01-02", count: 3, level: 1 },
    { date: "2026-01-03", count: 5, level: 2 },
    { date: "2026-01-04", count: 2, level: 1 },
    { date: "2026-01-05", count: 0, level: 0 },
  ];

  test("keeps the reported streak until a day inside it is popped", () => {
    expect(remainingStreak(days, new Set(), 40)).toBe(40);
    expect(remainingStreak(days, new Set(["2026-01-01"]), 40)).toBe(40);
    expect(remainingStreak(days, new Set(["2026-01-03"]), 40)).toBe(1);
    expect(remainingStreak(days, new Set(["2026-01-04"]), 40)).toBe(0);
    expect(remainingStreak(days, new Set(["2026-01-05"]), 40)).toBe(0);
  });

  test("leaves popped days out of the total", () => {
    expect(remainingCount(days, new Set())).toBe(10);
    expect(remainingCount(days, new Set(["2026-01-03"]))).toBe(5);
  });
});
