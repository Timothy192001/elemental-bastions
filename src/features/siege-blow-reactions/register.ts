// Soldiers of a base siege answer the blow that struck them: they lean away from it, fall the way it went and are thrown by
// a hard one, outside the walls and inside. Nothing on the page, nothing to press, nothing new to draw. See README.md.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { Stage3, type Figure } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { ARMY } from '../../game/army.ts'
import type { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Bodies, liesToward, type Fall } from './bodies.ts'
import { Struck, type Inside } from './inside.ts'
import { REACTS } from './rules.ts'

/** What is read of a siege's picture (private there). */
interface Siege {
  h: { crowd: Crowd }
  match: { o: Record<'attacker' | 'defender', FactionId> }
  figure(f: Figure, dt: number): void
}
/** Where the crowd keeps the matrices of a picture (private there): one list near, one far. */
interface Rows {
  els: Map<ElementId, { bands: { count: number; matrix: { array: ArrayLike<number> } }[] }>
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

/** The fall each baked body plays, read from where the top of its head goes; asked for once. */
const FALLS = new WeakMap<Float32Array, Fall>()
const BACK: Fall = { lies: Math.PI, tilt: [Math.PI / 2], fps: 1, long: 1 }
function fallOf(crowd: Crowd, el: ElementId): Fall {
  const grips = crowd.grips(el)
  const long = crowd.clipLengths(el)?.death
  if (!grips || !long) return BACK
  let a = FALLS.get(grips)
  if (!a) {
    const fps = ARMY.bakeFps
    const tilt = new Float32Array(Math.ceil(long * fps) + 1)
    let o = 0
    for (let i = 0; i < tilt.length; i++) {
      o = crowd.gripAt(el, 'death', Math.min(long, i / fps), 2)
      if (o < 0) return BACK
      const x = grips[o + 12]
      const z = grips[o + 14]
      tilt[i] = Math.atan2(Math.sqrt(x * x + z * z), Math.max(0, grips[o + 13]))
    }
    a = { lies: liesToward(grips[o + 12], grips[o + 14]), tilt, fps, long }
    FALLS.set(grips, a)
  }
  return a
}

/** Leans the soldier drawn last over their boots, or lays them back in the air. */
function tip(row: { matrix: { array: ArrayLike<number> } }, at: number, b: Bodies): void {
  const m = row.matrix.array as Float32Array
  const o = at * 16
  const tall = m[o + 5]
  const x = b.leanX
  const z = b.leanZ
  const flat = Math.sqrt(1 + x * x + z * z)
  m[o + 4] += (x * tall) / flat
  m[o + 6] += (z * tall) / flat
  m[o + 5] = tall / flat
  if (b.lay < 0.01) return
  const dx = Math.sin(b.toward)
  const dz = Math.cos(b.toward)
  const s = Math.sin(b.lay)
  const c = Math.cos(b.lay)
  for (let k = o; k < o + 12; k += 4) {
    const ahead = m[k] * dx + m[k + 2] * dz
    const up = m[k + 1]
    const more = ahead * c + up * s - ahead
    m[k] += dx * more
    m[k + 2] += dz * more
    m[k + 1] = up * c - ahead * s
  }
  const back = s * REACTS.lay.middle * REACTS.lay.keep
  m[o + 12] -= dx * back
  m[o + 14] -= dz * back
}

const plugin: FeaturePlugin = {
  id: 'siege-blow-reactions',
  label: 'Soldiers answer the blow',

  mount() {
    const bodies = new Bodies()
    const struck = new Struck(bodies)
    bodies.calm = getSettings().reduceMotion
    const undo: (() => void)[] = [onSettingsChange((s) => void (bodies.calm = s.reduceMotion))]

    const siege = Stage3.prototype as unknown as Siege & Pick<Stage3, 'draw' | 'dispose'>
    undo.push(take(siege, 'draw', (own) => function (this: Stage3, dt, camera, playing, shadow) {
      bodies.begin()
      own.call(this, dt, camera, playing, shadow)
    }))
    undo.push(take(siege, 'figure', (own) => function (this: Siege, f, dt) {
      const { crowd } = this.h
      const el = toElement(f.side === 'attacker' ? this.match.o.attacker : this.match.o.defender)
      // (champions have an answer of their own)
      if (f.key <= 0 || !bodies.step(f, dt, fallOf(crowd, el))) return own.call(this, f, dt)
      const { x, z, lift, yaw } = f
      const rows = (crowd as unknown as Rows).els.get(el)?.bands
      const near = rows ? rows[0].count : 0
      const far = rows ? rows[1].count : 0
      f.x = x + bodies.x
      f.z = z + bodies.z
      f.lift = lift + bodies.lift
      f.yaw = yaw + bodies.yaw
      own.call(this, f, dt)
      f.x = x
      f.z = z
      f.lift = lift
      f.yaw = yaw
      if (!rows) return
      if (rows[0].count > near) tip(rows[0], near, bodies)
      else if (rows[1].count > far) tip(rows[1], far, bodies)
    }))
    undo.push(take(siege, 'dispose', (own) => function (this: Stage3) {
      bodies.clear()
      own.call(this)
    }))

    const match = SiegeMatch.prototype as unknown as Inside
    undo.push(take(match, 'strikeAt', (own) => function (this: SiegeMatch, side, id, damage, knock, x, z, stun) {
      const m = this as unknown as Inside
      const on = struck.who(m, id)
      const before = on ? on.unit.soldiers : 0
      const met = own.call(this, side, id, damage, knock, x, z, stun)
      if (on && met) struck.met(m, on.unit, on.man, side === this.o.player, before, damage, knock, x, z)
      return met
    }))
    undo.push(take(match, 'place', (own) => function (this: Inside, dt) {
      struck.order(this)
      own.call(this, dt)
      struck.slide(this, dt)
    }))

    return () => {
      for (const f of undo.reverse()) f()
      bodies.clear()
    }
  },
}

export default plugin
