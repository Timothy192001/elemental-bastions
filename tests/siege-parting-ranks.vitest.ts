// The ranks that open for the hero: the lane's numbers, the real siege (match, grand army, large army) with and without the
// plugin, and what it leaves behind in a tick. No browser: that is src/features/siege-parting-ranks/lab/check.cjs.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Stage3, madeUp, type Figure, type Followers } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { LargeArmy } from '../src/features/large-attack-armies/army.ts'
import plugin, { openingNow } from '../src/features/siege-parting-ranks/register.ts'
import { IO, LANE, Parting, STEP, Solids, halfWidth, outward } from '../src/features/siege-parting-ranks/rules.ts'

const DT = 1 / 30
type Hero = { x: number; z: number; yaw: number; alive: boolean; hp: number; maxHp: number }
type Stage = Stage3 & { hero: Hero; list: Followers[] }

/** The way the player looks, as the camera's matrix has it. */
const camera = { matrixWorld: { elements: new Float64Array(16) } }
const look = (yaw: number): void => {
  camera.matrixWorld.elements[8] = -Math.sin(yaw)
  camera.matrixWorld.elements[10] = -Math.cos(yaw)
}

const init = Stage3.prototype.init
let undo: (() => void) | null = null
const mount = (): void => {
  undo = plugin.mount!({ camera, mode: 'siege' } as never) as () => void
}
beforeEach(() => {
  Stage3.prototype.init = () => {}
  look(0)
})
afterEach(() => {
  undo?.()
  undo = null
  Stage3.prototype.init = init
})

/** A siege as the game has it, without its page, sound and world. */
function siege(side: 'attacker' | 'defender' = 'attacker'): Stage {
  const match = new SiegeMatch(madeUp(side, 'flame', 'stone', { wallLevel: 3, turretLevel: 3 }).options)
  const hero: Hero = { x: 0, z: match.ground.field.camp.maxZ + 6, yaw: 0, alive: true, hp: 100, maxHp: 100 }
  const list: Followers[] = side === 'attacker' ? [new Army(match, 'low'), new LargeArmy(match)] : []
  const s = Object.assign(Object.create(Stage3.prototype), {
    match, side, hero, list, followers: list, fixed: [], strides: new Map(), tipT: 0, heat: 0, kills: 0, cut: null, leader: null,
    h: { hero: () => hero, announce() {}, placeHero() {}, shake() {}, audio: { element() {} } },
    world: { show() {} }, sound: { step() {}, hear() {}, moment() {} },
  }) as Stage
  s.init()
  match.begin()
  return s
}
const own = (s: Stage): Figure[] => [...s.match.figures(), ...s.list.flatMap((f) => f.figures)].filter((f) => f.side === 'attacker' && f.alive && f.key > 0)
const run = (s: Stage, seconds: number, each?: (t: number) => void): void => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    each?.(i * DT)
    s.update(DT)
  }
}
/** Who stands in the way the player looks (straight at the base), and how near the nearest is. */
function lane(s: Stage): { inside: number; nearest: number } {
  let inside = 0
  let nearest = Infinity
  for (const f of own(s)) {
    const x = Math.abs(f.x - s.hero.x)
    const z = f.z - s.hero.z
    nearest = Math.min(nearest, Math.hypot(x, z))
    if (z > 0 && z < 7 && x < 1.4) inside++
  }
  return { inside, nearest }
}

