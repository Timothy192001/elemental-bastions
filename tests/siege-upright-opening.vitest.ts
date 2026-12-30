// The walk-up before a siege on an upright phone shows the commander's face, the gate and its towers; on a wide screen it is
// the film it was, to the last number. In the built game: src/features/siege-upright-opening/lab/check.cjs.
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SiegeCutscene, type CutsceneOptions } from '../src/bases/siege/cutscene/index.ts'
import plugin from '../src/features/siege-upright-opening/register.ts'
import { CSS, UPRIGHT, isUpright, lensFor } from '../src/features/siege-upright-opening/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const GAME_LENS = 58
const ground = (x: number, z: number): number => 2 + Math.sin(x * 0.05) + Math.cos(z * 0.04)
const towers = [{ x: 9, y: 11, z: 52 }, { x: -9, y: 11, z: 52 }]

function play(aspect: number, over: Partial<CutsceneOptions> = {}): { cut: SiegeCutscene; o: CutsceneOptions } {
  const o: CutsceneOptions = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(GAME_LENS, aspect, 0.1, 600),
    crowd: { prepare: async () => true, clipLengths: () => null, add: () => true } as unknown as CutsceneOptions['crowd'],
    hero: { x: 0, z: 0, yaw: 0, mv: { vx: 0, vz: 0 } },
    faction: 'stone',
    baseName: 'Ember Hold',
    stage: { hero: { x: 0, z: -58 }, gate: { x: 0, z: 50 }, wallHeight: 8, turrets: towers },
    ground,
    onEnd: () => {},
    overlay: () => ({ title() {}, canSkip() {}, remove() {} }),
    ...over,
  }
  return { cut: new SiegeCutscene(o), o }
}
/** every number of the camera, twenty times a second to the end */
function reel(aspect: number, over: Partial<CutsceneOptions> = {}): number[][] {
  const { cut, o } = play(aspect, over)
  const out: number[][] = []
  const note = (): void => void out.push([o.camera.fov, ...o.camera.position.toArray(), ...o.camera.quaternion.toArray(), ...o.camera.matrixWorld.elements])
  note()
  while (cut.active) { cut.update(0.05); note() }
  return out
}
/** where a point is in the picture: 0-1 from the left and from the top */
const seen = (o: CutsceneOptions, x: number, up: number, z: number): { x: number; y: number } => {
  const v = new THREE.Vector3(x, ground(o.hero.x, o.hero.z) + up, z).project(o.camera)
  return { x: v.x / 2 + 0.5, y: 0.5 - v.y / 2 }
}

let off: void | (() => void)
const head: { textContent: string }[] = []
const mount = (): void => { off = plugin.mount!({} as FeatureContext) }
beforeEach(() => {
  head.length = 0
  vi.stubGlobal('document', {
    createElement: () => { const e = { id: '', textContent: '', remove: () => void head.splice(head.indexOf(e), 1) }; return e },
    head: { append: (e: { textContent: string }) => void head.push(e) },
  })
})
afterEach(() => {
  off?.()
  off = undefined
  vi.unstubAllGlobals()
})

describe('on a wide screen', () => {
  it('is the film it was, to the last number', () => {
    for (const aspect of [844 / 390, 16 / 9, 4 / 3, 1]) {
      const was = reel(aspect)
      mount()
      expect(reel(aspect), String(aspect)).toEqual(was)
      off?.()
      off = undefined
    }
  })
})

