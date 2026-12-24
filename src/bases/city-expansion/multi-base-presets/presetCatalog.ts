// The eight ready-made bases: a compact starter city and a grand fortress for each faction. Pure data, written with a
// few helpers and checked against the building rules as it is made: a blueprint that breaks one throws.
import type { FactionId } from '../../core/index.ts'
import { addPiece, asTurn, emptyLayout, footprint, placeBlock, type BaseLayout, type Turn } from './baseLayout.ts'
import type { PieceKind } from './pieces.ts'

export interface BasePreset {
  id: string
  faction: FactionId
  size: 'compact' | 'grand'
  /** The level every piece stands at, and the city level it takes to build it. */
  level: 1 | 5
  name: string
  /** The plan in one sentence. */
  blurb: string
  layout: BaseLayout
}

type Cell = readonly [x: number, z: number]

/** Lays pieces down and refuses any that may not stand where they are put. */
class Plan {
  layout: BaseLayout
  private readonly level: number
  constructor(faction: FactionId, seed: number, plotLevel: number, level: number) {
    this.layout = emptyLayout(faction, seed, plotLevel)
    this.level = level
  }

  put(kind: PieceKind, x: number, z: number, turn: Turn = 0): this {
    const why = placeBlock(this.layout, kind, x, z, turn)
    if (why) throw new Error(`${this.layout.faction} plan: ${kind} at ${x},${z} turn ${turn} is ${why}`)
    this.layout = addPiece(this.layout, kind, x, z, turn, this.level, true)
    return this
  }

  /** One on the right and its mirror image across the avenue. */
  pair(kind: PieceKind, x: number, z: number, turn: Turn = 0): this {
    const { w } = footprint(kind, turn)
    return this.put(kind, x, z, turn).put(kind, -x - w, z, turn % 2 ? asTurn(turn + 2) : turn)
  }

  many(kind: PieceKind, turn: Turn, cells: readonly Cell[]): this {
    for (const [x, z] of cells) this.put(kind, x, z, turn)
    return this
  }

  pairs(kind: PieceKind, turn: Turn, cells: readonly Cell[]): this {
    for (const [x, z] of cells) this.pair(kind, x, z, turn)
    return this
  }

  /**
   * A closed ring: a watchtower at each corner (its lowest cell; corners in order, seen from above with +x right and +z
   * down), walls along the outer edge between them, and a gatehouse where `gates` says (its lowest cell).
   */
  ring(corners: readonly Cell[], gates: readonly Cell[]): this {
    for (const [x, z] of corners) this.put('watchtower', x, z)
    corners.forEach((a, i) => this.run(a, corners[(i + 1) % corners.length], gates))
    return this
  }

  /** The wall between two towers, looking out to the left of the way from `a` to `b`. */
  run(a: Cell, b: Cell, gates: readonly Cell[]): this {
    const alongX = a[1] === b[1]
    if (!alongX && a[0] !== b[0]) throw new Error(`towers ${a} and ${b} are not in line`)
    const s = alongX ? 0 : 1
    const ahead = b[s] > a[s]
    const turn: Turn = alongX ? (ahead ? 2 : 0) : ahead ? 1 : 3
    const line = alongX ? a[1] + (turn === 0 ? 1 : 0) : a[0] + (turn === 1 ? 1 : 0)
    const end = Math.max(a[s], b[s])
    for (let at = Math.min(a[s], b[s]) + 2; at < end; ) {
      const gate = gates.find((g) => g[s] === at && g[1 - s] === a[1 - s])
      if (gate) this.put('gatehouse', gate[0], gate[1], turn)
      else this.put('wall', alongX ? at : line, alongX ? line : at, turn)
      at += gate ? 8 : 2
    }
    return this
  }
}

/** The gatehouse over the road, its lowest cell at `z`. */
const front = (z: number): Cell => [-4, z]

// ---------- Tide: water and ice ----------

