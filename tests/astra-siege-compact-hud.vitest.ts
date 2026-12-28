// The compact siege HUD: its rules, its style sheet (every rule waits for a siege, nothing under a finger's size), and the
// controller on a small stand-in page: the dot follows the order, the button steps back and comes forward, the combat
// buttons are drawn smaller and given back, nothing is left behind, and a frame leaves next to nothing for the collector.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import { Compact, type Looks } from '../src/features/astra-siege-compact-hud/compact.ts'
import {
  COMPACT, ORDER_IDS, ORDER_TINT, PAD_REACH, SMALLEST_PAD, TILE_AT, fitOf, newIdle, padUnit, restArea, sceneOf, standingOf,
  stepIdle, touchIdle, unitOf,
} from '../src/features/astra-siege-compact-hud/rules.ts'
import { CSS } from '../src/features/astra-siege-compact-hud/styles.ts'

const FOLDER = 'src/features/astra-siege-compact-hud'

// ---- rules ----

describe('rules', () => {
  it('knows a base siege, and which side the player is on', () => {
    expect(sceneOf('siege', 'play', true, 'attacker')).toBe('attack')
    expect(sceneOf('siege', 'intro', true, 'defender')).toBe('defend')
    expect(sceneOf('siege', 'play', false, 'attacker'), 'the siege HUD hidden (a scene, results)').toBe('none')
    expect(sceneOf('siege', 'ended', true, 'attacker')).toBe('none')
    expect(sceneOf('siege', 'menu', true, 'attacker')).toBe('none')
    for (const mode of ['city', 'base', 'duel', 'conquest', 'menu']) expect(sceneOf(mode, 'play', true, 'attacker')).toBe('none')
  })

  it('tells a phone held either way from a wider screen', () => {
    expect(fitOf(844, 390, true)).toBe('wide')
    expect(fitOf(390, 844, true)).toBe('tall')
    expect(fitOf(1280, 800, false)).toBe('desk')
    expect(fitOf(1280, 800, true), 'a finger on a big screen is still a finger').toBe('wide')
  })

  it('reads the order that stands from the lit tile, an order before the walls toggle', () => {
    const lit = (...ids: string[]) => (i: number) => ids.includes(ORDER_IDS[i])
    expect(standingOf(lit())).toBe('')
    expect(standingOf(lit('flank'))).toBe('flank')
    expect(standingOf(lit('guns', 'hold'))).toBe('hold')
    expect(standingOf(lit('guns'))).toBe('guns')
    expect(standingOf(lit('retreat'))).toBe('retreat')
    expect(ORDER_IDS[ORDER_IDS.length - 1]).toBe('guns')
    for (const id of ORDER_IDS) expect(ORDER_TINT[id]).toMatch(/^#[0-9a-f]{6}$/)
    expect(TILE_AT).toHaveLength(ORDER_IDS.length)
  })

  it('steps back after a quiet while, never while something is open, and comes forward on a touch', () => {
    const s = newIdle()
    let changed = 0
    for (let t = 0; t < COMPACT.idle - 0.1; t += 0.05) changed += Number(stepIdle(s, 0.05, false))
    expect(s.faded).toBe(false)
    for (let t = 0; t < 0.3; t += 0.05) changed += Number(stepIdle(s, 0.05, false))
    expect(s.faded).toBe(true)
    expect(changed).toBe(1)
    expect(stepIdle(s, 0.05, true), 'the drawer opened').toBe(true)
    expect(s.faded).toBe(false)
    for (let t = 0; t < 10; t += 0.05) stepIdle(s, 0.05, true)
    expect(s.faded).toBe(false)
    for (let t = 0; t < 5; t += 0.05) stepIdle(s, 0.05, false)
    expect(touchIdle(s)).toBe(true)
    expect(touchIdle(s)).toBe(false)
    expect(s.quiet).toBe(0)
  })

  it('draws the combat buttons smaller, never so small a thumb misses, never bigger', () => {
    expect(padUnit(0)).toBe(0)
    expect(padUnit(Number.NaN)).toBe(0)
    for (const u of [0.96, 1, 1.1, 1.25]) {
      const p = padUnit(u)
      expect(p).toBeLessThan(u)
      expect(p * SMALLEST_PAD, `at ${u}`).toBeGreaterThanOrEqual(COMPACT.padLeast - 1e-9)
      expect(p * SMALLEST_PAD).toBeGreaterThanOrEqual(COMPACT.touch)
    }
    expect(padUnit(1)).toBeCloseTo(COMPACT.pad, 3)
    expect(padUnit(0.5), 'a unit already under the floor is left as it is').toBe(0.5)
    expect(unitOf('1.000px')).toBe(1)
    expect(unitOf('')).toBe(0)
    expect(unitOf('junk')).toBe(0)
  })

  it('uses the phone pad numbers the game has', () => {
    // (read from the game's input module, found by what it holds)
    const dir = 'src/game'
    const file = readdirSync(dir).filter((f) => f.endsWith('-input.ts')).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).find((t) => t.includes('export const PHONE_PAD'))!
    expect(file).toBeTruthy()
    const reach = /PHONE_REACH = \{ x: (\d+), y: (\d+) \}/.exec(file)!
    expect([Number(reach[1]), Number(reach[2])]).toEqual([PAD_REACH.x, PAD_REACH.y])
    const pad = file.slice(file.indexOf('export const PHONE_PAD'), file.indexOf('export const PHONE_REACH'))
    const heights = [...pad.matchAll(/ h: (\d+)/g)].map((m) => Number(m[1]))
    // (Break Free, the widest, is only there while held)
    expect(Math.min(...heights)).toBe(SMALLEST_PAD)
  })

  it('takes well over a third of the siege controls off the field on a phone', () => {
    for (const [fit, u] of [['wide', 1], ['tall', 0.96]] as const) {
      const { before, after } = restArea(fit, u)
      expect(after / before, fit).toBeLessThan(0.75)
    }
    const desk = restArea('desk', 0)
    expect(desk.after / desk.before, 'the Orders button alone on a computer').toBeLessThan(0.45)
  })
})