describe('on an upright screen', () => {
  for (const [w, h] of [[390, 844], [360, 640], [430, 932], [768, 1024]] as const) {
    it(`${w}x${h}: the commander's face is between the bars whenever a shot is about them`, () => {
      mount()
      for (const reduceMotion of [false, true]) {
        const { cut, o } = play(w / h, { reduceMotion })
        let n = 0
        while (cut.active) {
          if (cut.shot === 'march' || cut.shot === 'stance') {
            const face = seen(o, o.hero.x, 1.7, o.hero.z)
            expect(face.x).toBeGreaterThan(0.1)
            expect(face.x).toBeLessThan(0.9)
            expect(face.y).toBeGreaterThan(UPRIGHT.bar / 100 + 0.04)
            // (and the boots)
            expect(seen(o, o.hero.x, 0, o.hero.z).y).toBeLessThan(1 - UPRIGHT.bar / 100)
            n++
          }
          cut.update(0.05)
        }
        expect(n).toBeGreaterThan(60)
      }
    })
  }

  it('shows the gate between both of its towers', () => {
    mount()
    const { cut, o } = play(390 / 844)
    let both = 0
    while (cut.active) {
      if (cut.shot === 'walls' && towers.every((t) => { const p = seen(o, t.x, 8, t.z); return p.x > 0 && p.x < 1 && p.y > 0.09 && p.y < 0.91 })) both++
      cut.update(0.05)
    }
    expect(both).toBeGreaterThan(15)
  })

  it('goes nearer along the ranks, and never into the ground', () => {
    const was = reel(390 / 844)
    mount()
    const { cut, o } = play(390 / 844)
    let i = 0
    while (cut.active) {
      const p = o.camera.position
      expect(p.y).toBeGreaterThanOrEqual(ground(p.x, p.z) + UPRIGHT.clear - 1e-6)
      const moved = Math.hypot(p.x - was[i][1], p.y - was[i][2], p.z - was[i][3])
      expect(moved).toBeCloseTo(UPRIGHT.nearer[cut.shot], 3)
      cut.update(0.05)
      i++
    }
  })

  it('hands over the very camera it handed over before, lens and all', () => {
    const was = reel(390 / 844)
    mount()
    const now = reel(390 / 844)
    expect(now.length).toBe(was.length)
    expect(now.slice(-12)).toEqual(was.slice(-12))
    expect(now.at(-1)![0]).toBe(GAME_LENS)
  })

  it('follows a phone that is turned while it plays', () => {
    mount()
    const { cut, o } = play(844 / 390)
    cut.update(0.5)
    expect(o.camera.fov).toBe(50)
    o.camera.aspect = 390 / 844
    cut.update(0.05)
    expect(o.camera.fov).toBeCloseTo(lensFor('march', 390 / 844), 6)
    o.camera.aspect = 844 / 390
    cut.update(0.05)
    expect(o.camera.fov).toBe(50)
    // (left in the middle: the game's lens is back)
    cut.dispose()
    expect(o.camera.fov).toBe(GAME_LENS)
  })
})

describe('the rules', () => {
  it('keep the lens within its bounds, and wider the narrower the picture', () => {
    expect(isUpright(1)).toBe(false)
    expect(isUpright(0.99)).toBe(true)
    for (const id of ['march', 'banners', 'walls', 'stance'] as const) {
      let last = Infinity
      for (let a = 0.3; a < 1; a += 0.05) {
        const f = lensFor(id, a)
        expect(f).toBeGreaterThanOrEqual(UPRIGHT.least)
        expect(f).toBeLessThanOrEqual(UPRIGHT.most)
        expect(f).toBeLessThanOrEqual(last)
        last = f
      }
    }
  })

  it('slim bars, on upright screens only; the title and Skip hang on the bar the film has', () => {
    expect(CSS).toMatch(/^@media \(orientation:portrait\)\{/)
    expect(CSS).toContain('--ebsw-bar:9vh!important')
    mount()
    expect(head.length).toBe(1)
    off?.()
    off = undefined
    expect(head.length).toBe(0)
  })

  it('uses parts of the film that are there, and gives them back', () => {
    const film = SiegeCutscene.prototype as unknown as Record<string, unknown>
    const own = film.film
    expect(typeof own).toBe('function')
    expect(typeof film.lens).toBe('function')
    mount()
    expect(film.film).not.toBe(own)
    off?.()
    off = undefined
    expect(film.film).toBe(own)
  })
})
