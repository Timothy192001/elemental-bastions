// A base siege's buttons on a phone: smaller, and the five moves away while nothing is in reach. No page needed for the rules;
// the plugin runs on a small stand-in. With real touches in the built game: src/features/siege-compact-hud/lab/check.cjs.
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin from '../src/features/siege-compact-hud/register.ts'
import { CSS, SIZE, TUCKED } from '../src/features/siege-compact-hud/styles.ts'
import { TUCK, Tuck, inReach, type Mark } from '../src/features/siege-compact-hud/tuck.ts'

const at = (z: number, thing = false, r = 0): Mark => ({ x: 0, z, r, thing })
const run = (t: Tuck, seconds: number, reason = false): void => {
  for (let i = 0; i < Math.round(seconds * 60); i++) t.step(1 / 60, reason)
}

describe('what is in reach', () => {
  it('has the moves out before one could meet a foe or a wall', () => {
    expect(inReach([], 0, 0, false)).toBe(false)
    expect(inReach([at(TUCK.foe - 1)], 0, 0, false)).toBe(true)
    expect(inReach([at(TUCK.foe + 1)], 0, 0, false)).toBe(false)
    expect(inReach([at(TUCK.thing + 1, true)], 0, 0, false)).toBe(false)
    expect(inReach([at(TUCK.thing + 1, true, 3)], 0, 0, false), 'to its face, not its middle').toBe(true)
    // (a move goes for a mark 20 m off; hero and foe run at each other at up to 14 m/s together)
    expect(TUCK.thing).toBeGreaterThan(20)
    expect(TUCK.foe - 14 * TUCK.every).toBeGreaterThan(20)
  })

  it('does not come and go with a foe on the line', () => {
    expect(inReach([at(TUCK.foe + 2)], 0, 0, true)).toBe(true)
    expect(inReach([at(TUCK.foe + TUCK.slack + 1)], 0, 0, true)).toBe(false)
  })
})

describe('when they are away', () => {
  it('begins with them out, and puts them away once it is calm', () => {
    const t = new Tuck()
    run(t, TUCK.calm - 0.1)
    expect(t.tucked).toBe(false)
    run(t, 0.2)
    expect(t.tucked).toBe(true)
  })

  it('has them back at once, for as long as there is a reason and a while after', () => {
    const t = new Tuck()
    run(t, 10)
    expect(t.step(1 / 60, true)).toBe(false)
    run(t, 30, true)
    expect(t.tucked).toBe(false)
    run(t, TUCK.calm - 0.1)
    expect(t.tucked).toBe(false)
    run(t, 0.2)
    expect(t.tucked).toBe(true)
  })

  it('brings them out by a tap that does not turn the page as well; the next one does', () => {
    const t = new Tuck()
    expect(t.ask(), 'they are out: the button does what it always did').toBe(false)
    run(t, TUCK.asked + 0.1)
    expect(t.tucked).toBe(true)
    expect(t.ask()).toBe(true)
    expect(t.tucked).toBe(false)
    run(t, 0.1)
    expect(t.ask(), 'a double tap').toBe(true)
    run(t, 0.5)
    expect(t.ask()).toBe(false)
    run(t, TUCK.asked - 0.2)
    expect(t.tucked).toBe(false)
    run(t, 0.4)
    expect(t.tucked).toBe(true)
  })

  it('keeps them while they are used', () => {
    const t = new Tuck()
    for (let i = 0; i < 5; i++) {
      run(t, 3)
      t.used()
    }
    expect(t.tucked).toBe(false)
  })
})

describe('the buttons', () => {
  it('are never smaller than a thumb needs', () => {
    // (62 is the lowest in a duel, 0.96 the smallest it gets)
    expect(62 * 0.96 * SIZE).toBeGreaterThanOrEqual(44)
    expect(Number(/\.ebod-open\{[^}]*height:(\d+)px/.exec(CSS)![1])).toBeGreaterThanOrEqual(44)
  })

  it('are only touched in a siege on a phone, and Punch, Jump, Dodge and Block stay', () => {
    const plain = CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '')
    const selectors = [...plain.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim())
    expect(selectors.length).toBeGreaterThan(8)
    for (const s of selectors) expect(s).toMatch(/^body\.eb-siege\.eb-phone\.ebe-ontouch/)
    const away = selectors.filter((s) => s.includes(TUCKED) && s.includes('.ebe-mv'))
    expect(away).toHaveLength(1)
    expect(away[0]).toContain(':not(.ebe-dodge,.ebe-block)')
  })
})

