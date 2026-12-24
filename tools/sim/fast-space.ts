// The game's own `RampartSpace` with its masonry sorted into squares of the ground, so that a hundred sieges fit into
// seconds. Same answers as the original (`node --experimental-strip-types tools/sim/balance-sim.ts --check-space` asks both), for a
// yard without other solids and a gate that stays shut, which is all these sieges need.
import { RAMPART, RampartSpace, type RampartPlan } from '../../src/bases/city-expansion/wall-defense/index.ts'
import { buildShapes, type Shape } from '../../src/bases/walker/index.ts'

interface Part { shape: Shape; y0: number; y1: number; top: number }
/** The furthest anybody here asks round themselves: 4 m to move, half a metre more when ways are looked for. */
const REACH = 4.5
const CELL = 2

/** Parts by square, in the order they came; `pad` metres round each part count as its own. */
class Squares {
  private readonly map = new Map<number, Part[]>()
  constructor(parts: readonly Part[], pad: number) {
    for (const p of parts) {
      const s = p.shape
      for (let i = Math.floor((s.minX - pad) / CELL); i <= Math.floor((s.maxX + pad) / CELL); i++)
        for (let k = Math.floor((s.minZ - pad) / CELL); k <= Math.floor((s.maxZ + pad) / CELL); k++) {
          const key = i * 4096 + k
          const list = this.map.get(key)
          if (list) list.push(p)
          else this.map.set(key, [p])
        }
    }
  }
  at(x: number, z: number): readonly Part[] {
    return this.map.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) ?? NONE
  }
}
const NONE: readonly Part[] = []

export class FastSpace extends RampartSpace {
  private readonly walls: Squares
  private readonly shots: Squares
  private readonly roof: number
  private readonly list: Shape[] = []
  /** who was found standing free where (x -> z, feet) */
  private readonly still = new Map<number, readonly [number, number]>()

  constructor(plan: RampartPlan) {
    super(plan, { colliders: [] })
    const part = (b: { minX: number; maxX: number; minZ: number; maxZ: number; y0: number; y1: number; top: number }): Part =>
      ({ shape: buildShapes([{ kind: 'box', ...b }])[0], y0: b.y0, y1: b.y1, top: b.top })
    const g = plan.gate
    const mid = (g.minZ + g.maxZ) / 2
    const { clear, thickness } = RAMPART.gate
    const gate = part({ ...g, minZ: mid - thickness / 2, maxZ: mid + thickness / 2, y0: 0, y1: clear, top: clear })
    const own = [...plan.blocks.map(part), gate]
    const teeth = plan.merlons.map((m) => part({ ...m, y0: m.y, y1: m.y + RAMPART.merlon, top: m.y + RAMPART.merlon }))
    this.walls = new Squares(own, REACH)
    this.shots = new Squares([...own, ...teeth], 0)
    this.roof = Math.max(...[...own, ...teeth].map((p) => p.top))
  }

  override shapesAt(feet: number, x?: number, z?: number, reach = 4, open = this.gatePassable): readonly Shape[] {
    if (x === undefined || z === undefined || reach > REACH || open) return super.shapesAt(feet, x, z, reach, open)
    this.list.length = 0
    for (const { shape: b, y0, y1 } of this.walls.at(x, z)) {
      if (feet + RAMPART.step >= y1 || feet + RAMPART.body <= y0) continue
      if (x < b.minX - reach || x > b.maxX + reach || z < b.minZ - reach || z > b.maxZ + reach) continue
      this.list.push(b)
    }
    return this.list
  }

  /** Whoever stands where they stood is still free there. */
  override move(x: number, z: number, feet: number, dx: number, dz: number, r: number, inAir = false): { x: number; z: number } {
    const idle = dx === 0 && dz === 0
    const was = idle ? this.still.get(x) : undefined
    if (was && was[0] === z && was[1] === feet) return { x, z }
    const to = super.move(x, z, feet, dx, dz, r, inAir)
    if (idle && to.x === x && to.z === z) this.still.set(x, [z, feet])
    return to
  }

  override solidAt(x: number, y: number, z: number): boolean {
    if (this.gatePassable) return super.solidAt(x, y, z)
    if (y >= this.roof) return false
    for (const { shape: b, y0, top } of this.shots.at(x, z)) if (y >= y0 && y < top && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true
    return false
  }
}

/** Asks both spaces the same things all over the ramparts; returns how many questions, and how many answers differ. */
export function compareSpaces(plan: RampartPlan, rnd: () => number, n: number): { asked: number; wrong: number } {
  const fast = new FastSpace(plan)
  const slow = new RampartSpace(plan, { colliders: [] })
  let wrong = 0
  for (let i = 0; i < n; i++) {
    // (half of them close to the gate, where the masonry is thickest)
    const wide = i % 2 ? 60 : 14
    const x = (rnd() * 2 - 1) * wide
    const z = i % 2 ? (rnd() * 2 - 1) * wide : (plan.gate.minZ + plan.gate.maxZ) / 2 + (rnd() * 2 - 1) * wide
    const y = rnd() * 9 - 0.5
    const feet = i % 3 ? y : slow.ground(x, z)
    const dx = i % 5 ? (rnd() * 2 - 1) * 0.5 : 0
    const dz = i % 5 ? (rnd() * 2 - 1) * 0.5 : 0
    const a = fast.move(x, z, feet, dx, dz, 0.35)
    const b = slow.move(x, z, feet, dx, dz, 0.35)
    if (a.x !== b.x || a.z !== b.z || fast.solidAt(x, y, z) !== slow.solidAt(x, y, z)) wrong++
  }
  return { asked: n, wrong }
}
