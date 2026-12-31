// A fallen hero of a base siege is told so (src/features/siege-fallen-word): the seconds against the match's clock, what is on the
// page and when, that orders go through meanwhile, and that everything is given back.
import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import plugin from '../src/features/siege-fallen-word/register.ts'
import { BACK, Fall, RING } from '../src/features/siege-fallen-word/rules.ts'
import { CSS, DOWN } from '../src/features/siege-fallen-word/styles.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MODES } from '../src/game/modes.ts'

const DELAY = MODES.siege.respawnDelay
const FRAME = 1 / 60

/** As much of a page as the line asks for. */
let writes = 0
class El {
  kids: El[] = []
  parent: El | null = null
  dataset: Record<string, string> = {}
  attributes = new Map<string, string>()
  className = ''
  id = ''
  innerHTML = ''
  private text = ''
  private readonly classes = new Set<string>()
  classList = {
    toggle: (c: string, on: boolean) => { writes++; if (on) this.classes.add(c); else this.classes.delete(c) },
    contains: (c: string) => this.classes.has(c),
  }
  private readonly arc: El | null
  constructor(arc = true) { this.arc = arc ? new El(false) : null }
  get textContent(): string { return this.text + this.kids.map((k) => k.textContent).join(' ') }
  set textContent(t: string) { writes++; this.text = t }
  setAttribute(k: string, v: string): void { writes++; this.attributes.set(k, v) }
  toggleAttribute(k: string, on: boolean): void { if (on) this.attributes.set(k, ''); else this.attributes.delete(k) }
  querySelector(): El | null { return this.arc }
  append(...e: El[]): void { for (const k of e) { k.remove(); k.parent = this; this.kids.push(k) } }
  remove(): void { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null }
}
let head: El
let body: El
let off: (() => void) | null = null
let match: { t: number; hero: { up: boolean } | null; result: unknown } | null
const at = { mode: 'siege', phase: 'play' }
const ctx = {
  get mode() { return at.mode },
  get phase() { return at.phase },
  hook: (name: string) => {
    if (name !== 'siegeMatch') throw new Error(name)
    return match
  },
} as unknown as FeatureContext
const line = (): El | undefined => body.kids.find((k) => k.className === 'ebyf')
const run = (s: number, step = FRAME): void => {
  for (let i = Math.round(s / step); i > 0; i--) {
    match!.t += step
    plugin.update!(ctx, step)
  }
}

beforeEach(() => {
  head = new El()
  body = new El()
  vi.stubGlobal('document', { head, body, createElement: () => new El() })
  Object.assign(at, { mode: 'siege', phase: 'play' })
  match = { t: 30, hero: { up: true }, result: null }
  off = plugin.mount!(ctx) as () => void
})
afterEach(() => {
  off?.()
  off = null
  vi.unstubAllGlobals()
})

it('is a feature, and gives everything back', () => {
  expect(plugin.id).toBe('siege-fallen-word')
  expect(plugin.label).toBeTruthy()
  run(0.1)
  match!.hero!.up = false
  run(0.1)
  expect(line()).toBeTruthy()
  off!()
  off = null
  expect(head.kids).toHaveLength(0)
  expect(body.kids).toHaveLength(0)
  expect(body.classList.contains(DOWN)).toBe(false)
})

it.each([1 / 60, 1 / 30, 0.1])('counts the seconds the game takes, at a frame of %f s', (step) => {
  const f = new Fall(DELAY)
  f.step(10, true)
  expect(f.told).toBeNull()
  let last = Infinity
  for (let t = 0; t < DELAY; t += step) {
    f.step(10 + t, false)
    expect(f.told).toBe('down')
    // (never less than what is left, and less than a second more)
    expect(f.left).toBeGreaterThanOrEqual(DELAY - t - 1e-6)
    expect(f.left).toBeLessThan(DELAY - t + 1 + 1e-6)
    expect(f.left).toBeLessThanOrEqual(last)
    expect(f.ring).toBeGreaterThan(0)
    expect(f.ring).toBeLessThanOrEqual(RING)
    last = f.left
  }
  expect(last).toBe(1)
  // (should the game ever take longer, it does not go below nothing)
  f.step(10 + DELAY + 5, false)
  expect([f.left, f.ring]).toEqual([0, 0])
  f.step(20, true)
  expect(f.told).toBe('back')
  f.step(20 + BACK + 0.01, true)
  expect(f.told).toBeNull()
})

