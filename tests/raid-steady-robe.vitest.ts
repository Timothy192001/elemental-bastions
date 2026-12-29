import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { RobeMotion, WindRampartField } from '../src/bases/city-expansion/robe-secondary-physics/index.ts'
import type { BaseHero } from '../src/bases/hero/index.ts'
import { SecondaryRig } from '../src/character/secondary-motion/index.ts'
import { fakeHero } from '../src/features/combat-siege/testing.ts'
import heroCloth from '../src/features/hero-cloth-folds-physics/register.ts'
import { OneRobe, SILENT, type Robe } from '../src/features/raid-steady-robe/one.ts'
import plugin from '../src/features/raid-steady-robe/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const HEMS = ['hem_front_l', 'hem_front_r', 'hem_back_l', 'hem_back_r']
const ctx = { mode: 'city', player: () => null, hook: () => ({ tier: 'low' }) } as unknown as FeatureContext
const undo: (() => void)[] = []
const mount = (p: { mount?: (c: FeatureContext) => void | (() => void) }): void => {
  const off = p.mount?.(ctx)
  if (off) undo.push(off)
}
afterEach(() => { while (undo.length) undo.pop()!() })

/** The hero of a raid, dressed as in the game: one robe from `hero-cloth-folds-physics`, one over it as `combat-siege` hangs it. */
function raid() {
  const hero: BaseHero = fakeHero('flame')
  Object.assign(hero.captain.lod, { parts: () => [] })
  Object.assign(hero, { cloth: SecondaryRig.find(hero.captain.root, 'flame') })
  new THREE.Group().add(hero.root) // (a hero that stands nowhere is not dressed)
  const hems = HEMS.map((n) => hero.root.getObjectByName(n) as THREE.Bone)
  const rest = hems.map((b) => b.position.clone())
  const wind = new WindRampartField({ weather: 'flame', strength: 0.4 })
  let robe: RobeMotion | null = null
  let t = 0
  return {
    hero, hems, rest,
    begin() { robe = RobeMotion.forHero(hero, wind)! },
    end() { if (robe) robe.enabled = false; robe = null },
    get robe() { return robe },
    /** Seconds of walking to and fro along the wall. The furthest any hem hung from where it was cut (m). */
    run(seconds: number): number {
      let far = 0
      for (let i = 0; i < seconds * 60; i++) {
        t += 1 / 60
        hero.root.position.set(Math.sin(t * 1.6), 7, 40)
        hero.root.rotation.y = Math.sin(t * 0.9)
        hero.root.updateMatrixWorld(true)
        hero.update(1 / 60, 0)
        wind.update(1 / 60)
        robe?.update(1 / 60, 0)
        hems.forEach((b, k) => { far = Math.max(far, b.position.distanceTo(rest[k])) })
      }
      return far
    },
  }
}

describe('raid-steady-robe', () => {
  it('two robes on one body pull the hem away for good (what it is for)', () => {
    mount(heroCloth)
    const r = raid()
    expect(r.run(3)).toBeLessThan(0.3)
    r.begin()
    expect(r.run(20)).toBeGreaterThan(0.6)
  })

  it('the hem stays where it hangs through a raid, and after it', () => {
    mount(plugin)
    mount(heroCloth)
    const r = raid()
    const alone = r.run(5)
    expect(alone).toBeGreaterThan(0.001)
    r.begin()
    const during = r.run(60)
    expect(during).toBeGreaterThan(0.001)
    expect(during).toBeLessThan(0.3)
    r.end()
    expect(r.run(10)).toBeLessThan(0.3)
    // ... raid after raid
    for (let i = 0; i < 4; i++) {
      r.begin()
      r.run(3)
      r.end()
      r.run(1)
    }
    expect(r.run(5)).toBeLessThan(0.3)
  })

  it('takes itself off again, and every bone goes back to its place', () => {
    const { update } = RobeMotion.prototype
    const off = plugin.mount!(ctx) as () => void
    expect(RobeMotion.prototype.update).not.toBe(update)
    const r = raid()
    r.begin()
    r.run(2)
    r.robe!.reset()
    r.hems.forEach((b, k) => expect(b.position.distanceTo(r.rest[k])).toBe(0))
    off()
    expect(RobeMotion.prototype.update).toBe(update)
  })
})

describe('OneRobe', () => {
  const robe = (): Robe & { resets: number } => ({ enabled: true, resets: 0, reset() { this.resets++ } })

  it('gives a body to whoever comes new to it, and back when they have gone', () => {
    const one = new OneRobe(), body = {}, a = robe(), b = robe()
    expect(one.mayMove(body, a)).toBe(true)
    expect(one.mayMove(body, b)).toBe(true)
    expect(a.resets).toBe(1)
    for (let i = 0; i < 100; i++) {
      expect(one.mayMove(body, a)).toBe(false)
      expect(one.mayMove(body, b)).toBe(true)
    }
    // switched off: at once
    b.enabled = false
    expect(one.mayMove(body, a)).toBe(true)
    expect(b.resets).toBe(1)
    // only gone quiet: after a moment
    b.enabled = true
    a.enabled = false
    expect(one.mayMove(body, b)).toBe(true)
    a.enabled = true
    for (let i = 1; i < SILENT; i++) expect(one.mayMove(body, a)).toBe(false)
    expect(one.mayMove(body, a)).toBe(true)
  })

  it('keeps bodies apart', () => {
    const one = new OneRobe(), a = robe(), b = robe()
    for (let i = 0; i < 5; i++) {
      expect(one.mayMove(HEMS, a)).toBe(true)
      expect(one.mayMove(undo, b)).toBe(true)
    }
    expect(a.resets + b.resets).toBe(0)
  })
})