describe('the lane', () => {
  it('is widest at the shoulders, closes softly at both ends, and is gone without room for it', () => {
    expect(halfWidth(0, LANE.reach)).toBeCloseTo(LANE.beside)
    expect(halfWidth(5, LANE.reach)).toBeCloseTo(LANE.ahead)
    expect(halfWidth(-3, LANE.reach)).toBeCloseTo(LANE.behind)
    for (const a of [LANE.reach, LANE.reach + 3, -LANE.back, -20]) expect(halfWidth(a, LANE.reach)).toBe(0)
    expect(halfWidth(0, 0)).toBe(0)
    let was = 0
    for (let a = -LANE.back; a <= LANE.reach; a += 0.05) {
      const w = halfWidth(a, LANE.reach)
      expect(Math.abs(w - was)).toBeLessThan(0.09)
      was = w
    }
  })

  it('leaves nobody within it, keeps the order of a rank and hardly moves those far out', () => {
    let was = 0
    for (let r = 0; r < 8; r += 0.1) {
      const x = outward(r, 1.6)
      expect(x).toBeGreaterThanOrEqual(1.6 - 1e-9)
      expect(x).toBeGreaterThan(was)
      was = x
    }
    expect(outward(0.7 + 1.43, 1.6) - outward(0.7, 1.6)).toBeGreaterThan(0.9)
    expect(outward(7, 1.6) - 7).toBeLessThan(0.55)
  })

  it('lies still for a glance and comes round for a look', () => {
    const p = new Parting()
    p.hero[4] = 30
    for (let i = 0; i < 90; i++) p.lay(true, DT)
    expect(p.reach).toBe(LANE.reach)
    p.hero[3] = 0.25
    for (let i = 0; i < 15; i++) p.lay(true, DT)
    expect(p.yaw).toBe(0)
    for (let i = 0; i < 30; i++) p.lay(true, DT)
    expect(p.yaw).toBeCloseTo(0.25, 1)
    p.hero[3] = 1.5
    p.lay(true, DT)
    expect(p.yaw).toBeGreaterThan(0.3)
    // before an enemy the ranks close up again
    p.hero[4] = 7
    for (let i = 0; i < 60; i++) p.lay(true, DT)
    expect(p.reach).toBeCloseTo(7 - LANE.short)
    p.hero[4] = 4
    for (let i = 0; i < 60; i++) p.lay(true, DT)
    expect(p.reach).toBe(0)
  })

  it('sends nobody into a rock: to the other hand, or not at all', () => {
    const aside = (solids: Solids | null): number => {
      const p = new Parting()
      p.hero[4] = 30
      p.solids = solids
      for (let i = 0; i < 90; i++) {
        p.lay(true, DT)
        p.io.set([0.4, 5, 0, 0])
        p.step(1, DT)
      }
      p.io.set([0.4, 5, 0, 0])
      p.show(1, true)
      return p.io[IO.x]
    }
    expect(aside(null)).toBeGreaterThan(1.5)
    expect(aside(new Solids(-20, 20, [{ x: 2.4, z: 5, r: 1 }]))).toBeLessThan(-1.5)
    expect(aside(new Solids(-20, 20, [{ x: 2.4, z: 5, r: 1 }, { x: -2.4, z: 5, r: 1 }]))).toBeCloseTo(0.4)
  })

  it('leads whoever crosses round the hero, not through them, without a jump', () => {
    const p = new Parting()
    p.hero[4] = 30
    for (let i = 0; i < 90; i++) p.lay(true, DT)
    for (const from of [[4, 0.2], [4, -0.3], [0.1, -8]]) {
      const key = from[0] * 10 + from[1]
      // (across before them, or up from behind and past them)
      const side = from[0] === 4
      let was: number[] | null = null
      for (let i = 0; i < 8 / DT; i++) {
        const way = Math.min(i * DT * 3, side ? 6 : 16)
        p.io.set([from[0] - (side ? way : 0), from[1] + (side ? 0 : way), side ? -Math.PI / 2 : 0, 3])
        const at = [...p.io]
        p.step(key, DT)
        p.io.set(at)
        p.show(key, true)
        const [x, z] = p.io
        expect(Math.hypot(x, z)).toBeGreaterThan(0.95)
        if (was) expect(Math.hypot(x - was[0], z - was[1])).toBeLessThan(0.35)
        was = [x, z]
      }
    }
  })
})

