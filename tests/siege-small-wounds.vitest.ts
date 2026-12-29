// The real HurtOverlay, CombatText and GameFeel under the plugin, on a page made of plain objects.
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import plugin from '../src/features/siege-small-wounds/register.ts'
import { WOUNDS, Wounds, isScratch, turn } from '../src/features/siege-small-wounds/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CombatText } from '../src/game/combat-text.ts'
import { GameFeel } from '../src/game/feel.ts'
import { HurtOverlay } from '../src/game/hurt-overlay.ts'

const page = (): Record<string, unknown> => {
  const self: Record<string, unknown> = {
    style: {}, textContent: '', className: '',
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild() {}, after() {}, insertBefore() {}, remove() {}, closest: () => null,
  }
  return self
}

const MAX = 150
const hero = { x: 0, y: 0, z: 0, yaw: 0, hp: MAX, maxHp: MAX }
const ctx = { mode: 'siege', element: 'earth', player: () => ({ ...hero }) } as unknown as FeatureContext
const STEP = 1 / 30

/** The three things a hit is told to, in the game's order (`hurtFighter`, `playerHurt`, `popup`, `feelStruck`). */
function fight() {
  const overlay = new HurtOverlay(page() as unknown as HTMLElement, () => {})
  const text = new CombatText(page() as unknown as HTMLElement, () => ({ sx: 0, sy: 0, visible: true }), {})
  const feel = new GameFeel(new THREE.PerspectiveCamera())
  const jolts = vi.spyOn(feel, 'kick')
  const inside = overlay as unknown as { flashV: number; arcs: { el: { style: { opacity: string; transform: string } }; t: number; k: number }[] }
  const slots = (text as unknown as { slots: { active: boolean; amount: number; toPlayer: boolean }[] }).slots
  const told: number[] = []
  const up = new Set<unknown>()
  return {
    overlay, text, feel, jolts, inside, told,
    hit(damage: number, angle: number | null = 0, weight = 0) {
      hero.hp -= damage
      overlay.hit(weight, angle, Math.min(1, (hero.hp + damage) / MAX))
      text.damage(0, 1.8, 0, damage, 'water', { toPlayer: true })
      feel.onPlayerHurt(weight >= 1 ? 'heavy' : 'light', 1, 0)
    },
    step(seconds: number) {
      for (let t = 0; t < seconds - 1e-9; t += STEP) {
        overlay.update(STEP, hero.hp / MAX, true)
        text.update(STEP)
        for (const s of slots) {
          if (s.active && !up.has(s)) told.push(s.amount), up.add(s)
          if (!s.active) up.delete(s)
        }
      }
    },
    arcs: () => inside.arcs.filter((a) => +a.el.style.opacity > 0.02),
    numbers: () => slots.filter((s) => s.active).length,
  }
}

let off: (() => void) | void
beforeEach(() => {
  hero.hp = MAX
  vi.stubGlobal('document', { createElement: page, getElementById: () => null, head: page() })
  off = plugin.mount!(ctx)
  plugin.onModeChange!(ctx, 'siege')
})
afterEach(() => {
  if (off) off()
  off = undefined
  vi.unstubAllGlobals()
})

describe('siege-small-wounds rules', () => {
  it('a scratch is small and does not kill', () => {
    expect(isScratch(2 / MAX, 100)).toBe(true)
    expect(isScratch(WOUNDS.scratch, 100)).toBe(false)
    expect(isScratch(2 / MAX, 0)).toBe(false)
  })

  it('turns the short way round', () => {
    expect(turn(350, 10)).toBeCloseTo(20)
    expect(turn(10, 350)).toBeCloseTo(-20)
    expect(turn(0, 180)).toBeCloseTo(180)
  })

  it('weighs more the more there are, and forgets', () => {
    const w = new Wounds()
    const one = w.add(0.013)
    let many = one
    for (let i = 0; i < 30; i++) {
      w.step(0.15)
      many = w.add(0.013)
    }
    expect(one).toBeLessThan(0.15)
    expect(many).toBeGreaterThan(0.6)
    expect(many).toBeLessThanOrEqual(1)
    w.step(8)
    expect(w.add(0.013)).toBeCloseTo(one, 2)
  })
})

