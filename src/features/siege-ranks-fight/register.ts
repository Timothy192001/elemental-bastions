// The marching ranks of an attack fight their way forward with the squads instead of running ahead through the enemy. README.md.
import { Stage3, joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { InstancedMesh, Object3D } from 'three'
import { SEE } from '../../game/see-through.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { CLEAR, Sight } from '../siege-clear-view/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { LINE, readLine } from './rules.ts'

const ACROSS = 128
const DEEP = 144
/** Most soldiers of both sides who can be on the field at once; anybody beyond is simply not made room for. */
const MOST = 256

/** One attack: how far each road's ranks may go now, where they were before this tick, and where the squads' soldiers stand. */
class Field {
  readonly limit = new Float64Array(3)
  readonly before = new Float64Array(3)
  wait = 0
  readonly fronts: Float64Array
  private n = 0
  private readonly x = new Float32Array(MOST)
  private readonly z = new Float32Array(MOST)
  private readonly cell = new Int32Array(MOST)
  private readonly link = new Int16Array(MOST)
  /** Squares of a metre, as the ranks' own grid has them. */
  private readonly head = new Int16Array(ACROSS * DEEP).fill(-1)

  constructor(a: Army) {
    this.fronts = a['fronts'] as Float64Array
  }

  /** Everybody who is not of the ranks, once a tick. */
  survey(m: SiegeMatch, face: number): void {
    for (let i = 0; i < this.n; i++) this.head[this.cell[i]] = -1
    let n = 0
    for (const b of m.bands.values()) {
      const men = b.q.members
      for (let k = 0; k < men.length && n < MOST; k++) {
        const s = men[k]
        const cell = Math.floor(s.z - face + 136) * ACROSS + Math.floor(s.x + 64)
        if (cell < 0 || cell >= this.head.length) continue
        this.x[n] = s.x
        this.z[n] = s.z
        this.cell[n] = cell
        this.link[n] = this.head[cell]
        this.head[cell] = n++
      }
    }
    this.n = n
  }

  /** The place man `i` walks to gives way to who stands near him, as it does to his neighbours in the ranks. */
  room(a: Army, i: number): void {
    const f = a.figures[i]
    const x = f.x
    const z = f.z
    const at = Math.floor(z - a['face'] + 136) * ACROSS + Math.floor(x + 64)
    let gx = 0
    let gz = 0
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
      const cell = at + r * ACROSS + c
      if (cell < 0 || cell >= this.head.length) continue
      for (let j = this.head[cell]; j >= 0; j = this.link[j]) {
        const dx = x - this.x[j]
        const dz = z - this.z[j]
        const d2 = dx * dx + dz * dz
        if (d2 >= LINE.body * LINE.body) continue
        const k = (LINE.body - Math.sqrt(d2)) * 6
        gx += dx * k
        gz += dz * k
      }
    }
    if (gx) a['goalX'][i] += gx
    if (gz) a['goalZ'][i] += gz
  }
}

/** The camera and the hero. */
export const sight = new Sight()
/** One man as `Sight` reads them: how tall, and where his feet are. */
const man = new Float64Array(16)
const out = new Float32Array(1)
man[5] = 1

/**
 * What the ranks carry gives way before the camera like whoever carries it (`siege-clear-view`): it is drawn in, down to nothing.
 * `at`: an instanced mesh's matrices. True when one was changed.
 */
export function drawIn(at: Float32Array, count: number): boolean {
  let moved = false
  for (let o = 0; o < count * 16; o += 16) {
    man[12] = at[o + 12]
    man[13] = at[o + 13] - 1 // (they carry it about a metre up)
    man[14] = at[o + 14]
    out[0] = 0
    sight.soldiers(man, 1, true, out)
    if (!out[0]) continue
    // (a picture may be drawn twice without a step between: it goes by the full size, whatever it has now)
    const now = Math.sqrt(at[o] * at[o] + at[o + 1] * at[o + 1] + at[o + 2] * at[o + 2])
    const k = Math.max(0.001, 1 - out[0] / CLEAR.own) / now
    for (let c = 0; c < 11; c++) at[o + c] *= k
    moved = true
  }
  return moved
}

const plugin: FeaturePlugin = {
  id: 'siege-ranks-fight',
  label: 'The ranks advance with the battle line',
  mount(ctx) {
    let live = true
    /** Shields, pikes, hammers, bows and arrows of the ranks (`astra-siege-grand-army-tactics`), while there are any. */
    let gear: Object3D | undefined
    const fields = new WeakMap<SiegeMatch, Field>()
    const proto = Army.prototype

    const advance = proto['advance']
    const held = proto['advance'] = function (this: Army, dt) {
      const m = this.match
      if (!live || m.stage !== 'outer') return advance.call(this, dt)
      let f = fields.get(m)
      if (!f) fields.set(m, (f = new Field(this)))
      if ((f.wait -= dt) <= 0) {
        f.wait = LINE.look
        readLine(m, f.limit)
      }
      f.survey(m, this['face'])
      const { before, fronts, limit } = f
      for (let i = 0; i < 3; i++) before[i] = fronts[i]
      advance.call(this, dt)
      // (only ever held up, never sent back: Retreat and Rally take them back by themselves)
      for (let i = 0; i < 3; i++) if (fronts[i] > before[i] && fronts[i] > limit[i]) fronts[i] = Math.max(before[i], limit[i])
    }

    const place = proto['place']
    const stand = proto['place'] = function (this: Army, i) {
      place.call(this, i)
      if (live && this.match.stage === 'outer') fields.get(this.match)?.room(this, i)
    }

    // (after the step that laid the gear out, and before the picture)
    const draw = Stage3.prototype.draw
    const show = Stage3.prototype.draw = function (this: Stage3, dt, camera, playing, shadow) {
      draw.call(this, dt, camera, playing, shadow)
      // `SEE`: the camera and the hero, on while the player looks through the game's own camera
      if (!live || this.cutscene || SEE.on.value < 0.5) return
      if (!gear?.parent) gear = ctx.scene.getObjectByName('Grand army')
      if (!gear?.visible) return
      const a = SEE.a.value
      const b = SEE.b.value
      sight.look(a.x, a.y, a.z, b.x, b.y, b.z)
      // (the last one is a volley's arrows)
      for (let i = 0; i < gear.children.length - 1; i++) {
        const { instanceMatrix, count } = gear.children[i] as InstancedMesh
        if (drawIn(instanceMatrix.array as Float32Array, count)) instanceMatrix.needsUpdate = true
      }
    }

    // (nobody of its own on the field: this only tells `siegeInfo` how things stand)
    const leave = joinSieges((m) => (m.o.player !== 'attacker' ? null : {
      figures: [],
      step() {},
      info: () => ({ id: 'siege-ranks-fight', fronts: [...(fields.get(m)?.fronts ?? [])], limit: [...(fields.get(m)?.limit ?? [])] }),
    }))

    return () => {
      live = false
      gear = undefined
      leave()
      if (Stage3.prototype.draw === show) Stage3.prototype.draw = draw
      if (proto['advance'] === held) proto['advance'] = advance
      if (proto['place'] === stand) proto['place'] = place
    }
  },
}

export default plugin