describe('in a siege', () => {
  it('opens the way before the hero, who stood in the thick of it', () => {
    const stand = (): ReturnType<typeof lane> => {
      const s = siege()
      // (up among the grand army)
      s.hero.z += 15
      run(s, 5)
      return lane(s)
    }
    const was = stand()
    expect(was.inside).toBeGreaterThan(1)
    mount()
    const now = stand()
    expect(now.nearest).toBeGreaterThan(1.6)
    expect(now.inside).toBe(0)
  })

  it('never touches the siege: the same soldiers in the same places, tick for tick', () => {
    const film = (): number[] => {
      const s = siege()
      const out: number[] = []
      run(s, 55, (t) => {
        // (stands, sprints up the road, looks about, orders a charge)
        look(Math.sin(t * 0.7) * 0.8)
        if (t > 6 && t < 14) s.hero.z += 7 * DT
        if (Math.abs(t - 8) < DT / 2) s.match.command({ command: 'attack-wall' })
      })
      for (const b of s.match.bands.values()) for (const q of b.q.members) out.push(q.x, q.z, q.hp, q.yaw)
      openingNow()?.before()
      for (const f of s.list) for (const q of f.figures) out.push(q.x, q.z, q.yaw, q.pace)
      openingNow()?.after(0, 0)
      return out
    }
    const plain = film()
    mount()
    const mine = film()
    expect(plain.length).toBeGreaterThan(400)
    expect(mine).toEqual(plain)
  })

  it('has them step aside on their feet: no jump, no more gliding than before, nobody turned about on the spot', () => {
    const film = (): { steps: number; glides: number; jumps: number; spin: number } => {
      const s = siege()
      s.hero.z += 15
      const last = new Map<Figure, [number, number, number]>()
      const r = { steps: 0, glides: 0, jumps: 0, spin: 0 }
      run(s, 12, (t) => {
        look(t > 6 ? 0.9 : 0)
        if (t > 9) s.hero.z += 6 * DT
        for (const f of own(s)) {
          const w = last.get(f)
          if (w) {
            const v = Math.hypot(f.x - w[0], f.z - w[1]) / DT
            if (v > 7.5 + STEP.fast + STEP.hurry * 6) r.jumps++
            r.spin = Math.max(r.spin, Math.abs(Math.atan2(Math.sin(f.yaw - w[2]), Math.cos(f.yaw - w[2]))))
            if (v > 0.3) r.steps++
            if (v > 0.3 && f.pace < v * 0.5) r.glides++
          }
          last.set(f, [f.x, f.z, f.yaw])
        }
      })
      return r
    }
    const was = film()
    mount()
    const now = film()
    console.info('Parting ranks', was, now)
    expect(now.steps).toBeGreaterThan(was.steps + 500)
    expect(now.glides).toBeLessThan(was.glides + (now.steps - was.steps) * 0.03)
    // (the siege has its own: somebody new takes the field)
    expect(now.jumps).toBe(was.jumps)
    expect(now.spin).toBeLessThan(was.spin + (STEP.spin + 0.1) * DT)
  })

  it('closes up once the hero is down, and when the wall falls', () => {
    mount()
    const s = siege()
    s.hero.z += 15
    run(s, 5)
    expect(openingNow()!.parting.reach).toBe(LANE.reach)
    expect(openingNow()!.parting.aside).toBeGreaterThan(10)
    s.hero.alive = false
    run(s, 5)
    expect(openingNow()!.parting.reach).toBe(0)
    expect(openingNow()!.parting.aside).toBe(0)
  })

  it('has the grand army draw its arms where its men are drawn, once a step', () => {
    mount()
    const s = siege()
    s.hero.z += 15
    const army = s.list[0] as Army
    let n = 0
    let least = Infinity
    const kit = (): void => {
      n++
      least = Infinity
      for (const f of army.figures) least = Math.min(least, f.z > s.hero.z && f.z < s.hero.z + 6 ? Math.abs(f.x) : Infinity)
    }
    army.afterStep = kit
    run(s, 5)
    expect(n).toBe(Math.round(5 / DT))
    expect(least).toBeGreaterThan(1.4)
    expect(least).toBeLessThan(4)
    expect(army.afterStep).toBe(kit)
  })

  it('leaves a defense alone, and gives everything back', () => {
    const was = [Stage3.prototype.init, Stage3.prototype.update, Stage3.prototype.dispose]
    mount()
    const s = siege('defender')
    expect(openingNow()).toBeNull()
    expect(Object.hasOwn(s, 'figure')).toBe(false)
    const a = siege()
    a.hero.z += 15
    run(a, 4)
    const drawn = a.list[0].figures.map((f) => [f.x, f.z])
    undo!()
    undo = null
    expect(Object.hasOwn(a, 'figure')).toBe(false)
    expect(openingNow()).toBeNull()
    expect([Stage3.prototype.init, Stage3.prototype.update, Stage3.prototype.dispose]).toEqual(was)
    const back = a.list[0].figures.filter((f, i) => Math.hypot(f.x - drawn[i][0], f.z - drawn[i][1]) > 0.1)
    expect(back.length).toBeGreaterThan(5)
  })

  it('leaves next to nothing behind in a tick', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    mount()
    const s = siege()
    run(s, 4)
    const o = openingNow()!
    // (the plugin's own part of a tick, with the hero on the way through the ranks)
    let k = 0
    const tick = (n: number): void => {
      for (let i = 0; i < n; i++) {
        s.match.hero!.z = s.hero.z + Math.sin(k++ * 0.02) * 4
        o.before()
        o.after(DT, Math.sin(k * 0.01))
      }
    }
    tick(1500)
    let least = Infinity
    for (let r = 0; r < 6; r++) {
      gc()
      const start = process.memoryUsage().heapUsed
      tick(400)
      const bytes = (process.memoryUsage().heapUsed - start) / 400
      if (bytes >= 0) least = Math.min(least, bytes)
    }
    console.info('Parting ranks', least.toFixed(0), 'bytes a tick')
    expect(o.parting.aside).toBeGreaterThan(10)
    expect(least).toBeLessThan(2000)
  })
})
