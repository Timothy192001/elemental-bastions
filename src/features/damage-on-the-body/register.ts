// A damage number stays over the fighter it is about. It was pinned to the spot on the map where the blow landed, so whoever ran,
// dodged or was thrown left theirs behind in the air. What a number says, its colour, its rise and how long it shows are the
// game's own as before (src/game/combat-text.ts). Looks only. See README.md.
import { CombatText } from '../../game/combat-text.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { NUMBER, beside, heightOver, nearestSpot, type Spot } from './rules.ts'

/** What `CombatText` keeps to itself (tests/damage-on-the-body.vitest.ts fails if it changes). */
interface Slot {
  active: boolean
  wx: number
  wy: number
  wz: number
  ox: number
  elapsed: number
  /** counts up: the latest number has the highest */
  spawnOrder: number
}
interface Inside {
  enabled: boolean
  slots: Slot[]
}

/** Whose number is in a slot; `on` null: nobody's that is drawn as a body, so it stays where it was put. */
interface Held {
  on: Spot | null
  /** where they were a frame ago */
  x: number
  z: number
  /** over their soles (m) */
  up: number
}

/** Puts `make(own)` in a method's place. What it returns puts the method back. */
function instead<T extends object, K extends keyof T>(of: T, name: K, make: (own: T[K]) => T[K]): () => void {
  const own = of[name]
  const mine = make(own)
  of[name] = mine
  // (somebody may have wrapped it again since: theirs stays, and ours only passes on)
  return () => void (of[name] === mine && (of[name] = own))
}

function mount(ctx: FeatureContext): () => void {
  let live = true
  let frame = 0
  const known = new WeakMap<MotionDrive, Spot>()
  let spots: Spot[] = []
  const held = new WeakMap<CombatText, Held[]>()

  const holds = (text: CombatText, n: number): Held[] => {
    let h = held.get(text)
    if (!h) held.set(text, (h = Array.from({ length: n }, () => ({ on: null, x: 0, z: 0, up: 0 }))))
    return h
  }

  const offs = [
    // Every full body in the game tells its place here once a frame.
    instead(MotionDrive.prototype, 'follow', (own) => function (this: MotionDrive, m, dt) {
      own.call(this, m, dt)
      if (!live) return
      let s = known.get(this)
      if (!s) known.set(this, (s = { x: 0, y: 0, z: 0, seen: -9 }))
      // (one that was left out of the list for not being seen comes back into it)
      if (frame - s.seen > 2 && !spots.includes(s)) spots.push(s)
      s.x = m[12]
      s.y = m[13]
      s.z = m[14]
      s.seen = frame
    }),

    instead(CombatText.prototype, 'damage', (own) => function (this: CombatText, x, y, z, amount, element, opts) {
      own.call(this, x, y, z, amount, element, opts)
      const { enabled, slots } = this as unknown as Inside
      if (!live || !enabled) return
      const p = ctx.player()
      const me = p && nearestSpot(spots, p.x, p.z, NUMBER.mine, frame)
      const on = opts?.toPlayer ? me : nearestSpot(spots, x, z, NUMBER.reach, frame, me)
      const h = holds(this, slots.length)
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i]
        // (the one that was just written: a new one, or one it was added to)
        if (!s.active || s.elapsed !== 0 || s.wx !== x || s.wy !== y || s.wz !== z) continue
        const mine = h[i]
        const added = on !== null && mine.on === on
        mine.on = on
        if (!on) continue
        mine.x = on.x
        mine.z = on.z
        mine.up = heightOver(y, on.y)
        if (added) continue
        let last = -1
        for (let k = 0; k < slots.length; k++) {
          if (k === i || !slots[k].active || h[k].on !== on || slots[k].elapsed > NUMBER.beside) continue
          if (last < 0 || slots[k].spawnOrder > slots[last].spawnOrder) last = k
        }
        if (last >= 0) s.ox = beside(slots[last].ox)
      }
    }),

    // After the bodies have been posed, before the numbers are put on the page.
    instead(CombatText.prototype, 'update', (own) => function (this: CombatText, dt) {
      const h = live ? held.get(this) : undefined
      if (h) {
        const { slots } = this as unknown as Inside
        for (let i = 0; i < slots.length; i++) {
          const mine = h[i]
          const { on } = mine
          if (!on) continue
          const s = slots[i]
          const dx = on.x - mine.x
          const dz = on.z - mine.z
          // (a body that is no longer drawn leaves its number where it is)
          if (!s.active || frame - on.seen > 2 || dx * dx + dz * dz > NUMBER.jump * NUMBER.jump) {
            mine.on = null
            continue
          }
          s.wx = mine.x = on.x
          s.wz = mine.z = on.z
          s.wy = on.y + mine.up
        }
      }
      own.call(this, dt)
      // (bodies nobody draws any more are let go of now and then)
      if (++frame % 600 === 0) spots = spots.filter((s) => frame - s.seen <= 2)
    }),

    instead(CombatText.prototype, 'clear', (own) => function (this: CombatText) {
      own.call(this)
      const h = held.get(this)
      if (h) for (let i = 0; i < h.length; i++) h[i].on = null
    }),
  ]

  return () => {
    live = false
    for (const off of offs.reverse()) off()
    spots = []
  }
}

const plugin: FeaturePlugin = {
  id: 'damage-on-the-body',
  label: 'Damage numbers stay over the fighter',
  mount,
}

export default plugin
