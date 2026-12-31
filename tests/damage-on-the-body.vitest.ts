// Damage numbers that stay over the fighter they are about (src/features/damage-on-the-body): whose they are, how they go with
// them, what they lean on in the game's own numbers, and that all of it comes back.
import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import plugin from '../src/features/damage-on-the-body/register.ts'
import { NUMBER, beside, heightOver, nearestSpot } from '../src/features/damage-on-the-body/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CombatText } from '../src/game/combat-text.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'

/** As much of a page as the numbers ask for. */
class El {
  style: Record<string, string> = {}
  className = ''
  textContent = ''
  id = ''
  kids: El[] = []
  parentNode: El | null = null
  classList = { add: () => {}, toggle: () => {} }
  get ownerDocument(): unknown { return document }
  appendChild(e: El): void { e.parentNode = this; this.kids.push(e) }
  remove(): void { if (this.parentNode) this.parentNode.kids = this.parentNode.kids.filter((k) => k !== this) }
}
interface Slot { active: boolean; wx: number; wy: number; wz: number; ox: number; amount: number }

const own = { damage: CombatText.prototype.damage, update: CombatText.prototype.update, clear: CombatText.prototype.clear, follow: MotionDrive.prototype.follow }
const dt = 1 / 60

/** A body on the field: as much of its drive as `follow` asks for, driven by the real one. */
class Body {
  x: number
  y = 0
  z: number
  private readonly m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  private readonly drive: MotionDrive
  constructor(x: number, z: number, size = 1) {
    this.x = x
    this.z = z
    this.m[0] = this.m[5] = this.m[10] = size
    this.drive = Object.assign(Object.create(MotionDrive.prototype) as object, {
      place: { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false }, placed: false, size: 1, wished: 0, reset: () => {},
    }) as MotionDrive
  }
  draw(): void {
    this.m[12] = this.x
    this.m[13] = this.y
    this.m[14] = this.z
    this.drive.follow(this.m, dt)
  }
}

/** Bytes a tick: the least of many short rounds after a long run-up, so neither the compiler's garbage nor a collection counts. */
const bytes = (fill: () => void, run: () => void): number => {
  let least = Infinity
  for (let i = 0; i < 6000; i++) {
    if (i % 40 === 0) fill()
    run()
  }
  for (let r = 0; r < 100; r++) {
    fill()
    run()
    const was = process.memoryUsage().heapUsed
    for (let i = 0; i < 40; i++) run()
    const b = (process.memoryUsage().heapUsed - was) / 40
    if (b >= 0) least = Math.min(least, b)
  }
  return least
}

let text: CombatText
let hero: Body
let foe: Body
let off: (() => void) | null = null
const ctx = { player: () => ({ x: hero.x, y: hero.y, z: hero.z, yaw: 0, hp: 80, maxHp: 100 }) } as unknown as FeatureContext
const slots = (): Slot[] => (text as unknown as { slots: Slot[] }).slots.filter((s) => s.active)
const tick = (...bodies: Body[]): void => {
  for (const b of bodies) b.draw()
  text.update(dt)
}
const start = (): void => { off = plugin.mount!(ctx) as () => void }

beforeEach(() => {
  vi.stubGlobal('document', { head: new El(), createElement: () => new El(), getElementById: () => null })
  text = new CombatText(new El() as unknown as HTMLElement, (x, y) => ({ sx: x * 100, sy: -y * 100, visible: true }))
  hero = new Body(0, 0)
  foe = new Body(0, 1.2)
})
afterEach(() => {
  off?.()
  off = null
  vi.unstubAllGlobals()
})

it('stays over a hero who runs on; without the feature it is left behind', () => {
  for (const on of [false, true]) {
    if (on) start()
    text.clear()
    hero.z = 0
    tick(hero, foe)
    text.damage(hero.x, 1.8, hero.z, 12, 'fire', { toPlayer: true })
    for (let i = 0; i < 40; i++) { hero.z += 9.8 * dt; tick(hero, foe) }
    const [s] = slots()
    expect(s.amount).toBe(12)
    expect(Math.abs(s.wz - hero.z)).toBeCloseTo(on ? 0 : (9.8 * 40) / 60, 5)
  }
})

it('goes with the one who was struck, toe to toe, and up with one who is thrown', () => {
  start()
  tick(hero, foe)
  text.damage(foe.x, 1.8, foe.z, 20, 'air')
  text.damage(hero.x, 1.8, hero.z, 5, 'fire', { toPlayer: true })
  for (let i = 0; i < 20; i++) { foe.z += 6 * dt; foe.y += 2 * dt; hero.x -= 4 * dt; tick(hero, foe) }
  const [a, b] = slots()
  expect([a.wx, a.wz]).toEqual([foe.x, foe.z])
  expect(a.wy).toBeCloseTo(foe.y + 1.8, 5)
  expect([b.wx, b.wz]).toEqual([hero.x, hero.z])
})