function tideCompact(): BaseLayout {
  // A wide harbour basin at the back, a narrow landing before the gate.
  return new Plan('tide', 11, 0, 1)
    .ring([[-12, -12], [10, -12], [10, 6], [6, 6], [6, 10], [-8, 10], [-8, 6], [-12, 6]], [front(10)])
    .put('keep', -3, -11)
    .put('monument', -1, -4)
    .pair('fountain', 3, -4)
    .put('workshop', 7, -4, 3)
    .put('training-yard', -11, -5, 1)
    .pairs('house', 3, [[8, -10], [4, -10], [8, 2]])
    .put('storehouse', 4, 1, 3)
    .put('house', -7, 1, 1)
    .pairs('stall', 3, [[2, 6], [4, 8]])
    .pair('garden', 4, -7)
    .pairs('lantern', 0, [[1, 3], [1, 9]])
    .layout
}

function tideGrand(): BaseLayout {
  // Eight-sided sea wall with a palace isle walled off at the back and two basins before it.
  return new Plan('tide', 47, 3, 5)
    .ring(
      [[-16, -22], [14, -22], [14, -16], [20, -16], [20, 14], [14, 14], [14, 20], [-16, 20], [-16, 14], [-22, 14], [-22, -16], [-16, -16]],
      [front(20)],
    )
    .ring([[-10, -20], [8, -20], [8, -4], [-10, -4]], [front(-4)])
    // The palace isle.
    .put('keep', -3, -17)
    .pairs('monument', 0, [[4, -8]])
    .pairs('storehouse', 0, [[5, -16]])
    .pair('garden', 6, -11)
    // The basins and the guild shore.
    .pairs('fountain', 0, [[4, 1], [4, 14]])
    .pair('hall', 9, -1, 3)
    .pair('workshop', 14, -1, 3)
    .put('training-yard', 15, -13, 3)
    .put('training-yard', -19, -13, 1)
    .put('training-yard', 14, 6, 3)
    // The canal houses.
    .pairs('house', 3, [[11, -9], [11, -13], [9, 6], [9, 10], [18, -8]])
    .many('house', 1, [[-17, 5], [-17, 9]])
    // The fish market along the avenue.
    .pairs('stall', 3, [[2, 6], [2, 9], [2, 12], [5, 6], [5, 9]])
    .pairs('garden', 0, [[9, 14], [18, 3], [12, -17]])
    .pairs('lantern', 0, [[1, 3], [1, 8], [1, 11], [1, 18], [8, 4], [13, 4]])
    .layout
}

// ---------- Stone: earth and slate ----------

function stoneCompact(): BaseLayout {
  // A plain square, everything against the wall round one broad yard.
  return new Plan('stone', 23, 0, 1)
    .ring([[-12, -12], [10, -12], [10, 10], [-12, 10]], [front(10)])
    .put('keep', -3, -10)
    .many('house', 1, [[-11, -9], [-11, -5], [-11, -1], [-11, 3], [-11, 7]])
    .many('storehouse', 3, [[7, -9], [7, -5]])
    .put('workshop', 7, -1, 3)
    .put('training-yard', 4, 6, 3)
    .many('stall', 1, [[-5, 3], [-5, 6]])
    .many('stall', 3, [[3, 2]])
    .put('fountain', -7, -4)
    .put('monument', 4, -5)
    .put('garden', -7, -9)
    .pairs('lantern', 0, [[2, -3], [1, 5], [1, 9]])
    .layout
}

