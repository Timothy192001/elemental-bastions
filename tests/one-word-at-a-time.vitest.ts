// The words over a fighter's head (src/features/one-word-at-a-time) on the game's own `ReactionWords`, with a page made of paper.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import plugin, { GAME } from '../src/features/one-word-at-a-time/register.ts'
import { WORDS, givesWay, place, widthOf, type Said } from '../src/features/one-word-at-a-time/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { GUARD } from '../src/game/guard.ts'
import { ReactionWords } from '../src/game/reaction-words.ts'

const word = (x: number, y: number, w: number, age: number): Said => ({ x, y, w, age, dx: 0, dy: 0, fresh: true })
const H = GAME.phone * WORDS.line
const over = (a: Said, b: Said): boolean => Math.abs(a.x + a.dx - b.x - b.dx) < (a.w + b.w) / 2 && Math.abs(a.y + a.dy - b.y - b.dy) < H - 1e-6

describe('the rules', () => {
  it('one word for one moment: the better of a parry, the later of the same', () => {
    expect(givesWay('PERFECT DEFLECT', 'PARRY')).toBe(-1)
    expect(givesWay('PERFECT DEFLECT', 'PERFECT PARRY')).toBe(1)
    expect(givesWay('PARRY', 'PERFECT DEFLECT')).toBe(1)
    expect(givesWay('GUARD BREAK', 'GUARD BREAK')).toBe(1)
    expect(givesWay('FLOW', 'PARRY')).toBe(0)
  })

  it('leaves a word alone that is in nobody’s way', () => {
    const a = word(400, 200, 80, 0.2)
    const b = word(600, 200, 80, 0)
    place([a, b], 2, GAME.phone, 80, 844, 1 / 60)
    expect([a.dx, a.dy, b.dx, b.dy]).toEqual([0, 0, 0, 0])
  })

  it('puts the newer of two under the older', () => {
    const a = word(400, 195, 80, 0.2)
    const b = word(410, 200, 160, 0)
    place([b, a], 2, GAME.phone, 80, 844, 1 / 60)
    expect([a.dx, a.dy]).toEqual([0, 0])
    expect(b.y + b.dy).toBeCloseTo(195 + H + WORDS.gap)
  })

  it('never lets two lie over each other, nor any over the bars or the edge, however many there are', () => {
    let seed = 5
    const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let round = 0; round < 500; round++) {
      const n = 1 + Math.floor(rand() * 6)
      const all = Array.from({ length: n }, () => word(rand() * 390, rand() * 200, widthOf('X'.repeat(4 + Math.floor(rand() * 12)), GAME.phone), rand()))
      place(all, n, GAME.phone, 85, 390, 1 / 60)
      for (let i = 0; i < n; i++) {
        expect(all[i].y + all[i].dy - H / 2).toBeGreaterThanOrEqual(85 - 1e-6)
        expect(all[i].x + all[i].dx - all[i].w / 2).toBeGreaterThanOrEqual(0)
        expect(all[i].x + all[i].dx + all[i].w / 2).toBeLessThanOrEqual(390)
        for (let k = 0; k < i; k++) expect(over(all[i], all[k])).toBe(false)
      }
    }
  })

  it('comes back gently once the other is gone', () => {
    const a = word(400, 195, 80, 0.2)
    const b = word(400, 200, 80, 0)
    place([a, b], 2, GAME.phone, 0, 844, 1 / 60)
    let was = b.dy
    expect(was).toBeGreaterThan(10)
    for (let i = 0; i < 60; i++) {
      place([b], 1, GAME.phone, 0, 844, 1 / 60)
      expect(was - b.dy).toBeLessThan(4)
      expect(b.dy).toBeLessThanOrEqual(was)
      was = b.dy
    }
    expect(b.dy).toBeLessThan(0.1)
  })
})

