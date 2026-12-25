// Where the Photo button goes (pure). The city's page is shared by many features, and which of them are there and how high
// their rows are changes with the screen: so it is laid out from its neighbours, at the first place that is free.
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Pixels between it and the one it stands by, and the least to all others. */
export const GAP = 8
const LEAST = 4

export const meets = (a: Box, b: Box, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap

/** `size`: the button. `beside`: what it would like to stand by, the best first (right of it, else under it). `now`: where it
 *  is; it stays while that is free. Null when there is no room: then it is not shown. */
export function freeSpot(size: { w: number; h: number }, beside: readonly Box[], taken: readonly Box[], page: Box, now: Box | null): Box | null {
  const free = (b: Box): boolean =>
    b.x >= page.x && b.y >= page.y && b.x + b.w <= page.x + page.w && b.y + b.h <= page.y + page.h && !taken.some((t) => meets(b, t, LEAST))
  const by = beside.flatMap((b): Box[] => [{ x: b.x + b.w + GAP, y: b.y, ...size }, { x: b.x, y: b.y + b.h + GAP, ...size }])
  if (now && now.w === size.w && now.h === size.h && by.some((b) => Math.abs(b.x - now.x) < 1 && Math.abs(b.y - now.y) < 1) && free(now)) return now
  return by.find(free) ?? null
}