function stoneGrand(): BaseLayout {
  // Two full squares, one inside the other: whoever breaks the first wall stands before the second.
  return new Plan('stone', 61, 3, 5)
    .ring([[-22, -22], [-8, -22], [6, -22], [20, -22], [20, 0], [20, 20], [8, 20], [-10, 20], [-22, 20], [-22, 0]], [front(20)])
    .ring([[-12, -12], [10, -12], [10, 10], [-12, 10]], [front(10)])
    // The heart.
    .put('keep', -3, -10)
    .pair('hall', 7, -8, 3)
    .pair('workshop', 7, -2, 3)
    .pairs('monument', 0, [[3, -4], [4, 7]])
    .pair('fountain', 4, 0)
    .pairs('storehouse', 3, [[7, 4]])
    .pairs('lantern', 0, [[1, 3], [1, 8]])
    // The ring road and its rows.
    .pairs('house', 3, [[18, -18], [18, -14], [18, -10], [18, 9], [18, 13], [18, 17]])
    .pairs('house', 0, [[3, -20], [7, -20], [11, -20]])
    .put('training-yard', 16, -4, 3)
    .put('training-yard', -20, -4, 1)
    .put('training-yard', 16, 2, 3)
    .put('training-yard', -20, 2, 1)
    // The market between the walls.
    .pairs('stall', 3, [[2, 13], [2, 16], [5, 13], [5, 16], [8, 13], [8, 16]])
    .pairs('garden', 0, [[12, 14], [14, -20]])
    .pairs('lantern', 0, [[1, 18], [13, -10], [13, 0], [13, 10]])
    .layout
}

// ---------- Flame: obsidian and embers ----------

function flameCompact(): BaseLayout {
  // Long and narrow: forges on both sides of the avenue, the drill ground behind them.
  return new Plan('flame', 5, 0, 1)
    .ring([[-10, -12], [8, -12], [8, 10], [-10, 10]], [front(10)])
    .put('keep', -3, -11)
    .pair('workshop', 5, 3, 3)
    .put('training-yard', 4, -7, 3)
    .many('house', 1, [[-9, -10], [-9, -6], [-9, -2]])
    .put('storehouse', 5, -1, 3)
    .pairs('stall', 3, [[2, 7], [5, 8]])
    .put('fountain', -5, -4)
    .pair('monument', 2, 4)
    .put('garden', 5, -10)
    .put('lantern', 2, -3)
    .pairs('lantern', 0, [[1, 3], [1, 6], [1, 9]])
    .layout
}

function flameGrand(): BaseLayout {
  // Two horns reach out past the gate: attackers walk between them to get to it.
  return new Plan('flame', 83, 3, 5)
    .ring(
      [[-22, -22], [0, -22], [20, -22], [20, -2], [20, 20], [8, 20], [8, 12], [-10, 12], [-10, 20], [-22, 20], [-22, -2]],
      [front(12)],
    )
    .ring([[-10, -18], [8, -18], [8, -6], [-10, -6]], [[-4, -6]])
    // The crucible.
    .put('keep', -3, -16)
    .pairs('monument', 0, [[4, -10], [3, -4]])
    .pair('storehouse', 4, -16)
    // The forge row.
    .pairs('workshop', 3, [[6, -2], [6, 4]])
    .pairs('hall', 3, [[14, -8]])
    .pair('fountain', 2, 5)
    .pair('training-yard', 15, 1, 3)
    .pairs('house', 3, [[17, -19], [17, -15], [17, -11], [12, -19], [12, -15]])
    // Barracks in the horns.
    .pairs('house', 0, [[11, 16], [15, 16]])
    .pair('storehouse', 11, 10, 3)
    .put('training-yard', 16, 8, 3)
    .put('training-yard', -20, 8, 1)
    .pairs('stall', 3, [[2, 9], [5, 9], [8, 9]])
    .pairs('garden', 0, [[12, -11], [11, 4]])
    .pairs('lantern', 0, [[1, 3], [2, 8], [1, 15], [1, 18], [11, -3], [11, 1], [10, 9], [18, 15]])
    .layout
}

// ---------- Gale: limestone and open sky ----------

