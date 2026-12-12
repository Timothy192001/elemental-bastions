// Combat depth Step 30 (D10): attack tells. Every enemy attack shows a readable glint before it lands: an element
// glint on the fist 0.2 s before a light, a white glint 0.4 s before a heavy, gold for an unblockable (charged
// stage 2, perils), and a feint's glint flickers and dies. Pure: which glint, when, how bright, who shows one.

export type TellKind = 'light' | 'heavy' | 'unblockable' | 'feint'

// ---- tuning ---------------------------------------------------------------
export const TELL = {
  /** seconds before contact the glint appears */
  lead: { light: 0.2, heavy: 0.4, unblockable: 0.4, feint: 0.4 } as Record<TellKind, number>,
  /** how long it stays after the (planned) contact */
  after: 0.06,
  /** a feint's glint dies this long after it shows, flickering */
  feintLife: 0.25,
  feintFlicker: 28, // rad/s
  /** a swing this far ahead (s) or more counts as a heavy */
  heavyFrom: 0.35,
  range: 25, // metres; the lock-on target always shows
  pool: 16,
  size: { light: 0.42, heavy: 0.62, unblockable: 0.75, feint: 0.62 } as Record<TellKind, number>,
  white: 0xffffff,
  gold: 0xffc23a,
}

/** element glint colours (match the aura rims' family) */
export const TELL_COLOR: Record<'fire' | 'water' | 'earth' | 'air', number> = {
  fire: 0xff7a2a,
  water: 0x56b4e9,
  earth: 0xc9a14a,
  air: 0xd8f4ff,
}

export function tellKind(hitIn: number, unblockable = false): TellKind {
  if (unblockable) return 'unblockable'
  return hitIn >= TELL.heavyFrom ? 'heavy' : 'light'
}

export function tellColor(kind: TellKind, element: keyof typeof TELL_COLOR): number {
  if (kind === 'light') return TELL_COLOR[element]
  if (kind === 'unblockable') return TELL.gold
  return TELL.white
}

/** Seconds from now until the glint shows (0 = now), given the time until contact. */
export function tellDelay(kind: TellKind, hitIn: number): number {
  return Math.max(0, hitIn - TELL.lead[kind])
}

/** Brightness 0..1 at `t` seconds after the glint showed (`life` = seconds it lasts). */
export function tellAlpha(kind: TellKind, t: number, life: number): number {
  if (t < 0) return 0
  if (kind === 'feint') {
    if (t >= TELL.feintLife) return 0
    const fade = 1 - t / TELL.feintLife
    return fade * (0.5 + 0.5 * Math.abs(Math.sin(t * TELL.feintFlicker)))
  }
  if (t >= life) return 0
  const u = t / life
  return u < 0.25 ? u / 0.25 : 1 - (u - 0.25) * 0.5 // pops in, eases a little at the hit
}

export function tellLife(kind: TellKind, hitIn: number): number {
  return kind === 'feint' ? TELL.feintLife : Math.min(hitIn, TELL.lead[kind]) + TELL.after
}

/** Show a tell on this fighter? Within 25 m, or the lock-on / combat target at any range. */
export function tellSeen(dist: number, isTarget: boolean): boolean {
  return isTarget || dist <= TELL.range
}
