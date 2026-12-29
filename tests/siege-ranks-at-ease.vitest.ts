// Ranks at ease (src/features/siege-ranks-at-ease): who stands easy and when, the figures on the real fighters' skeletons, the
// plugin on the real `Stage3`, `March` and `Crowd`, and what it leaves behind in a frame. No browser.
import * as THREE from 'three'
import { beforeAll, describe, expect, test } from 'vitest'
import { toElement, type FactionId } from '../src/bases/core/index.ts'
import { Stage3, type Figure } from '../src/bases/integration/stage3/index.ts'
import { ARMY, CROWD_CLIPS, type ClipSpan, type CrowdClip } from '../src/game/army.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import { ORDER, type ElementId } from '../src/game/elements.ts'
import { March } from '../src/features/ai-soldier-realism-armies/march.ts'
import { leftStands } from '../src/features/ai-soldier-realism-armies/model.ts'
import { bakedOf, refit, release, type Baked, type Model } from '../src/features/ai-soldier-realism-armies/refit.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { takeFigures, type Clips, type Sitter } from '../src/features/siege-ranks-at-ease/bake.ts'
import { sitterOf } from '../src/features/siege-ranks-at-ease/body.ts'
import plugin, { stand } from '../src/features/siege-ranks-at-ease/register.ts'
import { Bearing, EASE, FIGURES, FIGURE_IDS, Field, PICTURES, type FigureId, type News, type Seen } from '../src/features/siege-ranks-at-ease/rules.ts'

const TICK = 1 / 60
const man = (more: Partial<Figure> = {}): Figure => ({ key: 5, side: 'attacker', squad: 's', role: 'vanguard', tier: 1, x: 0, z: 0, lift: 0, yaw: 0, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null, ...more })

// ---- a stand-in soldier with one corner at each joint, on a real fighter's skeleton, "baked" as crowd.ts keeps it ----
const JOINTS = ['pelvis', 'spine_03', 'Head', 'neck_01', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'calf_l', 'calf_r', 'lowerarm_l', 'lowerarm_r'] as const
type Joint = (typeof JOINTS)[number]
function soldier(el: ElementId): { baked: Baked; model: Model; sitter: () => Sitter } {
  const hero = new TestHero(fighter(el), false)
  const { holder, state, drive } = hero
  drive.element = el
  holder.updateMatrixWorld(true)
  const bones: THREE.Bone[] = []
  holder.traverse((o) => void ((o as THREE.Bone).isBone && bones.push(o as THREE.Bone)))
  const n = JOINTS.length
  const src = new THREE.BufferGeometry()
  const place = new Float32Array(n * 3)
  const skin = new Uint16Array(n * 4)
  JOINTS.forEach((j, i) => {
    const k = bones.findIndex((b) => b.name === j)
    new THREE.Vector3().setFromMatrixPosition(bones[k].matrixWorld).toArray(place, i * 3)
    skin[i * 4] = k
  })
  const attr = (a: Float32Array, size: number): THREE.BufferAttribute => new THREE.BufferAttribute(a, size)
  src.setAttribute('position', attr(place, 3))
  src.setAttribute('normal', attr(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  src.setAttribute('uv', attr(new Float32Array(n * 2).map((_, i) => i / 50), 2))
  src.setAttribute('skinIndex', new THREE.BufferAttribute(skin, 4))
  src.setAttribute('skinWeight', attr(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4))
  const mesh = new THREE.SkinnedMesh(src, new THREE.MeshStandardMaterial({ name: 'robe_cloth' }))
  holder.add(mesh)
  holder.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))
  // (crowd.ts keeps the corners in an order of its own)
  const geo = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const a = src.getAttribute(name)
    geo.setAttribute(name, attr(Float32Array.from({ length: n * size }, (_, i) => a.getComponent(n - 1 - Math.floor(i / size), i % size)), size))
  }
  geo.setAttribute('aVid', attr(Float32Array.from({ length: n }, (_, i) => i), 1))
  geo.setIndex([0, 1, 2])
  const spans = {} as Record<CrowdClip, ClipSpan>
  const dur = {} as Record<CrowdClip, number>
  let frames = 0
  for (const c of CROWD_CLIPS) {
    const loop = ['idle', 'run', 'walk', 'sprint'].includes(c)
    spans[c] = { start: frames, frames: 13, loop }
    dur[c] = (loop ? 13 : 12) / ARMY.bakeFps
    frames += 13
  }
  const tex = (): THREE.DataTexture => new THREE.DataTexture(Uint16Array.from({ length: 1024 * frames * 4 }, (_, i) => i >> 12), 1024, frames, THREE.RGBAFormat, THREE.HalfFloatType)
  const mat = new THREE.MeshStandardMaterial({ name: 'robe_cloth' })
  mat.userData.vat = { uVatPos: { value: tex() }, uVatNrm: { value: tex() }, uVatRows: { value: 1 } }
  const inst = (size: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(320 * size), size)
  const bands = [0, 1].map(() => ({ meshes: [new THREE.InstancedMesh(geo, mat, 320)], matrix: inst(16), anim: inst(4), glow: inst(3), fade: inst(1), count: 0, tris: 1 }))
  const step = (dt: number): void => {
    holder.updateMatrixWorld(true)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.update(dt, state)
  }
  return {
    baked: { spans, dur, bands, verts: n, vatBytes: 0, grips: new Float32Array(frames * GRIPS * 16).fill(7) },
    model: {
      root: holder,
      holder,
      step(speed, dt) {
        holder.position.z += speed * dt
        state.speed = speed
        drive.wish(0, 1, speed >= 4.4)
        step(dt)
      },
      stands: () => leftStands(drive.body.graph),
    },
    sitter() {
      holder.position.set(0, 0, 0)
      drive.wish(0, 0, false)
      return sitterOf(holder, drive.body, state, step)
    },
  }
}
const vatOf = (b: Baked): Uint16Array => ((b.bands[0].meshes[0].material as THREE.Material).userData.vat as { uVatPos: { value: THREE.DataTexture } }).uVatPos.value.image.data as unknown as Uint16Array
const joint = (b: Baked, frame: number, name: Joint): THREE.Vector3 => {
  const at = (frame * 1024 + JOINTS.length - 1 - JOINTS.indexOf(name)) * 4
  return new THREE.Vector3(...[0, 1, 2].map((k) => THREE.DataUtils.fromHalfFloat(vatOf(b)[at + k])))
}