describe('the plugin on the game’s own words', () => {
  interface Paper { textContent: string; style: Record<string, string> }
  const bars = { hidden: false, getBoundingClientRect: () => ({ bottom: 78 }) }
  let off = (): void => {}
  let page: Paper[]
  let words: ReactionWords
  let phone = true
  const camera = new THREE.PerspectiveCamera(58, 844 / 390, 0.1, 100)
  camera.position.set(0, 2.6, -5)
  camera.lookAt(0, 1.3, 1)
  camera.updateMatrixWorld()

  beforeEach(() => {
    page = []
    phone = true
    bars.hidden = false
    const paper = (): Paper & { remove(): void } => ({ textContent: '', style: {}, remove: () => {} })
    vi.stubGlobal('document', {
      getElementById: (id: string) => (id === 'ebd-hud' ? bars : null), createElement: paper, head: { append: () => {} },
      body: { classList: { contains: () => phone } },
    })
    off = plugin.mount!({} as FeatureContext) as () => void
    words = new ReactionWords({ append: (e: Paper) => page.push(e) } as unknown as HTMLElement)
  })
  afterEach(() => {
    off()
    vi.unstubAllGlobals()
  })
  const seen = (): string[] => page.filter((p) => p.style.display === 'block').map((p) => p.textContent)
  const spot = (p: Paper): [number, number] => p.style.transform.match(/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/)!.slice(1).map(Number) as [number, number]
  const step = (dt = 1 / 60): void => words.update(dt, camera, 844, 390)

  it('finds what it reads of the game’s words', () => {
    words.show('PARRY', 0, 1, 2, 3)
    const { slots } = words as unknown as { slots: Record<string, unknown>[] }
    expect(slots[0]).toMatchObject({ x: 1, y: 2, z: 3, t: 0, on: true })
    expect(slots[0].el).toBe(page[0])
    // its life, rise and place are the game's
    bars.hidden = true
    words.clear()
    off()
    words.show('PARRY', 0, 0, 2.4, 0)
    step(0.5)
    const own = spot(page[0])
    const at = new THREE.Vector3(0, 2.4, 0).project(camera)
    expect(own[0]).toBeCloseTo((at.x * 0.5 + 0.5) * 844, 0)
    expect(own[1]).toBeCloseTo((-at.y * 0.5 + 0.5) * 390 - (0.5 / GAME.life) * GAME.rise, 0)
    step(0.59)
    expect(seen()).toHaveLength(1)
    step(0.02)
    expect(seen()).toHaveLength(0)
  })

  it('a parry is one word, as the game says it in two (every parry is a deflect in time as well)', () => {
    expect(GUARD.parryWindow).toBeLessThanOrEqual(0.2)
    words.show('PERFECT DEFLECT', 0xfff1a8, 0, 2.4, 0)
    words.show('PARRY', 0x9fe8ff, 0, 2.4, 0)
    expect(seen()).toEqual(['PERFECT DEFLECT'])
    words.clear()
    words.show('PERFECT DEFLECT', 0xfff1a8, 0, 2.4, 0)
    words.show('PERFECT PARRY', 0x9fe8ff, 0, 2.4, 0)
    expect(seen()).toEqual(['PERFECT PARRY'])
  })

  it('a guard that breaks says so once; two parries one after the other, or by two fighters, are two', () => {
    words.show('GUARD BREAK', 1, 0, 2.4, 0)
    words.show('GUARD BREAK', 2, 0, 2.4, 0)
    expect(seen()).toEqual(['GUARD BREAK'])
    words.clear()
    words.show('PARRY', 1, 0, 2.4, 0)
    words.show('PARRY', 1, 2, 2.4, 0)
    for (let i = 0; i < 20; i++) step()
    words.show('PARRY', 1, 0, 2.4, 0)
    expect(seen()).toHaveLength(3)
  })

  it('whoever listens to the words still hears each', () => {
    const heard: string[] = []
    const { show } = ReactionWords.prototype
    ReactionWords.prototype.show = function (w, ...a) { heard.push(w); show.call(this, w, ...a) }
    words.show('PERFECT DEFLECT', 1, 0, 2.4, 0)
    words.show('PARRY', 1, 0, 2.4, 0)
    ReactionWords.prototype.show = show
    expect(heard).toEqual(['PERFECT DEFLECT', 'PARRY'])
  })

  it('two different words stand under each other all the way up, below the bars, and none jumps', () => {
    words.show('FLOW', 1, 0, 2.4, 0)
    step(0.1)
    words.show('PARRY', 1, 0, 2.4, 0)
    let was: [number, number][] | null = null
    for (let i = 0; i < 50; i++) {
      step()
      const now = page.slice(0, 2).map(spot)
      expect(now[1][1] - now[0][1]).toBeGreaterThanOrEqual(H)
      for (const p of now) expect(p[1] - H / 2).toBeGreaterThanOrEqual(78)
      if (was) for (const k of [0, 1]) expect(Math.abs(now[k][1] - was[k][1])).toBeLessThan(3)
      was = now
    }
  })

  it('leaves one word where the game has it, when there is nothing in its way', () => {
    bars.hidden = true
    words.show('PARRY', 1, 0.4, 2, 0)
    step(0.3)
    const mine = page[0].style.transform
    words.clear()
    off()
    words.show('PARRY', 1, 0.4, 2, 0)
    step(0.3)
    expect(page[0].style.transform).toBe(mine)
  })

  it('does not bring the word of somebody out of the picture into it, but keeps one at its edge whole', () => {
    words.show('PERFECT PARRY', 1, 9, 2.4, 0)
    step(0.1)
    expect(Math.abs(spot(page[0])[0] - 422)).toBeGreaterThan(422)
    words.clear()
    const edge = new THREE.Vector3(0.97, 0, new THREE.Vector3(0, 2, 0).project(camera).z).unproject(camera)
    words.show('PERFECT PARRY', 1, edge.x, edge.y, edge.z)
    step(0.1)
    expect(spot(page[0])[0] + widthOf('PERFECT PARRY', GAME.phone) / 2).toBeLessThanOrEqual(844 - WORDS.edge + 0.1)
  })

  it('says nothing while the words are switched off, and gives everything back', () => {
    words.setEnabled(false)
    words.show('PARRY', 1, 0, 2.4, 0)
    expect(seen()).toEqual([])
    const mine = [ReactionWords.prototype.show, ReactionWords.prototype.update]
    off()
    expect(ReactionWords.prototype.show).not.toBe(mine[0])
    expect(ReactionWords.prototype.update).not.toBe(mine[1])
  })
})
