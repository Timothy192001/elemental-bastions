// The ground under a siege champion's attacks (src/features/siege-champion-signs): that what is drawn is still what is struck and when,
// that it is lit, that the old look comes back, and what a picture leaves behind.
import v8 from 'node:v8'
import vm from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BOSS_ATTACKS, BossGroundFx, createSiegeBoss, placeZone } from '../src/bases/city-expansion/faction-siege-bosses/index.ts'
import { GROUND_FX as FX } from '../src/bases/city-expansion/faction-siege-bosses/bossGroundFx.ts'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { overGround, type Ground } from '../src/features/siege-champion-signs/ground.ts'
import plugin from '../src/features/siege-champion-signs/register.ts'
import { SIGN } from '../src/features/siege-champion-signs/rules.ts'
import { signMaterial } from '../src/features/siege-champion-signs/shader.ts'

const hill = (x: number, z: number): number => Math.sin(x * 0.3) * 0.4 + z * 0.02
const real = BossGroundFx.prototype as unknown as Ground
const inside = (fx: BossGroundFx): Ground => fx as unknown as Ground
let off: (() => void)[] = []
const lay = (calm = false): (() => void) => {
  const undo = overGround(() => calm)
  off.push(undo)
  return undo
}
afterEach(() => {
  for (const f of off.reverse()) f()
  off = []
  vi.restoreAllMocks()
})
const zones = (f: FactionId, i: number) => BOSS_ATTACKS[f][i].zones.map((z) => placeZone(z, 3, -40, 0.7))

/** Two warnings, one broken off, one that lands: all that the card is told, as numbers. */
function play(f: FactionId): string {
  const fx = new BossGroundFx(f, hill, 'low')
  const said: string[] = []
  const tell = (): void => {
    const { sheet } = inside(fx)
    const g = sheet.geometry.attributes
    said.push(JSON.stringify([sheet.visible, (sheet.material.uniforms.uTime as { value: number }).value, sheet.material.uniforms.uKind.value, ...['position', 'aAt', 'aZone', 'aWhen'].map((n) => Array.from(g[n].array.slice(0, 9000)).reduce((a, b, i) => (a * 31 + b * (i + 1)) % 1e9, 7))]))
  }
  fx.update(0)
  fx.warn(zones(f, 0), 1.4)
  for (let i = 0; i < 30; i++) { fx.update(1 / 60); tell() }
  fx.cancel()
  for (let i = 0; i < 30; i++) { fx.update(1 / 60); tell() }
  fx.warn(zones(f, 1), 1.2)
  for (let i = 0; i < 90; i++) { fx.update(1 / 60); tell() }
  fx.burst(zones(f, 1)[0])
  for (let i = 0; i < 30; i++) { fx.update(1 / 60); tell() }
  fx.dispose()
  return said.join()
}