describe('siege-small-wounds in the game', () => {
  it('six scratches a second from one side: one arc, one number, few jolts, and no health goes untold', () => {
    const f = fight()
    let most = 0
    let red = 0
    let dealt = 0
    for (let i = 0; i < 60; i++) {
      hero.hp = 100
      f.hit(2, i % 2 ? 8 : 352)
      dealt += 2
      f.step(1 / 6)
      most = Math.max(most, f.numbers())
      red = Math.max(red, f.inside.flashV)
      expect(f.arcs().length).toBe(1)
    }
    f.step(2)
    expect(most).toBe(1)
    expect(red).toBeLessThan(0.42)
    expect(f.told.reduce((a, b) => a + b, 0)).toBe(dealt)
    expect(f.told.length).toBeLessThanOrEqual(11)
    expect(f.jolts.mock.calls.length).toBeLessThanOrEqual(9)
    expect(f.arcs().length).toBe(0)
  })

  it('an arc that is renewed does not blink', () => {
    const f = fight()
    f.hit(2, 0)
    f.step(0.2)
    for (let i = 0; i < 12; i++) {
      hero.hp = 100
      f.hit(2, 0)
      f.step(1 / 6)
      expect(+f.arcs()[0].el.style.opacity).toBeGreaterThan(WOUNDS.arc[0] * 0.9)
    }
  })

  it('from two sides: an arc for each', () => {
    const f = fight()
    f.hit(2, 0)
    f.hit(2, 180)
    f.step(0.1)
    const ways = f.arcs().map((a) => /rotate\(([\d.]+)deg/.exec(a.el.style.transform)![1])
    expect(ways.sort()).toEqual(['0.0', '180.0'])
  })

  it('a real blow is shown at once and in full, in the middle of scratches', () => {
    const f = fight()
    for (let i = 0; i < 6; i++) {
      f.hit(2, 0)
      f.step(1 / 6)
    }
    const jolted = f.jolts.mock.calls.length
    f.hit(27, 90, 1.2)
    f.step(0.1)
    expect(f.told).toContain(27)
    expect(f.jolts.mock.calls.length).toBe(jolted + 1)
    expect(f.inside.flashV).toBeGreaterThan(0.7)
    const strongest = Math.max(...f.arcs().map((a) => +a.el.style.opacity))
    expect(strongest).toBeGreaterThan(0.9)
    // (and a scratch from the same side does not dim it)
    f.hit(2, 92)
    f.step(0.1)
    expect(Math.max(...f.arcs().map((a) => +a.el.style.opacity))).toBeGreaterThan(0.9)
  })

  it('a light blow over the line keeps its own arc, edge and number', () => {
    const f = fight()
    f.hit(12, 30)
    expect(f.inside.flashV).toBeCloseTo(0.42)
    f.step(0.1)
    expect(f.told).toEqual([12])
    expect(+f.arcs()[0].el.style.opacity).toBeCloseTo(0.55)
  })

  it('the scratch that fells the hero is shown as a blow', () => {
    const f = fight()
    hero.hp = 2
    f.hit(2, 0)
    expect(f.inside.flashV).toBeCloseTo(0.42)
    expect(f.jolts).toHaveBeenCalledTimes(1)
  })

  it('other modes, and the game without the plugin, are as before', () => {
    const plain = () => {
      const f = fight()
      hero.hp = MAX
      for (let i = 0; i < 6; i++) {
        f.hit(2, 0)
        f.step(1 / 6)
      }
      return [f.arcs().length, f.told.length, f.jolts.mock.calls.length, +f.inside.flashV.toFixed(3)]
    }
    plugin.onModeChange!(ctx, 'duel')
    const duel = plain()
    if (off) off()
    off = undefined
    expect(plain()).toEqual(duel)
    expect(duel[0]).toBe(4)
    expect(duel[2]).toBe(6)
  })

  it('puts the game\'s own methods back', () => {
    if (off) off()
    off = undefined
    const was = [HurtOverlay.prototype.hit, CombatText.prototype.damage, CombatText.prototype.update, GameFeel.prototype.onPlayerHurt]
    const undo = plugin.mount!(ctx) as () => void
    expect(HurtOverlay.prototype.hit).not.toBe(was[0])
    undo()
    expect([HurtOverlay.prototype.hit, CombatText.prototype.damage, CombatText.prototype.update, GameFeel.prototype.onPlayerHurt]).toEqual(was)
  })
})