it('says so in the frame of the fall, and goes by itself after the return', () => {
  run(1)
  expect(line()).toBeUndefined()
  match!.hero!.up = false
  run(FRAME)
  expect(line()!.textContent).toMatch(/5.*You are down.*Your squads fight on/)
  expect(body.classList.contains(DOWN)).toBe(true)
  run(DELAY - 0.5)
  expect(line()!.textContent).toMatch(/1.*You are down/)
  match!.hero!.up = true
  run(FRAME)
  expect(line()!.dataset.told).toBe('back')
  expect(line()!.textContent).toContain('Back in the fight')
  expect(body.classList.contains(DOWN)).toBe(false)
  run(BACK + 0.1)
  expect(line()).toBeUndefined()
  // and all of it once more
  match!.hero!.up = false
  run(FRAME)
  expect(line()!.textContent).toMatch(/5.*You are down/)
})

it('stands still while the match does, and leaves the page alone while there is nothing to tell', () => {
  run(1)
  writes = 0
  run(10)
  expect(writes).toBe(0)
  match!.hero!.up = false
  run(1)
  const said = line()!.textContent
  writes = 0
  for (let i = 0; i < 300; i++) plugin.update!(ctx, FRAME) // (paused: the match's clock rests)
  expect(writes).toBe(0)
  expect(line()!.textContent).toBe(said)
  run(DELAY - 1.1)
  expect(writes).toBeLessThanOrEqual(RING + 5)
})

it.each([
  ['the siege is decided', () => { match!.result = {} }],
  ['the end begins', () => { at.phase = 'ending' }],
  ['it is left for the menu', () => { at.mode = 'menu' }],
  ['there is no base siege any more', () => { match = null }],
] as const)('goes when %s', (_, end) => {
  run(0.1)
  match!.hero!.up = false
  run(0.5)
  expect(line()).toBeTruthy()
  end()
  plugin.update!(ctx, FRAME)
  expect(line()).toBeUndefined()
  expect(body.classList.contains(DOWN)).toBe(false)
})

it('begins anew with a rematch', () => {
  match!.hero!.up = false
  run(2)
  match = { t: 0, hero: null, result: null }
  plugin.update!(ctx, FRAME)
  expect(line()).toBeUndefined()
  match.hero = { up: false }
  run(FRAME)
  expect(line()!.textContent).toMatch(/5.*You are down/)
})

it('is right that squads take orders while the hero is down, and that the match keeps the clock it reads', () => {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  m.begin()
  m.hero = { x: 0, z: -100, yaw: 0, up: false }
  const t = m.t
  for (let i = 0; i < 60; i++) m.step(FRAME)
  expect(m.t - t).toBeCloseTo(1, 5)
  expect(m.result).toBeNull()
  expect(m.command({ command: 'attack-wall' } as Parameters<SiegeMatch['command']>[0]).ok).toBe(true)
})

it('takes no taps, adds no button, and keeps the stick and Orders lit', () => {
  expect(CSS).toMatch(/\.ebyf\{[^}]*pointer-events:none/)
  expect(CSS).not.toMatch(/#stick|ebod-open/)
  // (what it leans on in the game's page)
  expect(readFileSync('src/game/combat-text.ts', 'utf8')).toContain('ebc-feed')
  expect(readFileSync('src/game/bending-hud.ts', 'utf8')).toContain("'ebe-touch'")
  for (const id of ['btn-attack', 'btn-jump', 'hint']) expect(readFileSync('index.html', 'utf8')).toContain(`id="${id}"`)
})

it('uses names of our own', () => {
  const dir = 'src/features/siege-fallen-word/'
  for (const f of readdirSync(dir, { recursive: true }) as string[]) if (/\.(ts|md|cjs)$/.test(f)) expect(readFileSync(dir + f, 'utf8'), f).not.toMatch(BANNED)
})
