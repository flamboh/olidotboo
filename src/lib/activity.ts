export interface ActivityDay {
  date: string;
  count: number;
  level: number;
}

export const ACTIVITY_WEEKS = 27;

const dayRect = /<rect\b[^>]*\bclass="[^"]*\bday\b[^"]*"[^>]*>/g;
const levelClass = /\blevel-(\d)\b/;
const dateAttribute = /\bdata-date="(\d{4}-\d{2}-\d{2})"/;
const countAttribute = /\bdata-count="(\d+)"/;

export function parseActivityDays(svg: string): ActivityDay[] {
  const days: ActivityDay[] = [];
  for (const [rect] of svg.matchAll(dayRect)) {
    const date = rect.match(dateAttribute)?.[1];
    const count = rect.match(countAttribute)?.[1];
    if (!date || count === undefined) continue;
    const level = Number(rect.match(levelClass)?.[1] ?? 0);
    days.push({
      date,
      count: Number(count),
      level: Math.min(Math.max(level, 0), 4),
    });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

function weekday(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function recentWeekCells(
  days: ActivityDay[],
  weeks = ACTIVITY_WEEKS,
): (ActivityDay | null)[] {
  const cells: (ActivityDay | null)[] = Array.from(
    { length: weeks * 7 },
    () => null,
  );
  const last = days.at(-1);
  if (!last) return cells;

  const lastIndex = (weeks - 1) * 7 + weekday(last.date);
  for (let offset = 0; offset <= lastIndex; offset += 1) {
    const day = days[days.length - 1 - offset];
    if (!day) break;
    cells[lastIndex - offset] = day;
  }
  return cells;
}

export function totalCount(cells: (ActivityDay | null)[]) {
  return cells.reduce((total, day) => total + (day?.count ?? 0), 0);
}

export function formatActivityDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function countLabel(count: number, singular: string, plural: string) {
  return `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;
}

function trailingRun(days: ActivityDay[], popped: ReadonlySet<string>) {
  let run = 0;
  for (let index = days.length - 1; index >= 0; index -= 1) {
    const day = days[index]!;
    if (popped.has(day.date)) break;
    if (day.count === 0) {
      if (index === days.length - 1) continue;
      break;
    }
    run += 1;
  }
  return run;
}

export function remainingStreak(
  cells: (ActivityDay | null)[],
  popped: ReadonlySet<string>,
  streak: number,
) {
  const days = cells.filter((day) => day !== null);
  const untouched = trailingRun(days, new Set());
  const remaining = trailingRun(days, popped);
  return remaining === untouched ? streak : Math.min(remaining, streak);
}

export function remainingCount(
  cells: (ActivityDay | null)[],
  popped: ReadonlySet<string>,
) {
  return cells.reduce(
    (total, day) => total + (day && !popped.has(day.date) ? day.count : 0),
    0,
  );
}