describe('siege champion signs', () => {
  it('changes neither where a champion strikes nor when', () => {
    const was = FACTION_IDS.map(play)
    lay()
    expect(FACTION_IDS.map(play)).toEqual(was)
  })

  it('is on a champion before anything of it is compiled, lit and in the shade', () => {
    lay()
    const scene = new THREE.Scene()
    // (its constructor alone: `warm` comes after it)
    const boss = createSiegeBoss({ faction: 'tide', x: 0, z: 0, scene, ground: hill, detail: 'low' })
    const { sheet } = inside(boss.fx)
    const m = sheet.material as unknown as THREE.MeshStandardMaterial
    expect(m.isMeshStandardMaterial).toBe(true)
    expect([m.name, m.transparent, m.depthWrite, sheet.receiveShadow]).toEqual(['siege-champion-sign', true, false, true])
    boss.dispose()
  })

  it('finds every place in three.js\'s shader that it writes into', () => {
    const u = { value: 0 }
    const m = signMaterial({ uTime: u, uKind: u, uGlow: u }, u)
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
    const s = { vertexShader, fragmentShader, uniforms: {} as Record<string, unknown> }
    m.onBeforeCompile(s as never, null as never)
    expect(Object.keys(s.uniforms).sort()).toEqual(['uDrift', 'uGlow', 'uKind', 'uNoise', 'uTime'])
    for (const part of ['vWhen = aWhen', 'objectNormal = vec3(0.0, 1.0, 0.0)']) expect(s.vertexShader).toContain(part)
    for (const part of ['diffuseColor = csGround()', 'roughnessFactor = csRough', 'totalEmissiveRadiance += csLight']) expect(s.fragmentShader).toContain(part)
    // (a number without a point is an int to the card)
    expect(s.fragmentShader).not.toMatch(/undefined|NaN/)
    expect(SIGN.cancel).toBe(FX.cancel)
  })

  it('moves slower with Reduce motion, and tells the time just the same', () => {
    const run = (calm: boolean): [number, number] => {
      const undo = overGround(() => calm)
      const fx = new BossGroundFx('gale', hill, 'low')
      for (let i = 0; i < 60; i++) fx.update(1 / 60)
      const m = inside(fx).sheet.material
      const s = { vertexShader: '', fragmentShader: '', uniforms: {} as Record<string, { value: number }> }
      m.onBeforeCompile(s as never, null as never)
      const out: [number, number] = [s.uniforms.uDrift.value, s.uniforms.uTime.value]
      fx.dispose()
      undo()
      return out
    }
    const [fast, time] = run(false)
    const [slow, same] = run(true)
    expect(slow).toBeCloseTo(fast * SIGN.calm, 5)
    expect(same).toBe(time)
  })

  it('gives the old look back, to those who are there and to those to come', () => {
    const { update, dispose } = real
    const undo = lay()
    const fx = new BossGroundFx('stone', hill, 'low')
    const old = inside(fx).sheet.material
    fx.update(0)
    const mine = inside(fx).sheet.material
    expect(mine).not.toBe(old)
    const freed = vi.fn()
    mine.addEventListener('dispose', freed)
    undo()
    expect([real.update, real.dispose]).toEqual([update, dispose])
    expect(inside(fx).sheet.material).toBe(old)
    expect(freed).toHaveBeenCalledTimes(1)
    fx.update(1 / 60)
    expect(inside(fx).sheet.material).toBe(old)
    fx.dispose()
  })

  it('dresses a champion who was there first, and has its ground compiled', () => {
    const scene = new THREE.Scene()
    const boss = createSiegeBoss({ faction: 'gale', x: 0, z: 0, scene, ground: hill, detail: 'low' })
    const { sheet } = inside(boss.fx)
    const old = sheet.material
    const late = vi.fn()
    off.push(overGround(() => false, undefined, scene, late))
    expect(sheet.material).not.toBe(old)
    expect(late.mock.calls).toEqual([[sheet]])
    const mine = sheet.material
    boss.fx.update(1 / 60)
    expect(sheet.material).toBe(mine)
    boss.dispose()
  })

  it('frees both looks with the champion', () => {
    lay()
    const fx = new BossGroundFx('flame', hill, 'low')
    const old = inside(fx).sheet.material
    fx.update(0)
    const gone = [vi.fn(), vi.fn()]
    old.addEventListener('dispose', gone[0])
    inside(fx).sheet.material.addEventListener('dispose', gone[1])
    fx.dispose()
    expect(gone.map((f) => f.mock.calls.length)).toEqual([1, 1])
  })

  it('leaves a champion as it was if its ground has changed, and says so once', () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    lay()
    const fx = new BossGroundFx('tide', hill, 'low')
    const { sheet } = inside(fx)
    const old = sheet.material
    delete (old.uniforms as Partial<typeof old.uniforms>).uGlow
    for (let i = 0; i < 3; i++) fx.update(1 / 60)
    expect(sheet.material).toBe(old)
    expect(quiet).toHaveBeenCalledTimes(1)
    fx.dispose()
    expect(() => overGround(() => false, {} as never)).toThrow()
  })

  it('asks for no button and nothing on the page', () => {
    expect(plugin.id).toBe('siege-champion-signs')
    expect(plugin.update).toBeUndefined()
  })

  it('leaves next to nothing behind a picture', () => {
    lay()
    const fx = new BossGroundFx('gale', hill, 'low')
    fx.update(1)
    fx.warn(zones('gale', 0), 1e6)
    // (warm first: an engine that has just seen two materials on one mesh runs the slow way for a while, and leaves 1.4 KB)
    for (let i = 0; i < 9000; i++) fx.update(1 / 60)
    v8.setFlagsFromString('--expose-gc')
    const gc = vm.runInNewContext('gc') as () => void
    let best = Infinity
    for (let round = 0; round < 6; round++) {
      gc()
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 2000; i++) fx.update(1 / 60)
      const bytes = (process.memoryUsage().heapUsed - from) / 2000
      if (bytes >= 0) best = Math.min(best, bytes)
    }
    fx.dispose()
    console.info(`siege-champion-signs: ${Math.round(best)} bytes a picture, the champion's own ground included`)
    expect(best).toBeLessThan(600)
  })
})