describe('the plugin', () => {
  afterEach(() => vi.unstubAllGlobals())

  const page = () => {
    const body = new Set<string>()
    const writes: string[] = []
    const label = { now: 'Set 1 of 5' }
    const heard: { down?: (e: unknown) => void } = {}
    /** the fight's buttons are hidden */
    const gone = { now: false }
    const set = {
      getAttribute: () => label.now,
      setAttribute: (_: string, v: string) => void (writes.push(v), (label.now = v)),
    }
    vi.stubGlobal('document', {
      createElement: () => ({ remove() {} }),
      head: { append() {} },
      body: { classList: { toggle: (c: string, on: boolean) => (writes.push(`${c} ${on}`), on ? body.add(c) : body.delete(c)) } },
      querySelector: () => (gone.now ? null : set),
      addEventListener: (_: string, f: (e: unknown) => void) => void (heard.down = f),
      removeEventListener: () => void delete heard.down,
    })
    return { body, writes, label, heard, gone }
  }
  const field = () => {
    const marks: Mark[] = [at(90)]
    const me = { x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }
    let siege: object | null = { o: { player: 'attacker' }, heroTargets: () => marks }
    const ctx = { mode: 'siege', phase: 'play', paused: false, player: () => me, hook: () => siege }
    const step = (seconds: number): void => {
      for (let i = 0; i < Math.round(seconds * 60); i++) plugin.update!(ctx as never, 1 / 60)
    }
    return { marks, me, ctx, step, siege: (s: object | null) => void (siege = s) }
  }
  /** A finger on what matches. */
  const touch = (heard: { down?: (e: unknown) => void }, on: 'set' | 'move'): boolean => {
    let stopped = false
    heard.down!({ target: { closest: (q: string) => (q.includes('ebe-turn') === (on === 'set') ? {} : null) }, preventDefault() {}, stopPropagation: () => void (stopped = true) })
    return stopped
  }

  it('puts them away on the march, has them back for a foe, a hit or a tap, and writes only on a change', () => {
    const { body, writes, label, heard } = page()
    const f = field()
    const off = plugin.mount!(f.ctx as never) as () => void
    f.step(3)
    expect(writes).toEqual([])
    f.step(2)
    expect(body.has(TUCKED)).toBe(true)
    expect(label.now).toBe('Show the five moves')
    const n = writes.length
    f.step(5)
    expect(writes.length).toBe(n)

    f.marks[0].z = 25
    f.step(0.25)
    expect(body.has(TUCKED), 'a foe').toBe(false)
    expect(label.now).toBe('Set 1 of 5')
    f.marks[0].z = 90
    f.step(5)
    expect(body.has(TUCKED)).toBe(true)

    f.me.hp = 80
    f.step(0.25)
    expect(body.has(TUCKED), 'a hit').toBe(false)
    f.step(5)
    expect(body.has(TUCKED)).toBe(true)

    expect(touch(heard, 'set'), 'the page is not turned').toBe(true)
    expect(body.has(TUCKED), 'a tap').toBe(false)
    f.step(0.5)
    expect(touch(heard, 'set')).toBe(false)
    f.step(7)
    expect(touch(heard, 'move'), 'a move is never held back').toBe(false)
    f.step(7)
    expect(body.has(TUCKED), 'used').toBe(false)
    off()
    expect(heard.down).toBeUndefined()
  })

  it('leaves nothing behind when the siege is over', () => {
    const { body, label, heard, gone } = page()
    const f = field()
    const off = plugin.mount!(f.ctx as never) as () => void
    f.step(5)
    expect(body.has(TUCKED)).toBe(true)
    gone.now = true
    f.ctx.mode = 'menu'
    f.step(1 / 60)
    expect(body.has(TUCKED)).toBe(false)
    expect(label.now).toBe('Set 1 of 5')
    expect(touch(heard, 'set'), 'a duel\'s Set button is its own').toBe(false)
    // (Bastion Siege has the same mode and no such match)
    f.ctx.mode = 'siege'
    f.siege(null)
    f.step(10)
    expect(body.has(TUCKED)).toBe(false)
    off()
  })
})