const crowd = new Crowd(new THREE.Scene())
const men = new Map<ElementId, ReturnType<typeof soldier>>()
const taken = new Map<ElementId, Clips>()
beforeAll(async () => {
  for (const el of ORDER) {
    const s = soldier(el)
    expect(await refit(s.baked, s.model), el).toBe(true)
    men.set(el, s)
    ;(crowd as unknown as { els: Map<ElementId, Baked> }).els.set(el, s.baked)
  }
}, 120_000)

describe('who stands easy', () => {
  const calm: Seen = { free: true, pace: 0, hitT: 9, near: false }
  /** What is shown now, and each figure that begins over `seconds`. */
  const play = (b: Bearing, seconds: number, s: Partial<Seen> = {}, news: News = 'none'): string[] => {
    const out: string[] = [b.figure ?? 'guard']
    for (let t = 0; t < seconds; t += TICK) {
      b.step(TICK, { ...calm, ...s }, news)
      const now = b.figure ?? 'guard'
      if (out.at(-1) !== now) out.push(now)
      expect(b.share >= 0 && b.share < 1, `${now} ${b.share}`).toBe(true)
    }
    return out
  }

  test('an army that is drawn up stands easy from the first picture', () => {
    expect(play(new Bearing(0.4), 20)).toEqual(['guard', 'ease'])
  })

  test('an enemy near brings the fists up at once, and they come down again after a while', () => {
    for (const own of [0, 0.5, 0.99]) {
      const b = new Bearing(own)
      play(b, 1)
      expect(play(b, 3, { near: true })).toEqual(['ease', 'guard'])
      const b2 = new Bearing(own)
      play(b2, 1)
      play(b2, EASE.answer + TICK * 2, { near: true })
      expect(b2.figure, 'within a third of a second').toBeNull()
      expect(play(b, EASE.still - 0.1), 'not at once').toEqual(['guard'])
      expect(play(b, 6)).toEqual(['guard', 'settle', 'ease'])
    }
  })

  test('who was struck stays wary; who walks, fights or falls is never held up', () => {
    const b = new Bearing(0.3)
    play(b, 1)
    expect(play(b, 3, { hitT: 1 })).toEqual(['ease', 'guard'])
    for (const s of [{ pace: 1.4 }, { free: false }]) {
      const c = new Bearing(0.3)
      play(c, 1)
      c.step(TICK, { ...calm, ...s }, 'none')
      expect(c.figure, JSON.stringify(s)).toBeNull()
      expect(c.drop, 'a blow waits one picture, so that the crowd blends into it').toBe(s.free === false)
      c.step(TICK, { ...calm, ...s }, 'none')
      expect(c.drop).toBe(false)
    }
  })

  test('a win is cheered by everybody within a moment, with an enemy near or not; a loss is not', () => {
    const cheers = new Set<string>()
    for (let i = 0; i < 20; i++) for (const near of [true, false]) {
      const b = new Bearing(i / 20)
      play(b, 2, { near })
      const shown = play(b, EASE.answer + EASE.gather + TICK * 3, { near }, 'joy')
      cheers.add(shown.at(-1)!)
      expect(['fist', 'arms'], `${shown}`).toContain(shown.at(-1))
      expect(shown.at(-2), 'out of the guard, for only that flows into it').toBe('guard')
      // the wall is down and they storm on
      expect(play(b, 0.6, { near }).at(-1)).toBe('guard')
      const l = new Bearing(i / 20)
      play(l, 2, { near })
      expect(play(l, 3, { near }, 'loss').slice(-3)).toEqual(['guard', 'sink', 'spent'])
    }
    expect([...cheers].sort()).toEqual(['arms', 'fist'])
  })

  test('the field knows who stood near whom, and never one of their own', () => {
    const f = new Field()
    f.put(0, { x: 0, z: 0 })
    f.put(1, { x: 0, z: 20 })
    expect(f.near(0, { x: 0, z: 0 }, EASE.alarm), 'only what the last picture had').toBe(false)
    f.turn()
    expect(f.near(0, { x: 0, z: 0 }, EASE.alarm)).toBe(true)
    expect(f.near(0, { x: 0, z: -5 }, EASE.alarm)).toBe(false)
    expect(f.near(1, { x: 0, z: 20 }, EASE.alarm)).toBe(true)
    for (let i = 0; i < 5000; i++) f.put(1, { x: i, z: 0 })
    f.turn()
    expect(f.near(0, { x: 0, z: 0 }, 1)).toBe(true)
    f.turn()
    expect(f.near(0, { x: 0, z: 0 }, 1e6), 'who has gone is gone').toBe(false)
  })
})

