// A saved city design as plain data, and what can be done with one. Pure: no DOM, no Three, no storage.
//
// `BlueprintLayout` has the same fields as the base designer's `BaseLayoutState` (OV-6), so its layouts go in and
// come out as they are. Cells are whole numbers round the base's middle; a turn is a quarter turn.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'

/** Every piece a code can hold. A piece's place here is its number in every code ever shared: only ever add at the end. */
export const BLUEPRINT_KINDS = [
  'keep', 'house', 'hall', 'workshop', 'storehouse',
  'wall', 'gatehouse', 'watchtower',
  'stall', 'training-yard',
  'fountain', 'monument', 'garden', 'lantern',
] as const

export type BlueprintKind = (typeof BLUEPRINT_KINDS)[number]

export interface BlueprintPiece {
  readonly id: number
  readonly kind: BlueprintKind
  /** The lowest cell of its footprint, as turned. */
  readonly x: number
  readonly z: number
  readonly turn: 0 | 1 | 2 | 3
  readonly level: number
  /** The base came with it. Belongs to a base, never to a design: codes leave it out. */
  readonly gift?: true
}

export interface BlueprintLayout {
  readonly faction: FactionId
  readonly seed: number
  readonly plotLevel: number
  readonly pieces: readonly BlueprintPiece[]
  readonly nextId: number
}

export interface Blueprint {
  readonly name: string
  readonly layout: BlueprintLayout
}

export const BLUEPRINT = {
  maxPieces: 240,
  maxLevel: 5,
  /** Half the plot's side in cells, per plot level. */
  plotHalf: [12, 15, 18, 22],
  maxId: 0x7fffffff,
  nameLength: 28,
  defaultName: 'City Layout',
} as const

/** A name fit to store and show: one line, no control or direction marks, not too long. Still text from a stranger
 *  when it came in a code, so put it on a page with `textContent`. */
export function tidyBlueprintName(name: string): string {
  const line = name.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()
  return [...line].slice(0, BLUEPRINT.nameLength).join('').trim() || BLUEPRINT.defaultName
}

const whole = (v: number, lo: number, hi: number): boolean => Number.isInteger(v) && v >= lo && v <= hi

/** Why a layout cannot be a blueprint, in plain words, or null. Whether pieces overlap is the designer's rule. */
export function layoutFault(l: BlueprintLayout): string | null {
  if (!FACTION_IDS.includes(l.faction)) return `unknown faction ${l.faction}`
  if (!whole(l.seed, 0, 0xffffffff)) return `seed ${l.seed}`
  if (!whole(l.plotLevel, 0, BLUEPRINT.plotHalf.length - 1)) return `plot level ${l.plotLevel}`
  if (l.pieces.length > BLUEPRINT.maxPieces) return `${l.pieces.length} pieces`
  const half = BLUEPRINT.plotHalf[l.plotLevel]
  const ids = new Set<number>()
  for (const p of l.pieces) {
    if (!BLUEPRINT_KINDS.includes(p.kind)) return `unknown piece ${p.kind}`
    if (!whole(p.id, 1, BLUEPRINT.maxId) || ids.has(p.id)) return `piece number ${p.id}`
    if (!whole(p.x, -half, half - 1) || !whole(p.z, -half, half - 1)) return `${p.kind} off the plot`
    if (!whole(p.turn, 0, 3) || !whole(p.level, 1, BLUEPRINT.maxLevel)) return `${p.kind} turn or level`
    ids.add(p.id)
  }
  return null
}

/** One number per faction, mixed into the seed. */
const FACTION_SALT: Readonly<Record<FactionId, number>> = {
  stone: 0x3c6ef372, flame: 0x9e3779b1, gale: 0x85ebca6b, tide: 0x27d4eb2f,
}

/**
 * The same plan for another faction. No piece moves, turns or changes level: a layout holds no looks of its own, so the
 * faction alone swaps every wall, roof, tree and lamp for that faction's. The seed changes with it, so the copy also
 * picks its own shapes and shades; the way there and back gives the first city again, exactly. Pass `seed` to choose it,
 * also for a varied copy in the same faction.
 */
export function cloneLayoutToFaction<T extends BlueprintLayout>(layout: T, faction: FactionId, seed?: number): T {
  const own = layout.seed ^ FACTION_SALT[layout.faction] ^ FACTION_SALT[faction]
  return { ...layout, faction, seed: (seed ?? own) >>> 0, pieces: layout.pieces.map((p) => ({ ...p })) }
}

export interface BlueprintFit {
  /** What the base becomes. */
  layout: BlueprintLayout
  /** To pay for: new pieces, built up to `level`. */
  added: { kind: BlueprintKind; level: number }[]
  /** To pay for: pieces the base has, raised. */
  upgraded: { kind: BlueprintKind; from: number; to: number }[]
  /** To pay back: pieces the design has no place for. */
  removed: BlueprintPiece[]
  plot: { from: number; to: number }
}

/**
 * Rebuilds a base after a design, using what already stands there: a design is a plan, not free buildings. The base keeps
 * its faction, its larger plot, and any level above the design's. Pieces that are only moved cost nothing.
 */
export function fitBlueprint(base: BlueprintLayout, design: BlueprintLayout): BlueprintFit {
  const plan = cloneLayoutToFaction(design, base.faction)
  const spare = new Set(base.pieces)
  const source = new Map<number, BlueprintPiece>()
  const take = (p: BlueprintPiece, from: BlueprintPiece | undefined): void => {
    if (!from) return
    spare.delete(from)
    source.set(p.id, from)
  }
  // Best with best, so nothing high is taken down while something low is raised; at equal levels what already stands
  // on the spot comes first.
  const ranked = [...plan.pieces].sort((a, b) => b.level - a.level || a.id - b.id)
  for (const p of ranked) {
    take(p, [...spare].find((q) => q.kind === p.kind && q.level === p.level && q.x === p.x && q.z === p.z && q.turn === p.turn))
  }
  for (const p of ranked) {
    if (source.has(p.id)) continue
    const same = [...spare].filter((q) => q.kind === p.kind).sort((a, b) => b.level - a.level || a.id - b.id)
    take(p, same[0])
  }
  const fit: BlueprintFit = {
    layout: plan, added: [], upgraded: [], removed: [...spare],
    plot: { from: base.plotLevel, to: Math.max(base.plotLevel, plan.plotLevel) },
  }
  const pieces = plan.pieces.map(({ id, kind, x, z, turn, level }): BlueprintPiece => {
    const from = source.get(id)
    if (!from) fit.added.push({ kind, level })
    else if (from.level < level) fit.upgraded.push({ kind, from: from.level, to: level })
    return { id, kind, x, z, turn, level: Math.max(level, from?.level ?? 1), ...(from?.gift ? { gift: true as const } : {}) }
  })
  fit.layout = { ...plan, plotLevel: fit.plot.to, pieces }
  return fit
}
