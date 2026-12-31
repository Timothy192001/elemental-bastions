// The marks for where a blow came from (src/features/hurt-direction): where they point, how they follow the camera, what they
// lean on in the game's own overlay, and that all of it comes back.
import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import plugin from '../src/features/hurt-direction/register.ts'
import { angleIn, angleNow, headingOf, markAlpha } from '../src/features/hurt-direction/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { HurtOverlay } from '../src/game/hurt-overlay.ts'
import { HURT, arcAngle } from '../src/game/hurt.ts'

/** As much of a page as the overlay and the marks ask for. */
class El {
  style: Record<string, string> = {}
  className = ''
  textContent = ''
  innerHTML = ''
  offsetWidth = 0
  kids: El[] = []
  up: El | null = null
  writes = 0
  private readonly classes = new Set<string>()
  classList = {
    add: (c: string) => void this.classes.add(c),
    remove: (...c: string[]) => c.forEach((x) => this.classes.delete(x)),
    toggle: (c: string, on: boolean) => void (on ? this.classes.add(c) : this.classes.delete(c)),
    contains: (c: string) => this.classes.has(c),
  }
  append(...e: El[]): void {
    for (const k of e) { k.up = this; this.kids.push(k) }
  }
  appendChild(e: El): void { this.append(e) }
  prepend(e: El): void { this.append(e) }
  after(...e: El[]): void { this.up?.append(...e) }
  remove(): void { if (this.up) this.up.kids = this.up.kids.filter((k) => k !== this) }
  closest(): null { return null }
}
const find = (e: El, c: string): El[] => [...(e.className === c ? [e] : []), ...e.kids.flatMap((k) => find(k, c))]

let head: El
let body: El
let overlay: HurtOverlay
let yaw = 0
const camera = new THREE.PerspectiveCamera()
const look = (to: number): void => {
  yaw = to
  camera.position.set(0, 2, 0)
  camera.lookAt(Math.sin(to), 1.4, Math.cos(to))
}
const ctx = {
  camera,
  hook: (name: string) => {
    if (name !== 'camYaw') throw new Error(name)
    return yaw
  },
} as unknown as FeatureContext
let off: (() => void) | null = null
const own = { ...(['hit', 'update', 'clear'] as const).reduce((o, k) => ({ ...o, [k]: HurtOverlay.prototype[k] }), {} as Pick<HurtOverlay, 'hit' | 'update' | 'clear'>) }
const dt = 1 / 60
const marks = () => find(body, 'ebhm-mark')
const seen = () => marks().filter((m) => +(m.style.opacity ?? 0) > 0 && m.style.visibility === 'visible')
const apart = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180)

beforeEach(() => {
  head = new El()
  body = new El()
  vi.stubGlobal('document', {
    head,
    body,
    createElement: () => new El(),
    getElementById: () => null,
    querySelector: (q: string) => (q === '.ebh-arcs' ? (find(body, 'ebh-arcs')[0] ?? null) : null),
  })
  const flash = new El()
  body.append(flash)
  overlay = new HurtOverlay(flash as unknown as HTMLElement, () => {})
  look(0)
  off = plugin.mount!(ctx) as () => void
})
afterEach(() => {
  off?.()
  off = null
  vi.unstubAllGlobals()
})

it('reads the heading of the camera as the game reckons it', () => {
  for (let a = -3; a <= 3; a += 0.37) {
    look(a)
    expect(headingOf(camera.quaternion)).toBeCloseTo(a, 6)
  }
})

it('points at who struck, and goes on doing so while the camera turns', () => {
  for (let from = -3; from < 3.1; from += 0.6) {
    look(0.4)
    const [x, z] = [Math.sin(from), Math.cos(from)]
    overlay.clear()
    overlay.hit(0.3, arcAngle(yaw, x, z), 1)
    for (let i = 0; i < 40; i++) {
      look(yaw + 0.05)
      overlay.update(dt, 1, true)
      expect(seen()).toHaveLength(1)
      // (written in half degrees)
      expect(apart(angleIn(seen()[0].style.transform), arcAngle(yaw, x, z))).toBeLessThan(0.4)
    }
  }
})

