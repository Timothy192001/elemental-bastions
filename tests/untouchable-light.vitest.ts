// The light on who cannot be hit (src/features/untouchable-light): nobody is switched off and on any more, the light comes and
// goes with what is left of the time, it never covers a blow's flash, and it leaves nothing behind when it is taken away.
import { readFileSync } from 'node:fs'
import { getHeapStatistics, setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Object3D, PerspectiveCamera, Scene, Vector4 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin, { type Body } from '../src/features/untouchable-light/register.ts'
import { LIGHT, Safe } from '../src/features/untouchable-light/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { RIM } from '../src/game/captain.ts'
import { ContactShadows } from '../src/game/contact-shadow.ts'
import { KitRunner } from '../src/game/kit-run.ts'

const own = { clear: KitRunner.prototype.clear, update: KitRunner.prototype.update, begin: ContactShadows.prototype.begin }
let off: (() => void) | undefined

afterEach(() => {
  off?.()
  off = undefined
  vi.restoreAllMocks()
  Object.assign(KitRunner.prototype, { clear: own.clear, update: own.update })
  ContactShadows.prototype.begin = own.begin
})

type Man = { alive: boolean; guard: number; figure: { root: Object3D; anim: { root: Object3D } | null } }
const man = (captain = true): Man => {
  const cap = new Object3D()
  cap.userData.rimU = { value: new Vector4() }
  return { alive: true, guard: 0, figure: { root: new Object3D(), anim: captain ? { root: cap } : null } }
}
const rim = (m: Man): Vector4 => (m.figure.anim!.root.userData.rimU as { value: Vector4 }).value

/** The plugin on the game's real classes, and a picture as `Game.updateVisuals` makes it. */
function field(units: (Man | object)[], ctx = { phase: 'play' }) {
  KitRunner.prototype.clear = function () {}
  off = plugin.mount!(ctx as FeatureContext) as () => void
  KitRunner.prototype.clear.call({ host: { units: () => units as Body[] } } as unknown as KitRunner)
  const shadows = new ContactShadows(new Scene())
  const camera = new PerspectiveCamera()
  const sun = { x: 0, y: 1, z: 0 }
  let time = 0
  return {
    ctx,
    /** `edge`: the light the game itself has just put on them. Returns who is seen. */
    picture(dt = 1 / 60, edge = 0): boolean[] {
      time += dt
      shadows.begin(camera, sun, 0)
      return units.filter((u): u is Man => 'figure' in u).map((f) => {
        f.guard = Math.max(0, f.guard - dt)
        if (f.figure.anim) rim(f).set(1, 1, 1, edge)
        // game.ts's own two lines
        if (f.guard > 0 && f.alive) f.figure.root.visible = Math.sin(time * 26) > 0
        else f.figure.root.visible = true
        return f.figure.root.visible
      })
    },
  }
}

describe('the light', () => {
  const run = (from: number, dt: number): number[] => {
    const s = new Safe()
    const seen: number[] = []
    for (let left = from; left > 0; left -= dt) seen.push(s.step(left))
    return [...seen, s.step(0)]
  }

  it('comes up softly, stays, and has gone when they can be hit again', () => {
    const k = run(1.8, 1 / 60)
    expect(k[0]).toBe(0)
    expect(k[Math.ceil(LIGHT.rise * 60) + 1]).toBe(1)
    expect(k[Math.floor((1.8 - LIGHT.fade) * 60) - 1]).toBe(1)
    expect(k.at(-2)).toBeLessThan(0.01)
    expect(k.at(-1)).toBe(0)
    // (one swell: it never flickers)
    for (let i = 1; i < k.length; i++) expect(Math.abs(k[i] - k[i - 1])).toBeLessThan(0.26)
    const top = k.indexOf(1)
    for (let i = top + 1; i < k.length; i++) expect(k[i]).toBeLessThanOrEqual(k[i - 1])
  })

  it('shows in the shortest moment the game gives, and is as bright at 30 frames a second', () => {
    expect(Math.max(...run(0.3, 1 / 60))).toBeGreaterThan(0.4)
    expect(Math.max(...run(0.45, 1 / 30))).toBeGreaterThan(0.75)
  })

  it('stands still when the game does, and does not begin anew when time is added', () => {
    const s = new Safe()
    for (let left = 1; left > 0.7; left -= 0.05) s.step(left)
    const k = s.step(0.7)
    expect(s.step(0.7)).toBe(k)
    expect(s.step(1.8)).toBe(k)
  })
})

describe('in the game\'s picture', () => {
  it('is on lines of game.ts that are still there', () => {
    const game = readFileSync('src/game/game.ts', 'utf8')
    const at = (s: string): number => game.indexOf(s)
    const blink = at('if (f.guard > 0 && f.alive) fig.root.visible = Math.sin(time * 26) > 0')
    expect(blink).toBeGreaterThan(0)
    // the edge light is set before it, the boots' shadows are laid after it, and the fighters are gone through after `begin`
    expect(at('this.contact.begin(this.camera')).toBeLessThan(game.lastIndexOf('this.animateCaptain(f, animDt)', blink))
    expect(game.lastIndexOf('this.animateCaptain(f, animDt)', blink)).toBeGreaterThan(0)
    expect(game.indexOf('this.contactFor(f)', blink)).toBeGreaterThan(blink)
  })

  it('without the feature they go out and come back; with it they never do', () => {
    const blinks = (seen: boolean[]): number => seen.filter((v, i) => i > 0 && v !== seen[i - 1]).length
    const watch = (f: ReturnType<typeof field>, m: Man): boolean[] => {
      m.guard = 1.8
      return Array.from({ length: 120 }, () => f.picture()[0])
    }
    const a = man()
    const f = field([a])
    expect(blinks(watch(f, a))).toBe(0)
    expect(a.figure.root.visible).toBe(true)
    off!()
    off = undefined
    f.picture()
    expect(blinks(watch(f, a))).toBeGreaterThan(8)
    // (a plain field again)
    expect(Object.getOwnPropertyDescriptor(a.figure.root, 'visible')).toMatchObject({ writable: true })
  })

  it('lights only who cannot be hit, in a pale light, and leaves a blow\'s flash alone', () => {
    const [safe, open] = [man(), man()]
    const f = field([safe, open])
    safe.guard = 1.8
    for (let i = 0; i < 20; i++) f.picture()
    expect(rim(safe).toArray()).toEqual([...LIGHT.colour, LIGHT.most])
    expect(rim(open).w).toBe(0)
    f.picture(1 / 60, RIM.flash)
    expect(rim(safe).toArray()).toEqual([1, 1, 1, RIM.flash])
    expect(LIGHT.most).toBeLessThan(RIM.flash)
  })

  it('takes whoever is really hidden, fallen or without a body as they are', () => {
    const [gone, plain] = [man(), man(false)]
    const f = field([gone, plain, { id: 1, alive: true }])
    plain.guard = 1
    for (let i = 0; i < 20; i++) expect(f.picture()[1]).toBe(true)
    // (arena-team-modes sends a fighter off the field like this)
    gone.guard = 1
    gone.alive = false
    gone.figure.root.visible = false
    expect(gone.figure.root.visible).toBe(false)
    expect(rim(gone).w).toBe(0)
  })

  it('goes with the fighter to another body, and is out once the fight is decided', () => {
    const [a, b] = [man(), man()]
    const units = [a]
    const f = field(units)
    a.guard = 5
    for (let i = 0; i < 20; i++) f.picture()
    // the same figure, another fighter
    b.figure = a.figure
    units[0] = b
    for (let i = 0; i < 3; i++) f.picture()
    expect(rim(b).w).toBe(0)
    b.guard = 5
    for (let i = 0; i < 20; i++) f.picture()
    expect(rim(b).w).toBe(LIGHT.most)
    f.ctx.phase = 'ending'
    for (let i = 0; i < 9; i++) expect(f.picture()).toEqual([true])
    expect(rim(b).w).toBe(0)
  })

  it('never stops the game\'s picture', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    field([])
    KitRunner.prototype.clear.call({ host: { units: () => [null] } } as unknown as KitRunner)
    const shadows = new ContactShadows(new Scene())
    for (let i = 0; i < 3; i++) shadows.begin(new PerspectiveCamera(), { x: 0, y: 1, z: 0 }, 0)
    expect(said).toHaveBeenCalledTimes(1)
  })

  it('leaves next to nothing behind', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const men = Array.from({ length: 16 }, () => man())
    KitRunner.prototype.clear = function () {}
    ContactShadows.prototype.begin = function () {}
    off = plugin.mount!({ phase: 'play' } as FeatureContext) as () => void
    KitRunner.prototype.clear.call({ host: { units: () => men } } as unknown as KitRunner)
    const work = (n: number): void => {
      for (let i = 0; i < n; i++) {
        ContactShadows.prototype.begin.call(null as never, null as never, null as never, 0)
        for (let j = 0; j < men.length; j++) {
          rim(men[j]).w = 0
          men[j].guard = 1 + (i % 50) / 50
          men[j].figure.root.visible = (i & 4) > 0
        }
      }
    }
    work(20_000)
    let bytes = Infinity
    for (let k = 0; k < 5; k++) {
      gc()
      const from = getHeapStatistics().used_heap_size
      work(2000)
      const left = (getHeapStatistics().used_heap_size - from) / 2000
      if (left >= 0) bytes = Math.min(bytes, left)
    }
    // (sixteen fighters, their stage above included; a tick may have 6,000)
    expect(bytes).toBeLessThan(900)
  })
})
