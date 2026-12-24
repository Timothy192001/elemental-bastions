// Blueprint codes: a whole city in one short line of letters, `EBB1-...`. Pure.
//
// The line is base64url: 3 check bytes, then a stream of bits (see `encodeBlueprint`, which writes them in order).
// Pieces go in the order they were built. Rows cost 3 bits a piece: "as the piece 1-4 back, one step further on".
import { FACTION_IDS } from '../../core/index.ts'
import {
  BLUEPRINT_KINDS, layoutFault, tidyBlueprintName,
  type Blueprint, type BlueprintLayout, type BlueprintPiece,
} from './blueprint.ts'

export const CODE_VERSION = 1
/** Which number stands for which faction in a code. Never reorder. */
const WIRE_FACTIONS = ['stone', 'flame', 'gale', 'tide'] as const satisfies typeof FACTION_IDS
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const CHECK_BYTES = 3
/** Longer than any real code: a paste beyond this is not looked at. */
const MAX_LETTERS = 4096

const KIND_BITS = 5
const COORD_BITS = 6
const COORD_ZERO = 32

class BitWriter {
  private readonly bits: number[] = []
  put(value: number, width: number): void {
    for (let i = width - 1; i >= 0; i--) this.bits.push((value >>> i) & 1)
  }
  /** A whole number of any size: four bits at a time, each with a bit for "more to come". */
  putLong(value: number): void {
    let v = value >>> 0
    do {
      const low = v & 15
      v >>>= 4
      this.put(((v ? 1 : 0) << 4) | low, 5)
    } while (v)
  }
  bytes(): Uint8Array {
    const out = new Uint8Array(Math.ceil(this.bits.length / 8))
    this.bits.forEach((b, i) => { out[i >> 3] |= b << (7 - (i & 7)) })
    return out
  }
}

class Damaged extends Error {}

class BitReader {
  private at = 0
  private readonly data: Uint8Array
  constructor(data: Uint8Array) {
    this.data = data
  }
  take(width: number): number {
    if (this.at + width > this.data.length * 8) throw new Damaged()
    let v = 0
    for (let i = 0; i < width; i++, this.at++) v = (v << 1) | ((this.data[this.at >> 3] >> (7 - (this.at & 7))) & 1)
    return v >>> 0
  }
  takeLong(): number {
    let v = 0
    for (let k = 0; k < 8; k++) {
      const part = this.take(5)
      v += (part & 15) * 16 ** k
      if (part < 16) return v
    }
    throw new Damaged()
  }
  /** Nothing may follow but the zeros that fill the last byte. */
  end(): void {
    const left = this.data.length * 8 - this.at
    if (left > 7 || this.take(left) !== 0) throw new Damaged()
  }
}

/** 24 bits over the data (FNV-1a, folded): catches typing slips and cut-off pastes, not somebody making a code by hand. */
function check(data: Uint8Array): number {
  let h = 0x811c9dc5
  for (const b of data) h = Math.imul(h ^ b, 0x01000193)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  return (h ^ (h >>> 13)) & 0xffffff
}

function toLetters(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    const letters = Math.min(3, bytes.length - i) + 1
    for (let k = 0; k < letters; k++) out += LETTERS[(n >> (18 - 6 * k)) & 63]
  }
  return out
}

function fromLetters(text: string): Uint8Array {
  const out = new Uint8Array(Math.floor((text.length * 3) / 4))
  let held = 0
  let bits = 0
  let n = 0
  for (const c of text) {
    held = ((held << 6) | LETTERS.indexOf(c)) & 0xffff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[n++] = (held >> bits) & 255
    }
  }
  return out
}

/** Whether `p` is the piece `lag` back moved on by one step, a step being what lay between that one and the one before. */
function follows(before: readonly BlueprintPiece[], lag: number): Omit<BlueprintPiece, 'id' | 'gift'> | null {
  const a = before[before.length - lag]
  const b = before[before.length - 2 * lag]
  if (!a || !b) return null
  return { kind: a.kind, x: 2 * a.x - b.x, z: 2 * a.z - b.z, turn: a.turn, level: a.level }
}

const LAGS = [1, 2, 3, 4] as const