it("a soldier who is not drawn as a full body keeps the game's own place, also right beside the hero", () => {
  start()
  tick(hero)
  text.damage(0.4, 1.9, 0.2, 7, 'air')
  for (let i = 0; i < 20; i++) { hero.z += 0.1; tick(hero) }
  const [s] = slots()
  expect([s.wx, s.wy, s.wz]).toEqual([0.4, 1.9, 0.2])
})

it('one number after another over one fighter stand side by side, and one that is added to stays where it is', () => {
  start()
  tick(hero, foe)
  text.damage(0, 1.8, 0, 3, 'fire', { toPlayer: true })
  const first = slots()[0].ox
  text.damage(0, 1.8, 0, 4, 'fire', { toPlayer: true })
  expect(slots().map((s) => [s.amount, s.ox])).toEqual([[7, first]])
  text.damage(0, 1.8, 0, 9, 'air', { toPlayer: true })
  text.damage(foe.x, 1.8, foe.z, 9, 'earth')
  tick(hero, foe)
  text.damage(0, 1.8, 0, 2, 'water', { toPlayer: true })
  const [, second, theirs, third] = slots()
  expect(second.ox).toBe(beside(first))
  expect(third.ox).toBe(-second.ox)
  expect(Math.abs(theirs.ox)).toBeLessThanOrEqual(12)
})

it('stays where it was when the body goes from the picture or is put somewhere else', () => {
  start()
  tick(hero, foe)
  text.damage(foe.x, 1.8, foe.z, 20, 'air')
  text.damage(0, 1.8, 0, 20, 'fire', { toPlayer: true })
  tick(hero, foe)
  hero.x = 30
  for (let i = 0; i < 6; i++) tick(hero)
  foe.z = 2
  tick(hero, foe)
  expect(slots().map((s) => [s.wx, s.wz])).toEqual([[0, 1.2], [0, 0]])
})

it('a body that was out of the picture is found again, and one of another size stands where it is seen', () => {
  start()
  const giant = new Body(6, 0, 1.5)
  tick(hero, giant)
  for (let i = 0; i < 700; i++) tick(hero)
  tick(hero, giant)
  text.damage(6, 3.4, 0, 20, 'air')
  giant.x = 7
  tick(hero, giant)
  const [s] = slots()
  expect([s.wx, s.wy]).toEqual([7, NUMBER.high])
})

it('a cleared page and numbers that are switched off hold on to nobody', () => {
  start()
  tick(hero, foe)
  text.damage(0, 1.8, 0, 20, 'fire', { toPlayer: true })
  text.clear()
  text.setEnabled(false)
  text.damage(0, 1.8, 0, 20, 'fire', { toPlayer: true })
  tick(hero, foe)
  expect(slots()).toEqual([])
})

it('rules', () => {
  const spots = [{ x: 0, y: 0, z: 0, seen: 5 }, { x: 0.3, y: 0, z: 0, seen: 5 }, { x: 0.2, y: 0, z: 0, seen: 1 }]
  expect(nearestSpot(spots, 0.2, 0, 0.6, 5)).toBe(spots[1])
  expect(nearestSpot(spots, 0.2, 0, 0.6, 5, spots[1])).toBe(spots[0])
  expect(nearestSpot(spots, 3, 0, 0.6, 5)).toBe(null)
  expect([heightOver(1.8, 0), heightOver(1.8, 1.5), heightOver(2.2, 0), heightOver(9, 0)]).toEqual([1.8, 1.8, 2.2, 2.6])
})

it('makes next to no garbage while numbers are up', () => {
  start()
  const run = (): void => {
    hero.z += 0.01
    tick(hero, foe)
  }
  const fill = (): void => {
    text.clear()
    text.damage(hero.x, 1.8, hero.z, 5, 'fire', { toPlayer: true })
    text.damage(foe.x, 1.8, foe.z, 5, 'air')
  }
  tick(hero, foe)
  const mine = bytes(fill, run)
  off!()
  off = null
  const theirs = bytes(fill, run)
  console.log(`${mine.toFixed(0)} bytes a tick, ${theirs.toFixed(0)} without`)
  expect(mine - theirs).toBeLessThan(120)
})

it('gives everything back', () => {
  start()
  expect(CombatText.prototype.damage).not.toBe(own.damage)
  off!()
  off = null
  expect({ damage: CombatText.prototype.damage, update: CombatText.prototype.update, clear: CombatText.prototype.clear, follow: MotionDrive.prototype.follow }).toEqual(own)
})

it('follows the rules of the house', () => {
  const dir = new URL('../src/features/damage-on-the-body/', import.meta.url)
  expect(plugin.id).toBe('damage-on-the-body')
  for (const f of readdirSync(dir).filter((n) => /\.(ts|md)$/.test(n))) {
    const s = readFileSync(new URL(f, dir), 'utf8')
    expect(s).not.toMatch(/Math\.random|<button|createElement/)
    expect(`${f} ${BANNED.exec(s)?.[0] ?? ''}`).toBe(`${f} `)
  }
})