it('stands on the side it points to', () => {
  overlay.hit(0.3, 90, 1)
  overlay.update(dt, 1, true)
  expect(seen()[0].style.transform).toMatch(/--ebhm-x\) \* 1\.000\).*--ebhm-y\) \* -?0\.000\).*rotate\(90deg\)/)
})

it('lets a second blow in the same place of the four begin anew', () => {
  for (let i = 0; i < 9; i++) {
    overlay.hit(0.3, i * 40, 1)
    overlay.update(dt, 1, true)
    expect(seen().some((m) => apart(angleIn(m.style.transform), i * 40) < 0.4), `blow ${i}`).toBe(true)
  }
  expect(seen()).toHaveLength(HURT.arc.max)
})

it('tells a heavy blow from a light one', () => {
  overlay.hit(0.3, 0, 1)
  overlay.hit(1.4, 180, 1)
  overlay.update(dt, 1, true)
  expect(marks().map((m) => m.classList.contains('ebhm-heavy'))).toEqual([false, true, false, false])
  expect(markAlpha(0.2, HURT.arc.light)).toBeGreaterThan(0.6)
  expect(markAlpha(0.2, HURT.arc.heavy)).toBe(1)
  expect(markAlpha(0.2, 0.16)).toBeLessThan(0.25)
  expect(markAlpha(0.2, 0)).toBe(0)
})

it('goes when the game’s arc goes, and with a new match', () => {
  overlay.hit(0.3, 20, 1)
  overlay.update(dt, 1, true)
  expect(seen()).toHaveLength(1)
  for (let t = 0; t < HURT.arc.life; t += dt) overlay.update(dt, 1, true)
  expect(seen()).toHaveLength(0)
  overlay.hit(0.3, 20, 1)
  overlay.update(dt, 1, true)
  overlay.clear()
  expect(seen()).toHaveLength(0)
  // a blow without a direction has none
  overlay.hit(0.3, null, 1)
  overlay.update(dt, 1, true)
  expect(seen()).toHaveLength(0)
})

it('follows an arc that something else turns or renews', () => {
  overlay.hit(0.3, 20, 1)
  for (let i = 0; i < 20; i++) overlay.update(dt, 1, true)
  const arc = (overlay as unknown as { arcs: { el: El; t: number; k: number }[] }).arcs[0]
  arc.t = 0.06
  arc.el.style.transform = 'translate(-50%, -50%) rotate(-31.5deg)'
  overlay.update(dt, 1, true)
  expect(apart(angleIn(seen()[0].style.transform), -31.5)).toBeLessThan(0.4)
})

it('writes nothing to the page while no mark shows', () => {
  overlay.update(dt, 1, true)
  for (const m of marks()) m.style = new Proxy({}, { set: () => { throw new Error('written') } })
  for (let i = 0; i < 60; i++) overlay.update(dt, 1, true)
})

it('gives everything back', () => {
  expect(head.kids).toHaveLength(2)
  off!()
  off = null
  expect(head.kids).toHaveLength(1)
  expect(marks()).toHaveLength(0)
  for (const k of ['hit', 'update', 'clear'] as const) expect(HurtOverlay.prototype[k]).toBe(own[k])
})

it('turns angles the short way round and reads them back', () => {
  expect(angleNow(350, 0, Math.PI / 9)).toBeCloseTo(10, 6)
  expect(angleNow(10, Math.PI / 9, 0)).toBeCloseTo(350, 6)
  expect(angleIn('translate(-50%, -50%) rotate(12.5deg)')).toBe(12.5)
  expect(angleIn('')).toBeNaN()
})

it('has no name of another game, and its class prefix to itself', () => {
  const dir = 'src/features/hurt-direction/'
  const files = [...readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && /\.(ts|md)$/.test(f.name)).map((f) => dir + f.name), `${dir}lab/check.cjs`]
  for (const f of files) expect(`${f} ${BANNED.exec(readFileSync(f, 'utf8'))?.[0] ?? ''}`).toBe(`${f} `)
  const others = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|css)$/.test(f) && !f.includes('hurt-direction'))
  expect(others.filter((f) => /\bebhm\b/.test(readFileSync(`src/${f}`, 'utf8')))).toEqual([])
})