/** A design as a code. Throws a RangeError for a layout that breaks the plan's own limits. */
export function encodeBlueprint(blueprint: Blueprint): string {
  const { layout } = blueprint
  const fault = layoutFault(layout)
  if (fault) throw new RangeError(`Not a blueprint: ${fault}`)
  const w = new BitWriter()
  w.put(WIRE_FACTIONS.indexOf(layout.faction), 2)
  w.put(layout.plotLevel, 3)
  w.putLong(layout.seed)
  const name = new TextEncoder().encode(tidyBlueprintName(blueprint.name))
  w.put(name.length, 7)
  for (const b of name) w.put(b, 8)

  // The numbers go along because the designer picks a house's shape by them.
  const pieces = [...layout.pieces].sort((a, b) => a.id - b.id)
  w.put(pieces.length, 8)
  pieces.forEach((p, i) => {
    const before = pieces.slice(Math.max(0, i - 8), i)
    const last = pieces[i - 1]
    const next = p.id === (last?.id ?? 0) + 1
    const lag = next
      ? LAGS.find((k) => {
          const f = follows(before, k)
          return f && f.kind === p.kind && f.x === p.x && f.z === p.z && f.turn === p.turn && f.level === p.level
        })
      : undefined
    if (lag) {
      w.put(0b100 | (lag - 1), 3)
      return
    }
    w.put(0, 1)
    w.put(next ? 1 : 0, 1)
    if (!next) w.putLong(p.id - (last?.id ?? 0))
    const same = <K extends 'kind' | 'turn' | 'level'>(k: K, value: number, width: number): void => {
      const as = last !== undefined && last[k] === p[k]
      w.put(as ? 1 : 0, 1)
      if (!as) w.put(value, width)
    }
    same('kind', BLUEPRINT_KINDS.indexOf(p.kind), KIND_BITS)
    same('turn', p.turn, 2)
    same('level', p.level, 3)
    w.put(p.x + COORD_ZERO, COORD_BITS)
    w.put(p.z + COORD_ZERO, COORD_BITS)
  })

  const data = w.bytes()
  const sum = check(data)
  const all = new Uint8Array(CHECK_BYTES + data.length)
  all.set([sum >> 16, (sum >> 8) & 255, sum & 255])
  all.set(data, CHECK_BYTES)
  return `EBB${CODE_VERSION}-${toLetters(all)}`
}

function readData(data: Uint8Array): Blueprint {
  const r = new BitReader(data)
  const faction = WIRE_FACTIONS[r.take(2)]
  const plotLevel = r.take(3)
  const seed = r.takeLong()
  const bytes = Uint8Array.from({ length: r.take(7) }, () => r.take(8))
  const name = tidyBlueprintName(new TextDecoder().decode(bytes))
  const count = r.take(8)
  const pieces: BlueprintPiece[] = []
  for (let i = 0; i < count; i++) {
    const last = pieces[i - 1]
    if (r.take(1)) {
      const f = follows(pieces, r.take(2) + 1)
      if (!f) throw new Damaged()
      pieces.push({ id: last.id + 1, ...f })
      continue
    }
    const id = (last?.id ?? 0) + (r.take(1) ? 1 : r.takeLong())
    const pick = <T>(as: T | undefined, read: () => T | undefined): T => {
      const v = r.take(1) ? as : read()
      if (v === undefined) throw new Damaged()
      return v
    }
    const kind = pick(last?.kind, () => BLUEPRINT_KINDS[r.take(KIND_BITS)])
    const turn = pick(last?.turn, () => r.take(2) as BlueprintPiece['turn'])
    const level = pick(last?.level, () => r.take(3))
    pieces.push({ id, kind, x: r.take(COORD_BITS) - COORD_ZERO, z: r.take(COORD_BITS) - COORD_ZERO, turn, level })
  }
  r.end()
  const layout: BlueprintLayout = { faction, seed, plotLevel, pieces, nextId: (pieces.at(-1)?.id ?? 0) + 1 }
  if (layoutFault(layout)) throw new Damaged()
  return { name, layout }
}

/** `not-a-code`: no code in the text. `damaged`: a letter is wrong or missing. `newer`: made by a later version of the game. */
export type CodeFault = 'not-a-code' | 'damaged' | 'newer'

export type DecodeResult = { readonly ok: true; readonly blueprint: Blueprint } | { readonly ok: false; readonly reason: CodeFault }

function decodeFirst(text: string): DecodeResult {
  const found = /EBB(\d{1,3})-([A-Za-z0-9_-]+)/.exec(text)
  if (!found) return { ok: false, reason: 'not-a-code' }
  const version = Number(found[1])
  if (version !== CODE_VERSION) return { ok: false, reason: version > CODE_VERSION ? 'newer' : 'not-a-code' }
  const all = fromLetters(found[2])
  const data = all.subarray(CHECK_BYTES)
  const sum = (all[0] << 16) | (all[1] << 8) | all[2]
  // The letters must be the ones these bytes are written with, so a design has one code only.
  if (data.length === 0 || sum !== check(data) || toLetters(all) !== found[2]) return { ok: false, reason: 'damaged' }
  try {
    return { ok: true, blueprint: readData(data) }
  } catch (e) {
    if (e instanceof Damaged) return { ok: false, reason: 'damaged' }
    throw e
  }
}

/** Reads a code out of whatever was pasted: words round it and line breaks inside it do not matter. Never throws. */
export function decodeBlueprint(text: string): DecodeResult {
  if (text.length > MAX_LETTERS) return { ok: false, reason: 'not-a-code' }
  const plain = decodeFirst(text)
  if (plain.ok || plain.reason === 'newer') return plain
  const joined = decodeFirst(text.replace(/\s+/g, ''))
  return joined.ok ? joined : plain
}
