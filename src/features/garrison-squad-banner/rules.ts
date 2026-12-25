// What a squad can wear, what opens it, and what a save may say (pure). The dyes, emblems, patterns and shield shapes are
// the heraldry editor's own; here is only who may have them when.
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import {
  CLEAR, DIVISIONS, DIVISION_IDS, DYES, FACTION_HERALDRY, MOTIFS, MOTIF_IDS, colorGap, dyeName, type DivisionId, type MotifId,
} from '../../bases/city-expansion/heraldry-editor/index.ts'

export type SquadId = 'gate' | 'wall' | 'yard'

export interface Squad {
  id: SquadId
  name: string
  /** who they are, for the panel */
  who: string
}

/** The order is that of the picture's columns: `SQUADS[i]` wears column i. */
export const SQUADS: readonly Squad[] = [
  { id: 'gate', name: 'Gate Shields', who: 'Shield guards at the gate and in the streets' },
  { id: 'wall', name: 'Wall Bows', who: 'Archers and the watch on the walls' },
  { id: 'yard', name: 'Yard Adepts', who: 'Casters and recruits of the training yard' },
]

export type DyeId = string
export type ShapeId = FactionId
export const SHAPES: Readonly<Record<ShapeId, string>> = { stone: 'Clipped Wall', flame: 'Heater', gale: 'Long Oval', tide: 'Shell' }

/** What one squad wears. */
export interface Livery {
  motif: MotifId
  field: DyeId
  second: DyeId
  division: DivisionId
  shape: ShapeId
  face: DyeId
  trim: DyeId
  cape: DyeId
}
export type Part = keyof Livery

/** The four sorts of thing victories open; a dye is opened for every part at once. */
export type Sort = 'dye' | 'motif' | 'division' | 'shape'
export const SORT: Readonly<Record<Part, Sort>> = {
  motif: 'motif', field: 'dye', second: 'dye', division: 'division', shape: 'shape', face: 'dye', trim: 'dye', cape: 'dye',
}

const slug = (name: string): DyeId => name.toLowerCase().replaceAll(' ', '-')
const COLOR: ReadonlyMap<DyeId, number> = new Map(DYES.map((d) => [slug(d.name), d.color]))
const dyeOf = (color: number): DyeId => slug(dyeName(color))
export const colorOf = (dye: DyeId): number => COLOR.get(dye) ?? 0x808080

export const CHOICES: Readonly<Record<Sort, readonly string[]>> = {
  dye: [...COLOR.keys()], motif: MOTIF_IDS, division: DIVISION_IDS, shape: FACTION_IDS,
}

export function choiceName(sort: Sort, id: string): string {
  switch (sort) {
    case 'dye': return DYES.find((d) => slug(d.name) === id)?.name ?? id
    case 'motif': return MOTIFS[id as MotifId]?.name ?? id
    case 'division': return DIVISIONS[id as DivisionId] ?? id
    case 'shape': return SHAPES[id as ShapeId] ?? id
  }
}

// ---------- what victories open ----------

/** The n-th thing of a sort that is not a faction's own opens at this many victories. */
export const LADDER: Readonly<Record<Sort, readonly number[]>> = {
  dye: [1, 1, 2, 3, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20],
  motif: [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 17, 20],
  division: [1, 2, 4, 6, 8, 10, 13, 16],
  shape: [2, 6, 12],
}

/** What a faction's own weavers and smiths make from the first day. */
function own(faction: FactionId, sort: Sort): ReadonlySet<string> {
  const f = FACTION_HERALDRY[faction]
  switch (sort) {
    case 'dye': return new Set(f.schemes.flat().map(dyeOf))
    case 'motif': return new Set(MOTIF_IDS.filter((m) => MOTIFS[m].faction === faction))
    case 'division': return new Set(f.divisions)
    case 'shape': return new Set([faction])
  }
}

type Needs = Readonly<Record<Sort, ReadonlyMap<string, number>>>
const NEEDS = Object.fromEntries(FACTION_IDS.map((faction) => [faction, Object.fromEntries((Object.keys(CHOICES) as Sort[]).map((sort) => {
  const free = own(faction, sort)
  let n = 0
  return [sort, new Map(CHOICES[sort].map((id) => [id, free.has(id) ? 0 : LADDER[sort][Math.min(n++, LADDER[sort].length - 1)]]))]
}))])) as unknown as Readonly<Record<FactionId, Needs>>

/** Victories needed for something in a city of this faction; Infinity for what there is not. */
export const needs = (faction: FactionId, sort: Sort, id: string): number => NEEDS[faction][sort].get(id) ?? Infinity
export const isOpen = (faction: FactionId, sort: Sort, id: string, wins: number): boolean => needs(faction, sort, id) <= wins

