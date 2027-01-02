// Blow contact (src/features/blow-contact): what a blow throws and which way, whose colour it has, that the game's own bars are
// gone and come back, that it goes by the match's clock, that it leaves nothing behind, and memory. `npm run test:features`
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { PLACES, PUFFS, STRIDE, type ContactPool } from '../src/features/blow-contact/pool.ts'
import plugin from '../src/features/blow-contact/register.ts'
import { CONTACT, COUNT, FLASH, GRAIN, LOOK, PIECES, PLAIN, PUFF, SLIVER, lookOf, piecesOf, weightOf } from '../src/features/blow-contact/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { ELEMENTS } from '../src/game/elements.ts'
import { GameFeel } from '../src/game/feel.ts'
import { FxBus } from '../src/game/fx.ts'
import { kickOnScreen } from '../src/game/hit-feel.ts'
import { heightAt } from '../src/game/terrain.ts'

const FOLDER = new URL('../src/features/blow-contact/', import.meta.url)
const DT = 1 / 60
const FULL = COUNT.full.reduce((a: number, b) => a + b, 0)

describe('rules', () => {
  it('knows whose colour the game asked for', () => {
    for (const el of ['fire', 'water', 'earth', 'air'] as const) expect(lookOf(ELEMENTS[el].accent)).toBe(LOOK[el])
    expect(lookOf(0xffffff)).toBe(PLAIN)
  })

  it('is quiet where another feature has sparks for the same blow', () => {
    for (const m of ['duel', 'trial', 'trial2', 'practice']) for (const struck of [true, false]) expect(weightOf(m, struck)).toBe('quiet')
    expect(weightOf('siege', false)).toBe('quiet')
    expect(weightOf('siege', true)).toBe('full')
    expect(weightOf('stand', false)).toBe('full')
    expect(COUNT.quiet[SLIVER]).toBeLessThan(COUNT.full[SLIVER])
  })

  it('throws fewer when frames run late and with Reduce Motion, and never nothing', () => {
    expect(piecesOf('full', SLIVER, 1, false)).toBe(COUNT.full[SLIVER])
    expect(piecesOf('full', SLIVER, 0.5, false)).toBeLessThan(COUNT.full[SLIVER])
    expect(piecesOf('full', GRAIN, 1, true)).toBe(COUNT.full[GRAIN] / 2)
    expect(piecesOf('full', FLASH, 1, true)).toBe(0)
    for (const kind of [PUFF, SLIVER, GRAIN]) expect(piecesOf('quiet', kind, 0, true)).toBeGreaterThan(0)
  })

  it('keeps slivers thin and everything short', () => {
    expect(PIECES[SLIVER].size[1]).toBeLessThan(0.02)
    for (const p of PIECES) expect(p.life[1]).toBeLessThan(0.65)
  })
})