describe('the figures on the real fighters', () => {
  test('they come behind the pictures that are there, and stand as they should', { timeout: 60_000 }, async () => {
    for (const [el, { baked: b, sitter }] of men) {
      const before = vatOf(b).slice()
      const spans = structuredClone(b.spans)
      const grips = b.grips.slice()
      const clips = (await takeFigures(b, sitter()))!
      expect(clips, el).not.toBeNull()
      taken.set(el, clips)
      expect(vatOf(b).length - before.length).toBe(PICTURES * 1024 * 4)
      expect(vatOf(b).subarray(0, before.length).every((v, i) => v === before[i]), 'what was there is as it was').toBe(true)
      expect(b.grips.subarray(0, grips.length).every((v, i) => v === grips[i])).toBe(true)
      expect(b.spans).toEqual(spans)

      const at = (id: FigureId, i: number, j: Joint): THREE.Vector3 => joint(b, clips[id].span.start + i, j)
      const last = (id: FigureId): number => FIGURES[id].pictures - 1
      const apart = (p: readonly [FigureId, number], q: readonly [FigureId, number]): number => Math.max(...JOINTS.map((j) => at(...p, j).distanceTo(at(...q, j))))
      for (const id of FIGURE_IDS) {
        const { pictures, loop } = FIGURES[id]
        for (let i = 0; i < pictures; i++) {
          for (const j of JOINTS) {
            const p = at(id, i, j)
            expect(Number.isFinite(p.x + p.y + p.z), `${el} ${id}`).toBe(true)
            expect(p.y, `${el} ${id} ${i} ${j}: under the ground`).toBeGreaterThan(-0.02)
          }
          if (i || loop) {
            const jump = apart([id, i], [id, (i || pictures) - 1])
            expect(jump, `${el} ${id} ${i}: ${jump.toFixed(2)} m from one picture to the next`).toBeLessThan(0.42)
          }
          for (let w = 0; w < GRIPS; w++) expect(new THREE.Matrix4().fromArray(b.grips, ((clips[id].span.start + i) * GRIPS + w) * 16).determinant()).toBeCloseTo(1, 3)
        }
        // whoever stands does not slide
        if (loop) for (const j of ['foot_l', 'foot_r', 'ball_l', 'ball_r'] as const) for (let i = 1; i < pictures; i++) {
          expect(at(id, i, j).distanceTo(at(id, 0, j)), `${el} ${id} ${j}`).toBeLessThan(0.012)
        }
      }
      // one figure ends where the next begins
      expect(apart(['settle', last('settle')], ['ease', 0]), `${el} settle`).toBeLessThan(0.01)
      expect(apart(['sink', last('sink')], ['spent', 0]), `${el} sink`).toBeLessThan(0.01)
      // tall and with hanging arms at ease, fists over the head in a cheer, the head low when it is lost
      const head = (id: FigureId): number[] => Array.from({ length: FIGURES[id].pictures }, (_, i) => at(id, i, 'Head').y)
      const top = (id: FigureId, j: Joint): number => Math.max(...Array.from({ length: FIGURES[id].pictures }, (_, i) => at(id, i, j).y - at(id, i, 'Head').y))
      const upright = Math.min(...head('ease'))
      expect(upright - at('settle', 0, 'Head').y, `${el}: taller than in the guard`).toBeGreaterThan(0.01)
      for (const j of ['hand_l', 'hand_r'] as const) for (let i = 0; i < FIGURES.ease.pictures; i++) expect(at('ease', i, 'spine_03').y - at('ease', i, j).y, el).toBeGreaterThan(0.3)
      expect(top('fist', 'hand_r'), el).toBeGreaterThan(0.12)
      expect(Math.min(top('arms', 'hand_r'), top('arms', 'hand_l')), el).toBeGreaterThan(0.12)
      expect(upright - Math.max(...head('spent')), `${el}: the head hangs`).toBeGreaterThan(0.05)
    }
  })

  test("another body's soldier is left alone", async () => {
    const s = men.get('fire')!
    const was = vatOf(s.baked)
    expect(await takeFigures(s.baked, men.get('earth')!.sitter())).toBeNull()
    expect(vatOf(s.baked)).toBe(was)
  })

  test('pictures that somebody else adds meanwhile are kept', async () => {
    const { baked: b, sitter } = soldier('air')
    const vat = (b.bands[0].meshes[0].material as THREE.Material).userData.vat as Record<'uVatPos' | 'uVatNrm', { value: THREE.DataTexture }>
    const had = b.grips.length / GRIPS / 16
    let once = true
    const clips = (await takeFigures(b, sitter(), async () => {
      if (!once) return
      once = false
      for (const u of [vat.uVatPos, vat.uVatNrm]) u.value = new THREE.DataTexture(new Uint16Array(1024 * (had + 9) * 4).fill(3), 1024, had + 9, THREE.RGBAFormat, THREE.HalfFloatType)
      b.grips = new Float32Array((had + 9) * GRIPS * 16).fill(4)
    }))!
    expect(clips.settle.span.start).toBe(had + 9)
    expect(vatOf(b)[(had + 8) * 1024 * 4]).toBe(3)
    expect(b.grips[(had + 8) * GRIPS * 16]).toBe(4)
  })
})