// ---- the style sheet ----

describe('style sheet', () => {
  /** The selector of every rule, at-rules opened up, keyframes left out. */
  function rules(css: string): string[] {
    const flat = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '').replace(/@media[^{]*\{/g, '')
    return [...flat.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter(Boolean)
  }
  /** A selector list cut at its own commas, not at those inside :is() or :not(). */
  function split(list: string): string[] {
    const out: string[] = []
    let depth = 0
    let from = 0
    for (let i = 0; i < list.length; i++) {
      const c = list[i]
      if (c === '(') depth++
      else if (c === ')') depth--
      else if (c === ',' && depth === 0) {
        out.push(list.slice(from, i).trim())
        from = i + 1
      }
    }
    out.push(list.slice(from).trim())
    return out
  }

  it('changes nothing outside a base siege', () => {
    const all = rules(CSS).flatMap(split)
    expect(all.length).toBeGreaterThan(40)
    for (const s of all) expect(s, s).toMatch(/^body\.ebsc-on[.\s]/)
  })

  it('leaves nothing that can be pressed under a finger’s size', () => {
    const C = COMPACT
    for (const n of [C.chip.phone, C.chip.desk, C.tile.phone, C.tile.desk, C.card.h, C.lane.w, C.lane.h, C.laneDefend.h, C.trap.w, C.trap.h, C.stance.h, C.wheelOpener.w, C.wheelOpener.h]) {
      expect(n).toBeGreaterThanOrEqual(C.touch)
    }
    // every size given to a button of the siege (not its picture, dot, ring or words) is a finger's at least
    const flat = CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '').replace(/@media[^{]*\{/g, '')
    let looked = 0
    for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const pressed = /\.(ebod-open|ebod-tile|ebho-order|ebho-more|ebrh-tile|ebod-chip|ebsg-order|ebsg-lane|ebsg-trap|ebsg-stance)(\[[^\]]*\])?(:active)?\s*(,|$)/.test(m[1].trim())
      // (its picture, dot, ring and words are not what a finger meets)
      if (!pressed || /\ssvg|::|>(small|span|b)\b/.test(m[1])) continue
      for (const d of m[2].matchAll(/(?:^|;)\s*((?:min-)?(?:height|width)):(\d+)px/g)) {
        looked++
        expect(Number(d[2]), `${m[1].trim()} ${d[1]}`).toBeGreaterThanOrEqual(C.touch)
      }
    }
    expect(looked).toBeGreaterThan(10)
    expect(CSS).toContain(`width:${C.chip.phone}px;height:${C.chip.phone}px`)
  })

  it('gives every order its own dot, and moves nothing with Reduce motion', () => {
    for (const id of ORDER_IDS) expect(CSS).toContain(`[data-ebsc-order=${id}]{--ebsc-tint:${ORDER_TINT[id]}}`)
    expect(CSS).toContain('@media (prefers-reduced-motion:reduce)')
    expect(CSS).toContain('body.ebsc-on.ebsc-calm')
    expect(CSS).toContain('body.ebsc-on.ebsc-lean')
  })

  it('keeps the words of the Orders button for screen readers', () => {
    expect(CSS).toMatch(/\.ebod-open>span\{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset\(50%\)/)
    expect(CSS).not.toMatch(/\.ebod-open(\[[^\]]*\])?\{[^}]*display:none/)
  })
})

// ---- house rules ----

describe('house rules', () => {
  const files = readdirSync(FOLDER, { recursive: true }).map(String).filter((f) => /\.(ts|md)$/.test(f))
  it('never uses the words the project keeps out', () => {
    const banned = ['ava' + 'tar', 'be' + 'nd']
    for (const f of [...files.map((x) => `${FOLDER}/${x}`), 'tests/astra-siege-compact-hud.vitest.ts']) {
      const text = readFileSync(f, 'utf8').toLowerCase()
      for (const w of banned) expect(text.includes(w), `${f}: ${w}`).toBe(false)
      expect(f.toLowerCase().includes('be' + 'nd')).toBe(false)
    }
  })

  it('adds no button to the page and is a plugin of its own', async () => {
    for (const f of files.filter((x) => x.endsWith('.ts'))) {
      const text = readFileSync(`${FOLDER}/${f}`, 'utf8')
      expect(text, f).not.toMatch(/createElement\(\s*['"](button|a|input)['"]/)
      expect(text, f).not.toMatch(/<button/)
      expect(text, f).not.toMatch(/from '\.\.\/\.\.\/game\/game\.ts'/)
    }
    const plugin = (await import('../src/features/astra-siege-compact-hud/register.ts')).default
    expect(plugin.id).toBe('astra-siege-compact-hud')
    expect(plugin.label).toBeTruthy()
    expect(typeof plugin.mount).toBe('function')
    expect(typeof plugin.update).toBe('function')
  })
})

// ---- a small stand-in page ----

type Listener = (e: unknown) => void

class FakeStyle {
  readonly props = new Map<string, string>()
  getPropertyValue(n: string): string {
    return this.props.get(n) ?? ''
  }
  setProperty(n: string, v: string): void {
    this.props.set(n, v)
  }
  removeProperty(n: string): string {
    const v = this.props.get(n) ?? ''
    this.props.delete(n)
    return v
  }
}

class FakeClassList {
  readonly set = new Set<string>()
  writes = 0
  contains(c: string): boolean {
    return this.set.has(c)
  }
  add(c: string): void {
    this.writes++
    this.set.add(c)
  }
  remove(c: string): void {
    this.writes++
    this.set.delete(c)
  }
  toggle(c: string, on = !this.set.has(c)): boolean {
    this.writes++
    if (on) this.set.add(c)
    else this.set.delete(c)
    return on
  }
}

const observers = new Set<FakeObserver>()

interface Parsed {
  cls: string[]
  attr: [string, string][]
}
const parsedSel = new Map<string, Parsed[]>()
function parsed(sel: string): Parsed[] {
  let p = parsedSel.get(sel)
  if (!p) {
    p = sel.split(',').map((one) => ({
      cls: [...one.matchAll(/\.([\w-]+)/g)].map((m) => m[1]),
      attr: [...one.matchAll(/\[([\w-]+)="?([^"\]]*)"?\]/g)].map((m) => [m[1], m[2]] as [string, string]),
    }))
    parsedSel.set(sel, p)
  }
  return p
}

class FakeEl {
  readonly classList = new FakeClassList()
  readonly style = new FakeStyle()
  readonly attrs = new Map<string, string>()
  readonly kids: FakeEl[] = []
  parent: FakeEl | null = null
  hidden = false
  attrWrites = 0
  constructor(readonly tag: string, cls = '', readonly id = '') {
    for (const c of cls.split(' ').filter(Boolean)) this.classList.set.add(c)
  }
  get isConnected(): boolean {
    let e: FakeEl | null = this
    while (e.parent) e = e.parent
    return e.tag === 'html'
  }
  append(...k: FakeEl[]): this {
    for (const c of k) {
      c.parent = this
      this.kids.push(c)
    }
    return this
  }
  remove(): void {
    if (!this.parent) return
    this.parent.kids.splice(this.parent.kids.indexOf(this), 1)
    this.parent = null
  }
  contains(o: FakeEl): boolean {
    for (let e: FakeEl | null = o; e; e = e.parent) if (e === this) return true
    return false
  }
  getAttribute(n: string): string | null {
    return this.attrs.get(n) ?? null
  }
  hasAttribute(n: string): boolean {
    return this.attrs.has(n)
  }
  setAttribute(n: string, v: string): void {
    this.attrWrites++
    const old = this.attrs.get(n) ?? null
    this.attrs.set(n, v)
    for (const o of observers) o.note(this, n, old)
  }
  removeAttribute(n: string): void {
    this.attrWrites++
    this.attrs.delete(n)
  }
  /** `.a.b`, `[x="y"]`, `.a[x="y"]`, lists with commas (each read once, so a search makes no garbage of its own) */
  matches(sel: string): boolean {
    const any = parsed(sel)
    for (let i = 0; i < any.length; i++) {
      const one = any[i]
      let ok = true
      for (let k = 0; k < one.cls.length && ok; k++) ok = this.classList.contains(one.cls[k])
      for (let k = 0; k < one.attr.length && ok; k++) ok = this.attrs.get(one.attr[k][0]) === one.attr[k][1]
      if (ok) return true
    }
    return false
  }
  querySelector<T>(sel: string): T | null {
    for (let i = 0; i < this.kids.length; i++) {
      const k = this.kids[i]
      if (k.matches(sel)) return k as unknown as T
      const deep = k.querySelector<T>(sel)
      if (deep) return deep
    }
    return null
  }
}

class FakeObserver {
  private on: FakeEl | null = null
  private filter: string[] = []
  constructor(private readonly told: () => void) {}
  observe(on: FakeEl, o: { attributeFilter?: string[] }): void {
    this.on = on
    this.filter = o.attributeFilter ?? []
    observers.add(this)
  }
  disconnect(): void {
    observers.delete(this)
    this.on = null
  }
  note(target: FakeEl, name: string, old: string | null): void {
    if (this.on?.contains(target) && this.filter.includes(name) && old !== target.attrs.get(name)) this.told()
  }
}

function page() {
  const html = new FakeEl('html')
  const body = new FakeEl('body')
  html.append(body)
  const listeners = new Map<string, Listener[]>()
  const touch = new FakeEl('div', '', 'touch')
  const hud = new FakeEl('div', 'ebsg-root')
  const left = new FakeEl('div', 'ebsg-left')
  const drawer = new FakeEl('div', 'ebod ebod-siege')
  const opener = new FakeEl('button', 'ebod-open')
  opener.setAttribute('aria-expanded', 'false')
  const tiles = ['charge', 'hold', 'flank', 'rally'].map((id) => {
    const t = new FakeEl('button', 'ebod-tile')
    t.setAttribute('data-id', id)
    t.setAttribute('aria-pressed', 'false')
    return t
  })
  const wheel = new FakeEl('div', 'ebsg-wheel')
  wheel.hidden = true
  drawer.append(opener, ...tiles)
  left.append(drawer)
  hud.append(left, wheel)
  body.append(touch, hud)
  body.style.setProperty('--ebe-u', '1.000px')
  const doc = {
    body,
    querySelector: <T>(s: string) => html.querySelector<T>(s),
    getElementById: (id: string) => (id === 'touch' && touch.isConnected ? touch : null),
    addEventListener: (t: string, f: Listener) => listeners.set(t, [...(listeners.get(t) ?? []), f]),
    removeEventListener: (t: string, f: Listener) => listeners.set(t, (listeners.get(t) ?? []).filter((x) => x !== f)),
  }
  const fire = (t: string): void => {
    for (const f of listeners.get(t) ?? []) f({ type: t })
  }
  const press = (id: string): void => {
    for (const t of tiles) t.setAttribute('aria-pressed', String(t.getAttribute('data-id') === id))
  }
  return { html, body, touch, hud, drawer, opener, tiles, wheel, doc, listeners, fire, press }
}

const looks: Looks = { reduceMotion: false, quality: 'medium' }
const G = globalThis as { MutationObserver?: unknown }
const hadObserver = G.MutationObserver
afterEach(() => {
  G.MutationObserver = hadObserver
  observers.clear()
  looks.reduceMotion = false
  looks.quality = 'medium'
})

function setup() {
  G.MutationObserver = FakeObserver
  const p = page()
  const c = new Compact(p.doc as unknown as Document, () => looks)
  const tick = (dt = 1 / 60, mode = 'siege', phase = 'play'): void => c.update(mode, phase, dt)
  const run = (s: number, mode = 'siege', phase = 'play'): void => {
    for (let t = 0; t < s; t += 1 / 60) tick(1 / 60, mode, phase)
  }
  return { ...p, c, tick, run }
}

describe('on the page', () => {
  it('marks the page only while a base siege is played, and the side', () => {
    const s = setup()
    s.run(0.5, 'city')
    expect(s.body.classList.set.size).toBe(0)
    s.run(0.5, 'siege', 'menu')
    expect(s.body.classList.contains('ebsc-on')).toBe(false)
    s.run(0.5)
    expect(s.body.classList.contains('ebsc-on')).toBe(true)
    expect(s.body.classList.contains('ebsc-defend')).toBe(false)
    expect(s.c.scene).toBe('attack')
    // the siege's HUD hidden (its results): the page as it was
    s.hud.hidden = true
    s.run(0.5)
    expect(s.body.classList.set.size).toBe(0)
    s.hud.hidden = false
    s.hud.setAttribute('data-side', 'defend')
    s.run(0.5)
    expect(s.c.scene).toBe('defend')
    expect(s.body.classList.contains('ebsc-defend')).toBe(true)
    s.c.dispose()
    expect(s.body.classList.set.size).toBe(0)
    expect([...s.listeners.values()].flat()).toHaveLength(0)
  })

  it('the dot follows the order that stands, and a new one rings once', () => {
    const s = setup()
    s.press('hold')
    s.run(0.5)
    expect(s.drawer.getAttribute('data-ebsc-order'), 'what stood when it was first seen').toBe('hold')
    expect(s.drawer.classList.contains('ebsc-new'), 'no ring for that').toBe(false)
    expect(s.opener.getAttribute('title')).toBe('Orders (O)')
    s.press('charge')
    expect(s.drawer.getAttribute('data-ebsc-order')).toBe('charge')
    expect(s.drawer.classList.contains('ebsc-new')).toBe(true)
    s.run(COMPACT.ring + 0.05)
    expect(s.drawer.classList.contains('ebsc-new')).toBe(false)
    s.press('none')
    expect(s.drawer.hasAttribute('data-ebsc-order')).toBe(false)
    // the tray's own orders, come later than the drawer
    const retreat = new FakeEl('button', 'ebod-tile ebho-order')
    retreat.setAttribute('data-order', 'retreat')
    s.drawer.append(retreat)
    s.run(0.5)
    retreat.setAttribute('aria-pressed', 'true')
    expect(s.drawer.getAttribute('data-ebsc-order')).toBe('retreat')
    // with Reduce motion no ring
    looks.reduceMotion = true
    s.run(COMPACT.ring + 0.1)
    expect(s.body.classList.contains('ebsc-calm')).toBe(true)
    retreat.setAttribute('aria-pressed', 'false')
    s.press('flank')
    expect(s.drawer.getAttribute('data-ebsc-order')).toBe('flank')
    expect(s.drawer.classList.contains('ebsc-new')).toBe(false)
  })

  it('steps back when quiet, and never while the drawer, the squads or the wheel are open', () => {
    const s = setup()
    s.run(COMPACT.idle + 0.6)
    expect(s.body.classList.contains('ebsc-idle')).toBe(true)
    s.fire('pointerdown')
    expect(s.body.classList.contains('ebsc-idle')).toBe(false)
    s.run(COMPACT.idle + 0.6)
    s.fire('keydown')
    expect(s.body.classList.contains('ebsc-idle')).toBe(false)
    s.opener.setAttribute('aria-expanded', 'true')
    s.run(COMPACT.idle * 2)
    expect(s.body.classList.contains('ebsc-idle')).toBe(false)
    s.opener.setAttribute('aria-expanded', 'false')
    s.hud.classList.add('ebod-full')
    s.run(COMPACT.idle * 2)
    expect(s.body.classList.contains('ebsc-idle')).toBe(false)
    s.hud.classList.remove('ebod-full')
    s.wheel.hidden = false
    s.run(COMPACT.idle * 2)
    expect(s.body.classList.contains('ebsc-idle')).toBe(false)
    s.wheel.hidden = true
    s.run(COMPACT.idle + 0.6)
    expect(s.body.classList.contains('ebsc-idle')).toBe(true)
  })

  it('draws the combat buttons smaller in a siege, follows the game’s size, and gives it back', () => {
    const s = setup()
    s.run(0.5)
    expect(s.touch.style.getPropertyValue('--ebe-u')).toBe(`${padUnit(1).toFixed(3)}px`)
    // a turned phone: the game writes its unit anew
    s.body.style.setProperty('--ebe-u', '0.960px')
    s.run(0.5)
    expect(s.touch.style.getPropertyValue('--ebe-u')).toBe(`${padUnit(0.96).toFixed(3)}px`)
    // no touch screen: nothing written
    s.body.style.removeProperty('--ebe-u')
    s.run(0.5)
    expect(s.touch.style.props.has('--ebe-u')).toBe(false)
    s.body.style.setProperty('--ebe-u', '1.100px')
    s.run(0.5)
    expect(s.touch.style.props.has('--ebe-u')).toBe(true)
    looks.quality = 'low'
    s.run(0.5)
    expect(s.body.classList.contains('ebsc-lean')).toBe(true)
    // out of the siege: all as it was
    s.run(0.1, 'city')
    expect(s.touch.style.props.has('--ebe-u')).toBe(false)
    expect(s.body.classList.set.size).toBe(0)
    expect(s.drawer.hasAttribute('data-ebsc-order')).toBe(false)
    expect(s.opener.hasAttribute('title')).toBe(false)
    expect(observers.size).toBe(0)
  })

  it('a new siege, a new drawer: it lets go of the old one', () => {
    const s = setup()
    s.press('rally')
    s.run(0.5)
    expect(observers.size).toBe(1)
    s.drawer.remove()
    const next = new FakeEl('div', 'ebod ebod-siege')
    const opener = new FakeEl('button', 'ebod-open')
    next.append(opener)
    s.hud.kids[0].append(next)
    s.run(0.5)
    expect(observers.size).toBe(1)
    expect(s.drawer.hasAttribute('data-ebsc-order')).toBe(false)
    expect(opener.getAttribute('title')).toBe('Orders (O)')
  })

  it('writes nothing to the page while nothing changes', () => {
    const s = setup()
    s.press('hold')
    s.run(1)
    const classes = s.body.classList.writes + s.drawer.classList.writes
    const attrs = s.drawer.attrWrites + s.opener.attrWrites
    const unit = s.touch.style.getPropertyValue('--ebe-u')
    s.run(COMPACT.idle - 1.2)
    expect(s.body.classList.writes + s.drawer.classList.writes).toBe(classes)
    expect(s.drawer.attrWrites + s.opener.attrWrites).toBe(attrs)
    expect(s.touch.style.getPropertyValue('--ebe-u')).toBe(unit)
  })

  it('a frame leaves next to nothing behind', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const s = setup()
    s.press('flank')
    s.run(2)
    const measure = (): number => {
      gc()
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 3000; i++) s.tick(1 / 60)
      return (process.memoryUsage().heapUsed - from) / 3000
    }
    measure()
    // (the stand-in page's own searches are in it)
    const bytes = Math.min(measure(), measure(), measure())
    console.info(`compact siege HUD: ${bytes.toFixed(0)} bytes a frame`)
    expect(bytes).toBeLessThan(2000)
  })
})