describe('in a match', () => {
  let scene: THREE.Scene
  let bus: FxBus
  let feel: GameFeel
  let camera: THREE.PerspectiveCamera
  let player: { x: number; y: number; z: number; yaw: number; hp: number; maxHp: number } | null
  let mode: string
  let off: (() => void) | undefined
  let siege: unknown
  const own = { hit: FxBus.prototype.hit, update: FxBus.prototype.update, kick: GameFeel.prototype.kick }

  beforeEach(() => {
    scene = new THREE.Scene()
    const sun = new THREE.DirectionalLight(0xffffff, 3)
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xffffff, 0x444444, 1))
    camera = new THREE.PerspectiveCamera()
    camera.position.set(0, 3, -6)
    camera.lookAt(0, 1.2, 0)
    camera.updateMatrixWorld()
    player = { x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }
    mode = 'stand'
    siege = null
    bus = new FxBus(scene)
    feel = new GameFeel()
    const ctx = { scene, camera, element: 'earth', phase: 'play', paused: false, get mode() { return mode }, player: () => player, hook: (n: string) => (n === 'siegeMatch' ? siege : null) }
    off = plugin.mount!(ctx as unknown as FeatureContext) as () => void
  })
  afterEach(() => {
    off?.()
    vi.restoreAllMocks()
  })

  const pool = (): ContactPool => plugin.now!.pool
  /** the pieces of a kind that were thrown and are in the buffer */
  const pieces = (kind: number): { vx: number; vz: number; look: number; x: number; y: number; z: number }[] => {
    const d = pool().data
    const out = []
    for (let o = 0; o < PLACES * STRIDE; o += STRIDE) if (d[o + 7] > 0 && d[o + 8] === kind) out.push({ x: d[o], y: d[o + 1], z: d[o + 2], vx: d[o + 4], vz: d[o + 6], look: d[o + 9] })
    return out
  }
  const all = (): number => [PUFF, SLIVER, GRAIN, FLASH].reduce((n, k) => n + pieces(k).length, 0)
  const at = (x: number, z: number): [number, number, number] => [x, heightAt(x, z) + 1.2, z]

  it('takes the place of the glowing bars', () => {
    bus.hit(...at(0, 1.4), ELEMENTS.earth.accent)
    bus.update(DT)
    expect(bus.live).toBe(0)
    expect(all()).toBe(FULL)
    expect(plugin.now!.drawn.mesh.geometry.instanceCount).toBe(PLACES)
  })

  it('goes the way the player struck, off the skin on their side', () => {
    for (let i = 0; i < 12; i++) {
      bus.hit(...at(0, 1.4), ELEMENTS.fire.accent)
      const s = pieces(SLIVER)
      expect(s.reduce((n, p) => n + p.vz, 0)).toBeGreaterThan(0)
      for (const p of s) expect(p.z).toBeLessThan(1.4 - CONTACT.skin + 0.06)
      pool().clear()
    }
  })

  it('goes the way the player was struck, whichever way the camera looks', () => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (const yaw of [0, 1, -2.5]) {
        camera.position.set(-6 * Math.sin(yaw), 3, -6 * Math.cos(yaw))
        camera.lookAt(0, 1.2, 0)
        camera.updateMatrixWorld()
        let along = 0
        for (let i = 0; i < 10; i++) {
          bus.hit(...at(0, 0), ELEMENTS.air.accent)
          expect(all()).toBe(0) // (it waits for the way)
          feel.kick(...kickOnScreen(yaw, dx, dz), 0.05)
          for (const p of pieces(SLIVER)) along += p.vx * dx + p.vz * dz
          expect(all()).toBe(FULL)
          pool().clear()
        }
        expect(along).toBeGreaterThan(60)
      }
    }
  })

  it('is shown all the same when nobody says the way', () => {
    bus.hit(...at(0, 0), ELEMENTS.air.accent)
    bus.update(DT)
    expect(all()).toBe(FULL)
    feel.kick(1, 0, 0.05)
    expect(pool().blows).toBe(1)
  })

  it('has the enemy\u2019s element when a siege\u2019s soldiers strike the player, and the player\u2019s own on them', () => {
    mode = 'siege'
    for (const [side, foe] of [['attacker', 'fire'], ['defender', 'water']] as const) {
      siege = { o: { player: side, attacker: 'tide', defender: 'flame' } }
      bus.hit(...at(0, 0), ELEMENTS.earth.accent)
      bus.update(DT)
      expect(pieces(SLIVER).map((p) => p.look)).toEqual(Array(COUNT.full[SLIVER]).fill(LOOK[foe]))
      pool().clear()
    }
    bus.hit(...at(0, 1.4), ELEMENTS.earth.accent)
    expect(pieces(SLIVER).map((p) => p.look)).toEqual(Array(COUNT.quiet[SLIVER]).fill(LOOK.earth))
  })

  it('keeps a hard landing low, all round, in its own colour', () => {
    mode = 'siege'
    siege = { o: { player: 'attacker', attacker: 'stone', defender: 'flame' } }
    bus.hit(0, heightAt(0, 0) + 0.15, 0, ELEMENTS.earth.accent)
    expect(pieces(FLASH)).toEqual([])
    for (const p of pieces(GRAIN)) expect(p.look).toBe(LOOK.earth)
    const d = pool().data
    for (let o = 0; o < d.length; o += STRIDE) expect(d[o + 5]).toBeLessThan(3)
  })

  it('draws nothing for a blow too far to be seen', () => {
    bus.hit(...at(0, 80), ELEMENTS.fire.accent)
    bus.update(DT)
    expect(all()).toBe(0)
    expect(bus.live).toBe(0)
  })

  it('goes by the match\u2019s clock, is soon over, and then asks for no draw', () => {
    const { mesh } = plugin.now!.drawn
    expect([mesh.visible, mesh.geometry.instanceCount]).toEqual([true, 0])
    bus.hit(...at(0, 1.4), ELEMENTS.fire.accent)
    const now = pool().now
    bus.update(0) // (paused)
    new FxBus(new THREE.Scene()).update(DT) // (another's particles)
    expect(pool().now).toBe(now)
    for (let i = 0; i < 40; i++) bus.update(DT)
    expect([pool().live, pool().now, mesh.geometry.instanceCount]).toEqual([false, 0, 0])
  })

  it('keeps what was written marked until it has gone to the card', () => {
    const buffer = (plugin.now!.drawn.mesh.geometry.getAttribute('aFrom') as THREE.InterleavedBufferAttribute).data as THREE.InterleavedBuffer & { onUploadCallback(): void }
    bus.hit(...at(0, 1.4), ELEMENTS.fire.accent)
    for (let i = 0; i < 3; i++) bus.update(DT)
    bus.hit(...at(0, 1.4), ELEMENTS.fire.accent)
    expect(buffer.updateRanges).toHaveLength(1)
    expect(buffer.updateRanges[0].start).toBe(0)
    expect(buffer.updateRanges[0].count).toBeGreaterThanOrEqual((PUFFS + 2 * (FULL - COUNT.full[PUFF])) * STRIDE)
    buffer.onUploadCallback()
    const v = buffer.version
    bus.update(DT)
    expect(buffer.version).toBe(v)
  })

  it('never writes outside its places in a crowd of blows', () => {
    for (let i = 0; i < 200; i++) bus.hit(...at(0, 1.4), ELEMENTS.fire.accent)
    expect(pool().data).toHaveLength(PLACES * STRIDE)
    expect(all()).toBe(PLACES)
    expect(pool().data.every(Number.isFinite)).toBe(true)
  })

  it('gives the old hits back if it fails, and when it goes', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(pool(), 'burst').mockImplementation(() => { throw new Error('no') })
    bus.hit(...at(0, 1.4), ELEMENTS.fire.accent)
    bus.update(DT)
    expect(bus.live).toBeGreaterThan(5)
    expect(warn).toHaveBeenCalledTimes(1)
    off!()
    off = undefined
    expect(FxBus.prototype.hit).toBe(own.hit)
    expect(FxBus.prototype.update).toBe(own.update)
    expect(GameFeel.prototype.kick).toBe(own.kick)
    expect(scene.getObjectByName('blow-contact')).toBeUndefined()
    expect(plugin.now).toBeNull()
  })

  it('leaves next to nothing behind, with six blows a second', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    // (the game's own empty pool is not what is measured)
    const run = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        if (i % 10 === 0) bus.hit(0, 1.2, 1.4, ELEMENTS.fire.accent)
        bus.update(DT)
      }
    }
    run(3000)
    const kept: number[] = []
    for (let k = 0; k < 7; k++) {
      gc()
      const heap = process.memoryUsage().heapUsed
      run(600)
      kept.push((process.memoryUsage().heapUsed - heap) / 600)
    }
    expect(kept.sort((a, b) => a - b)[3]).toBeLessThan(400)
  })
})

describe('what it may not bring', () => {
  it('no light, no button, no word that is not ours', () => {
    const files = readdirSync(FOLDER).filter((f) => /\.(ts|md)$/.test(f))
    expect(files).toContain('register.ts')
    for (const f of files) {
      const text = readFileSync(new URL(f, FOLDER), 'utf8')
      expect(text, f).not.toMatch(/new (THREE\.)?\w*Light\(|createElement|castShadow/)
      expect(BANNED.exec(text)?.[0], f).toBeUndefined()
    }
  })
})
