// The raid's buttons on a phone: all in the right thumb's corner, none over another or the hero, none too small. The numbers
// and the stylesheet made of them; in the built game with real touches: src/features/raid-compact-hud/lab/check.cjs.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { COLUMN, CSS, GUN, LEAST, ON, SLOTS, boxOf, type Box, type Slot } from '../src/features/raid-compact-hud/layout.ts'
import plugin from '../src/features/raid-compact-hud/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

/** width, height, notch, home bar */
const PHONES = [[844, 390, 47, 21], [844, 390, 0, 0], [667, 375, 0, 0], [568, 320, 0, 0], [956, 440, 62, 21], [390, 844, 0, 34], [390, 844, 0, 0], [360, 740, 0, 0]] as const
const slots = Object.entries(SLOTS) as [string, Slot][]
const over = (a: Box, b: Box): boolean => Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)

describe('where they lie', () => {
  it.each(PHONES)('is clear of each other and of the hero at %dx%d (notch %d, bar %d)', (w, h, side, foot) => {
    const boxes = slots.map(([name, s]) => ({ name, b: boxOf(s, w, h, side, foot) }))
    // (the hero stands a little left of the middle, and never lower than this)
    const hero: Box = h > w ? { left: w * 0.37, right: w * 0.63, top: h * 0.45, bottom: h * 0.64 } : { left: w * 0.44, right: w * 0.56, top: h * 0.42, bottom: h * 0.66 }
    boxes.forEach(({ name, b }, i) => {
      expect(Math.min(b.left, b.top, w - b.right, h - b.bottom), name).toBeGreaterThanOrEqual(0)
      expect(over(b, hero), `${name} over the hero`).toBe(false)
      for (const o of boxes.slice(i + 1)) expect(over(b, o.b), `${name} over ${o.name}`).toBe(false)
    })
  })

  it('has a gap between neighbours, and nothing under the smallest a thumb can meet', () => {
    for (const [name, s] of slots) expect(Math.min(s.w, s.h), name).toBeGreaterThanOrEqual(LEAST)
    expect(COLUMN.burst).toBeGreaterThanOrEqual(LEAST)
    expect(SLOTS.second.right - SLOTS.main.w).toBeGreaterThanOrEqual(8)
    expect(SLOTS.surge.right - SLOTS.second.right - SLOTS.second.w).toBeGreaterThanOrEqual(8)
    expect(SLOTS.leap.right - SLOTS.flip.right - SLOTS.flip.w).toBeGreaterThanOrEqual(8)
  })

  it('leaves the column over them and the cannon beside them their room', () => {
    for (const [name, s] of slots) expect(COLUMN.up - s.up - s.h, name).toBeGreaterThanOrEqual(8)
    // upright, "Fire cannon" (124 px wide) is over the corner, Fire and Hop off (258 px) left of "To the road" or under it
    expect(GUN.take).toBeGreaterThanOrEqual(COLUMN.up)
    expect(GUN.row).toBeLessThan(SLOTS.leap.up)
    for (const w of [360, 390]) expect(w / 2 - GUN.left - 129, `${w} wide`).toBeGreaterThanOrEqual(8)
  })
})

describe('the stylesheet', () => {
  it('is for a phone in the raid with the one Orders button, and for nothing else', () => {
    const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => l.includes('{') && !l.startsWith('@media'))
    expect(rules.length).toBeGreaterThan(20)
    for (const r of rules) expect(r.startsWith(ON), r).toBe(true)
    expect((CSS.match(/{/g) ?? []).length).toBe((CSS.match(/}/g) ?? []).length)
    expect(CSS).not.toMatch(/undefined|NaN/)
  })

  it('writes only names that the raid really has', async () => {
    const { readFileSync } = await import('node:fs')
    const read = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')
    const raid = ['bases/city-expansion/wall-defense/soldierOrdersHud.ts', 'bases/city-expansion/elemental-ultimate-surge/surgeHudGauge.ts', 'bases/integration/city-defense/hud.ts', 'bases/integration/city-details/in-game.ts', 'features/combat-siege/controls.ts', 'features/upper-wall-tactics/hud.ts', 'features/orders-drawer/styles.ts'].map(read).join('\n')
    for (const [name] of new Set([...CSS.matchAll(/(?<=\.)eb[a-z]+-[a-z]+/g)].map((m) => m)) ) expect(raid, name).toContain(name)
  })
})

describe('the plugin', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('puts one stylesheet on the page, takes it away again, and does nothing in a frame', () => {
    const styles: { textContent: string; remove: () => void }[] = []
    vi.stubGlobal('document', {
      createElement: () => { const s = { textContent: '', remove: () => void styles.splice(styles.indexOf(s), 1) }; return s },
      head: { append: (s: (typeof styles)[number]) => styles.push(s) },
    })
    const away = plugin.mount!({} as FeatureContext) as () => void
    expect(styles.map((s) => s.textContent)).toEqual([CSS])
    away()
    expect(styles).toEqual([])
    expect(plugin.update).toBeUndefined()
  })

  it('costs nothing a tick: no frame or mode hook, and its files load nothing but each other', async () => {
    expect(plugin.update).toBeUndefined()
    expect(plugin.onModeChange).toBeUndefined()
    const { readFileSync } = await import('node:fs')
    const here = (f: string): string => readFileSync(new URL(`../src/features/raid-compact-hud/${f}`, import.meta.url), 'utf8')
    const loads = (src: string): string[] => [...src.matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].filter((m) => !m[1]).map((m) => m[2])
    expect(loads(here('register.ts'))).toEqual(['./layout.ts'])
    expect(loads(here('layout.ts'))).toEqual([])
    // (so a siege's tick, measured on its own or beside every plugin, has not one byte more because of it)
  })
})