function galeCompact(): BaseLayout {
  // Broad at the gate, narrowing to a ledge where the keep looks over the cliff.
  return new Plan('gale', 37, 0, 1)
    .ring([[-8, -12], [6, -12], [6, -6], [10, -6], [10, 10], [-12, 10], [-12, -6], [-8, -6]], [front(10)])
    .put('keep', -3, -10)
    .pair('monument', 3, -4)
    .put('training-yard', 7, -3, 3)
    .put('workshop', -11, -3, 1)
    .pairs('house', 3, [[8, 3], [8, 7]])
    .put('house', -7, 2, 1)
    .put('fountain', 4, 3)
    .pairs('stall', 3, [[2, 7], [5, 8]])
    .put('storehouse', -7, -1, 1)
    .pairs('garden', 0, [[4, -9]])
    .pairs('lantern', 0, [[1, 3], [1, 6], [1, 9]])
    .layout
}

function galeGrand(): BaseLayout {
  // Three terraces, each narrower than the last, with a gate between them.
  const plan = new Plan('gale', 59, 3, 5)
    .ring(
      [[-10, -22], [8, -22], [8, -14], [14, -14], [14, -4], [20, -4], [20, 20], [-22, 20], [-22, -4], [-16, -4], [-16, -14], [-10, -14]],
      [front(20)],
    )
    .run([14, -4], [-16, -4], [front(-4)])
    .run([8, -14], [-10, -14], [front(-14)])
  return plan
    // The high sanctuary.
    .put('keep', -3, -21)
    .pairs('monument', 0, [[5, -18]])
    // The scholars' terrace.
    .pairs('hall', 3, [[9, -11]])
    .pairs('fountain', 0, [[3, -9]])
    .pairs('garden', 0, [[6, -7], [6, -11]])
    // The town terrace.
    .pairs('workshop', 3, [[17, 0]])
    .pairs('storehouse', 3, [[12, 0]])
    .pairs('house', 3, [[7, 0], [18, 5], [18, 9], [12, 5], [12, 9], [7, 4], [7, 8]])
    .put('training-yard', 16, 14, 3)
    .put('training-yard', -20, 14, 1)
    .put('training-yard', 10, 14, 3)
    .put('training-yard', -14, 14, 1)
    .pairs('monument', 0, [[3, 3]])
    .pairs('stall', 3, [[2, 7], [2, 10], [2, 13], [2, 16], [5, 13], [5, 16]])
    .pairs('garden', 0, [[16, 6], [16, 10], [7, 17]])
    .pairs('lantern', 0, [[1, 5], [1, 9], [1, 12], [1, 15], [1, 18], [11, 12], [2, -11], [2, -6]])
    .layout
}

const preset = (
  faction: FactionId, size: BasePreset['size'], name: string, blurb: string, layout: BaseLayout,
): BasePreset => ({ id: `${faction}-${size}`, faction, size, level: size === 'grand' ? 5 : 1, name, blurb, layout })

export const BASE_PRESETS: readonly BasePreset[] = [
  preset('tide', 'compact', 'Rillmarch Landing', 'Twin basins behind a narrow landing stage.', tideCompact()),
  preset('tide', 'grand', 'Rillmarch Icehold', 'Eight-sided sea wall round a walled palace isle.', tideGrand()),
  preset('stone', 'compact', 'Slatehold Yard', 'One square wall and a broad working yard.', stoneCompact()),
  preset('stone', 'grand', 'Slatehold Citadel', 'A full second wall inside the first.', stoneGrand()),
  preset('flame', 'compact', 'Cinderlock Post', 'Two forges flank a long, narrow avenue.', flameCompact()),
  preset('flame', 'grand', 'Cinderlock Obsidian', 'Horned walls: the gate sits at the end of a killing lane.', flameGrand()),
  preset('gale', 'compact', 'Kitemoor Rise', 'Wide at the gate, narrowing to a cliff ledge.', galeCompact()),
  preset('gale', 'grand', 'Kitemoor Sanctuary', 'Three limestone terraces with a gate between each.', galeGrand()),
]

export function presetById(id: string): BasePreset | null {
  return BASE_PRESETS.find((p) => p.id === id) ?? null
}