/** How many things came open with the victories after `from`, up to `to`. */
export function openedBetween(faction: FactionId, from: number, to: number): number {
  let n = 0
  for (const sort of Object.keys(CHOICES) as Sort[]) for (const at of NEEDS[faction][sort].values()) if (at > from && at <= to) n++
  return n
}

/** The number of victories that opens something next, or null when all is open. */
export function nextAt(faction: FactionId, wins: number): number | null {
  let next = Infinity
  for (const sort of Object.keys(CHOICES) as Sort[]) for (const at of NEEDS[faction][sort].values()) if (at > wins && at < next) next = at
  return Number.isFinite(next) ? next : null
}

// ---------- what they wear ----------

/** How a faction's squads are dressed before anybody chooses: its own schemes, one emblem each, always the same. */
export function firstLivery(faction: FactionId, squad: SquadId): Livery {
  const i = SQUADS.findIndex((s) => s.id === squad)
  const f = FACTION_HERALDRY[faction]
  const [field, second, , trim] = f.schemes[i].map(dyeOf)
  return {
    motif: MOTIF_IDS.filter((m) => MOTIFS[m].faction === faction)[i],
    field, second, division: f.divisions[i], shape: faction, face: field, trim, cape: second,
  }
}

/** The colour an emblem is sewn in: the trim's, unless that cannot be seen on its ground; then the clearest thread. */
export function emblemColor(trim: DyeId, ground: DyeId): number {
  const on = colorOf(ground)
  const wish = colorOf(trim)
  if (colorGap(wish, on) >= CLEAR) return wish
  const [light, dark] = [colorOf('linen'), colorOf('charcoal')]
  return colorGap(light, on) >= colorGap(dark, on) ? light : dark
}

// ---------- the save ----------

export interface SquadSave {
  /** victories of this base */
  wins: number
  /** victories the player has seen the panel with */
  seen: number
  /** only what the player chose; the rest is the faction's own */
  picks: Readonly<Partial<Record<SquadId, Readonly<Partial<Livery>>>>>
}
export const NO_SAVE: SquadSave = Object.freeze({ wins: 0, seen: 0, picks: Object.freeze({}) })
const MOST = 9999
const PARTS = Object.keys(SORT) as Part[]

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MOST, Math.max(0, Math.floor(v))) : 0)

/** Reads what lies in a save slot, which may come from a stranger's city: whatever is not known is left out. */
export function readSquads(v: unknown): SquadSave {
  if (!isRecord(v) || v.version !== 1) return NO_SAVE
  const wins = count(v.wins)
  const picks: Partial<Record<SquadId, Partial<Livery>>> = {}
  if (isRecord(v.squads)) for (const { id } of SQUADS) {
    const from = Object.hasOwn(v.squads, id) ? v.squads[id] : null
    if (!isRecord(from)) continue
    const picked: Partial<Record<Part, string>> = {}
    for (const part of PARTS) {
      const pick = Object.hasOwn(from, part) ? from[part] : null
      if (typeof pick === 'string' && CHOICES[SORT[part]].includes(pick)) picked[part] = pick
    }
    if (Object.keys(picked).length) picks[id] = picked as Partial<Livery>
  }
  return { wins, seen: Math.min(wins, count(v.seen)), picks }
}

export const writeSquads = (s: SquadSave): Record<string, unknown> => ({ version: 1, wins: s.wins, seen: s.seen, squads: s.picks })

/** What a squad wears in a city of this faction. A choice that is not open there is not lost, only not worn. */
export function liveryOf(s: SquadSave, faction: FactionId, squad: SquadId): Livery {
  const worn: Record<Part, string> = { ...firstLivery(faction, squad) }
  const picks = s.picks[squad]
  if (picks) for (const part of PARTS) {
    const pick = picks[part]
    if (pick && isOpen(faction, SORT[part], pick, s.wins)) worn[part] = pick
  }
  return worn as unknown as Livery
}

/** Gives a squad something. The same save comes back when it is locked, unknown or worn already. */
export function pick(s: SquadSave, faction: FactionId, squad: SquadId, part: Part, id: string): SquadSave {
  if (!isOpen(faction, SORT[part], id, s.wins) || s.picks[squad]?.[part] === id) return s
  return { ...s, picks: { ...s.picks, [squad]: { ...s.picks[squad], [part]: id } } }
}

/** A squad back in its faction's own colours. */
export function unpick(s: SquadSave, squad: SquadId): SquadSave {
  if (!s.picks[squad]) return s
  const picks = { ...s.picks }
  delete picks[squad]
  return { ...s, picks }
}

export const addWin = (s: SquadSave): SquadSave => ({ ...s, wins: Math.min(MOST, s.wins + 1) })
export const markSeen = (s: SquadSave): SquadSave => (s.seen === s.wins ? s : { ...s, seen: s.wins })