describe('in a siege', () => {
  const siege = Stage3.prototype as unknown as { init(): void; draw(...a: unknown[]): void; dispose(): void; figure(f: Figure, dt: number): void }
  const NAMES = ['init', 'draw', 'dispose', 'figure'] as const

  test('the crowd shows the figure, the siege is not touched, and everything is given back', { timeout: 60_000 }, async () => {
    const real = Object.fromEntries(NAMES.map((n) => [n, siege[n]])) as unknown as typeof siege
    // (as `ai-soldier-realism-armies` draws a siege's soldiers; the siege round them is not needed)
    const march = new March()
    const o: Record<'attacker' | 'defender', FactionId> & { player: string } = { attacker: 'flame', defender: 'stone', player: 'attacker' }
    siege.init = siege.dispose = siege.draw = () => {}
    siege.figure = function (f) {
      march.draw(crowd, toElement(o[f.side]), f, () => 0, [1, 0.5, 0.2])
    }
    const match = { o, phase: 'stage1_outer_siege', result: null as { winner: string } | null, hero: null, bands: new Map<string, { march: { up: boolean } }>() }
    const host = Object.assign(Object.create(siege) as typeof siege, { h: { crowd }, match })
    const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 500)
    camera.position.set(0, 3, -9)
    camera.lookAt(0, 1, 0)
    camera.updateMatrixWorld()
    const own = Crowd.prototype.prepare
    Crowd.prototype.prepare = async () => true
    let asked = 0
    const { undo, learned, bearing } = stand(async (el) => {
      asked++
      return men.get(el)!.sitter()
    })
    const picture = (list: readonly Figure[]): void => {
      march.begin(TICK)
      crowd.begin(camera)
      host.draw(TICK)
      for (let i = 0; i < list.length; i++) host.figure(list[i], TICK)
    }
    const inside = (f: Figure, clips: Clips): FigureId | null => {
      const [p, q, k] = march.shown(f.key)!
      const at = k < 0.5 ? p : q
      return FIGURE_IDS.find((id) => at >= clips[id].span.start && at < clips[id].span.start + clips[id].span.frames) ?? null
    }
    host.init()
    const soon = crowd.prepare('fire')
    const clips = (await learned(crowd, 'fire'))!
    expect(await soon, 'whoever asks meanwhile gets their soldier, after the figures').toBe(true)
    await learned(crowd, 'earth')
    expect(asked, 'once an element').toBe(2)

    const fire = bakedOf(crowd, 'fire')!
    const spans = structuredClone(fire.spans)
    const f = man()
    const foe = man({ key: 6, side: 'defender', z: 80 })
    const champion = man({ key: -1, x: 3 })
    const seconds = (s: number): void => {
      for (let t = 0; t < s; t += TICK) picture([f, foe, champion])
    }
    seconds(2)
    expect(inside(f, clips)).toBe('ease')
    expect(bearing(champion), 'a champion stands as before').toBeUndefined()
    foe.z = 18
    seconds(1)
    expect(inside(f, clips), 'the guard').toBeNull()
    f.swing = 0.2
    seconds(0.3)
    expect(f.swing, "the siege's own clock is not touched").toBe(0.2)
    expect(inside(f, clips)).toBeNull()
    f.swing = -1
    match.phase = 'breach_transition'
    seconds(1)
    expect(['fist', 'arms']).toContain(inside(f, clips))
    expect(bearing(foe)!.figure, 'the wall is theirs').toBeNull()
    match.phase = 'results'
    match.result = { winner: 'defender' }
    // (the siege's clock stands still from now on: one is caught in a blow, one at a walk)
    Object.assign(f, { swing: 0.3, hitT: 0.1 })
    foe.pace = 1.6
    seconds(3)
    expect([f.swing, f.hitT, foe.pace], 'given back').toEqual([0.3, 0.1, 1.6])
    expect(inside(f, clips)).toBe('spent')
    expect(['fist', 'arms']).toContain(bearing(foe)!.figure)
    expect(fire.spans).toEqual(spans)
    // behind a raised shield nobody stands easy
    match.result = null
    Object.assign(f, { swing: -1, hitT: 9 })
    foe.pace = 0
    match.phase = 'stage1_outer_siege'
    foe.z = 90
    match.bands.set('s', { march: { up: true } })
    seconds(5)
    expect(inside(f, clips)).toBeNull()
    match.bands.clear()

    // garbage: 120 soldiers, a third of them at ease, a third alarmed again and again, a third walking on and stopping
    const list = Array.from({ length: 120 }, (_, k) => man({ key: k + 10, side: k % 2 ? 'attacker' : 'defender', x: (k % 12) - 6, z: Math.floor(k / 12) + (k % 2 ? 0 : 40) }))
    let i = 0
    const frame = (): void => {
      i++
      for (let k = 0; k < list.length; k++) {
        if (k % 3 === 1) list[k].hitT = (i + k * 7) % 600 < 60 ? 1 : 9
        if (k % 3 === 2) list[k].pace = (i + k * 5) % 500 < 120 ? 2 : 0
      }
      picture(list)
    }
    const cost = (): number => {
      for (let n = 0; n < 3000; n++) frame()
      const runs: number[] = []
      for (let r = 0; r < 31; r++) {
        const h = process.memoryUsage().heapUsed
        for (let n = 0; n < 100; n++) frame()
        const left = (process.memoryUsage().heapUsed - h) / 100
        if (left >= 0) runs.push(left)
      }
      return runs.sort((p, q) => p - q)[runs.length >> 1]
    }
    const bytes = cost()
    undo()
    const without = cost()
    console.log(`120 soldiers at ease: ${bytes.toFixed(0)} bytes a picture, ${without.toFixed(0)} without`)
    expect(bytes - without).toBeLessThan(2000)
    Crowd.prototype.prepare = own
    for (const n of NAMES) siege[n] = real[n]
  })

  test('the plugin puts itself in and takes itself out', () => {
    const was = [...NAMES.map((n) => siege[n]), Crowd.prototype.prepare]
    for (const w of was) expect(typeof w, 'Stage3 still draws one soldier at a time').toBe('function')
    const off = plugin.mount!({} as never) as () => void
    ;[...NAMES.map((n) => siege[n]), Crowd.prototype.prepare].forEach((w, k) => expect(w).not.toBe(was[k]))
    off()
    ;[...NAMES.map((n) => siege[n]), Crowd.prototype.prepare].forEach((w, k) => expect(w).toBe(was[k]))
    release()
  })
})
