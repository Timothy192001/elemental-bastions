// Ranks standing to (src/features/siege-ranks-stand-to): who stands to and when, the figures on the real fighters' skeletons, the
// plugin on the real `Stage3`, `March`, `Crowd` and `siege-ranks-at-ease`, and what it leaves behind in a frame. No browser.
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
import { sitterOf } from '../src/features/siege-ranks-at-ease/body.ts'
import { stand } from '../src/features/siege-ranks-at-ease/register.ts'
import { Bearing } from '../src/features/siege-ranks-at-ease/rules.ts'
import { takeFigures, type Body, type Clips } from '../src/features/siege-ranks-stand-to/bake.ts'
import plugin, { standTo } from '../src/features/siege-ranks-stand-to/register.ts'
import { FIGURES, FIGURE_IDS, Field, PICTURES, WATCH, Watch, type FigureId, type Seen } from '../src/features/siege-ranks-stand-to/rules.ts'

const TICK = 1 / 60
const man = (more: Partial<Figure> = {}): Figure => ({ key: 5, side: 'attacker', squad: 's', role: 'vanguard', tier: 1, x: 0, z: 0, lift: 0, yaw: 0, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null, ...more })

// ---- a stand-in soldier with one corner at each joint, on a real fighter's skeleton, "baked" as crowd.ts keeps it ----
const JOINTS = ['pelvis', 'spine_03', 'Head', 'neck_01', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'calf_l', 'calf_r', 'lowerarm_l', 'lowerarm_r'] as const
type Joint = (typeof JOINTS)[number]
function soldier(el: ElementId): { baked: Baked; model: Model; body: () => Body } {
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
    body() {
      holder.position.set(0, 0, 0)
      drive.wish(0, 0, false)
      return { holder, body: drive.body, state, step }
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
beforeAll(async () => {
  for (const el of ORDER) {
    const s = soldier(el)
    expect(await refit(s.baked, s.model), el).toBe(true)
    men.set(el, s)
    ;(crowd as unknown as { els: Map<ElementId, Baked> }).els.set(el, s.baked)
  }
}, 120_000)

describe('who stands to', () => {
  const watching: Seen = { free: true, pace: 0, hitT: 9, alert: true, threat: false }
  /** What is shown now, and each figure that begins over `seconds`. */
  const play = (w: Watch, seconds: number, s: Partial<Seen> = {}): string[] => {
    const out: string[] = [w.figure ?? 'guard']
    for (let t = 0; t < seconds; t += TICK) {
      w.step(TICK, { ...watching, ...s })
      const now = w.figure ?? 'guard'
      if (out.at(-1) !== now) out.push(now)
      expect(w.share >= 0 && w.share < 1, `${now} ${w.share}`).toBe(true)
    }
    return out
  }

  test('with an enemy in sight and nobody coming they let the guard down, not all at once, and stay so', () => {
    const begun = Array.from({ length: 20 }, (_, i) => {
      const w = new Watch(i / 20, 'vanguard')
      let t = 0
      while (w.figure === null && t < 9) {
        w.step(TICK, watching)
        t += TICK
      }
      return t
    })
    expect(Math.min(...begun)).toBeGreaterThan(WATCH.still)
    expect(Math.max(...begun)).toBeLessThan(WATCH.still + WATCH.own + 0.1)
    expect(new Set(begun.map((t) => t.toFixed(1))).size).toBeGreaterThan(10)
    const seen = new Set(Array.from({ length: 20 }, (_, i) => play(new Watch(i / 20, 'vanguard'), 40).join()))
    expect([...seen].sort()).toEqual(['guard,riseOne,one', 'guard,riseTwo,two'])
  })

  test('both hands are for a shaft, not for a sword or a bow', () => {
    for (const role of ['shieldbearer', 'ranged'] as const) for (let i = 0; i < 20; i++) expect(play(new Watch(i / 20, role), 5)).toEqual(['guard', 'riseOne', 'one'])
  })

  test('a threat, a step, a blow or the news puts an end to it in the same picture', () => {
    for (const s of [{ threat: true }, { pace: 1.4 }, { hitT: 0.1 }, { free: false }]) {
      const w = new Watch(0.3, 'vanguard')
      play(w, 6)
      expect(w.figure).not.toBeNull()
      w.step(TICK, { ...watching, ...s })
      expect(w.figure, JSON.stringify(s)).toBeNull()
      expect(play(w, 3, s), JSON.stringify(s)).toEqual(['guard'])
    }
  })

  test('nobody in sight: that is for `siege-ranks-at-ease`, but who stands to goes on', () => {
    const w = new Watch(0.3, 'vanguard')
    expect(play(w, 9, { alert: false })).toEqual(['guard'])
    play(w, 9)
    expect(play(w, 9, { alert: false })).toHaveLength(1)
    expect(w.figure).not.toBeNull()
  })

  test('the field tells who is at them, who is coming, and who only looks on', () => {
    const f = new Field()
    const at = { x: 0, z: 0 }
    const foe = (z: number, pace?: number): void => {
      f.put(1, { x: 0, z, pace })
      f.turn()
    }
    foe(WATCH.reach - 0.5, 0)
    expect(f.threat(0, at, false)).toBe(true)
    expect(f.threat(1, at, false), 'never one of their own').toBe(false)
    foe(WATCH.reach + 0.5, 0)
    expect([f.threat(0, at, false), f.threat(0, at, true)], 'no flicker at the edge').toEqual([false, true])
    foe(WATCH.coming - 1, 2)
    expect(f.threat(0, at, false), 'coming').toBe(true)
    foe(WATCH.coming - 1)
    expect(f.threat(0, at, false), 'the hero').toBe(true)
    foe(WATCH.coming + 1, 4)
    expect(f.threat(0, at, false)).toBe(false)
    for (let i = 0; i < 5000; i++) f.put(1, { x: i, z: 0, pace: 0 })
    f.turn()
    f.turn()
    expect(f.threat(0, at, false), 'who has gone is gone').toBe(false)
  })
})

describe('the figures on the real fighters', () => {
  test('they come behind the pictures that are there, and stand as they should', { timeout: 60_000 }, async () => {
    for (const [el] of men) {
      const { baked: b, body } = soldier(el)
      const before = vatOf(b).slice()
      const spans = structuredClone(b.spans)
      const clips = (await takeFigures(b, body()))!
      expect(clips, el).not.toBeNull()
      expect(vatOf(b).length - before.length).toBe(PICTURES * 1024 * 4)
      expect(vatOf(b).subarray(0, before.length).every((v, i) => v === before[i]), 'what was there is as it was').toBe(true)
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
          if (i || loop) expect(apart([id, i], [id, (i || pictures) - 1]), `${el} ${id} ${i}: from one picture to the next`).toBeLessThan(0.3)
          for (let w = 0; w < GRIPS; w++) expect(new THREE.Matrix4().fromArray(b.grips, ((clips[id].span.start + i) * GRIPS + w) * 16).determinant()).toBeCloseTo(1, 3)
        }
        // whoever stands does not slide
        if (loop) for (const j of ['foot_l', 'foot_r', 'ball_l', 'ball_r'] as const) for (let i = 1; i < pictures; i++) {
          expect(at(id, i, j).distanceTo(at(id, 0, j)), `${el} ${id} ${j}`).toBeLessThan(0.012)
        }
      }
      for (const [rise, id] of [['riseOne', 'one'], ['riseTwo', 'two']] as const) {
        // one figure ends where the next begins, or half way round it
        expect(apart([rise, last(rise)], [id, 0]), `${el} ${rise}`).toBeLessThan(0.01)
        expect(apart([id, FIGURES[id].pictures / 2], [id, 0]), `${el} ${id} half way`).toBeLessThan(0.01)
        const head = Array.from({ length: FIGURES[id].pictures }, (_, i) => at(id, i, 'Head').y)
        expect(Math.min(...head) - at(rise, 0, 'Head').y, `${el} ${id}: taller than in the guard`).toBeGreaterThan(0.01)
        // and no fists before the face
        for (const j of ['hand_l', 'hand_r'] as const) for (let i = 0; i < FIGURES[id].pictures; i++) expect(at(id, i, 'spine_03').y - at(id, i, j).y, `${el} ${id} ${j}`).toBeGreaterThan(0.05)
      }
      const hands = at('two', 0, 'hand_l').distanceTo(at('two', 0, 'hand_r'))
      expect(hands, `${el}: both hands on one shaft`).toBeLessThan(0.35)
    }
  })

  test("another body's soldier is left alone", async () => {
    const s = men.get('fire')!
    const was = vatOf(s.baked)
    expect(await takeFigures(s.baked, men.get('earth')!.body())).toBeNull()
    expect(vatOf(s.baked)).toBe(was)
  })
})

describe('in a siege', () => {
  const siege = Stage3.prototype as unknown as { init(): void; draw(...a: unknown[]): void; dispose(): void; figure(f: Figure, dt: number): void }
  const NAMES = ['init', 'draw', 'dispose', 'figure'] as const

  test('the crowd shows the figure, the siege is not touched, and it costs next to nothing', { timeout: 90_000 }, async () => {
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
    // (both, in the order the game mounts them)
    const ease = stand(async (el) => {
      const { holder, body, state, step } = men.get(el)!.body()
      return sitterOf(holder, body, state, step)
    })
    const to = standTo(async (el) => men.get(el)!.body())
    const picture = (list: readonly Figure[]): void => {
      march.begin(TICK)
      crowd.begin(camera)
      host.draw(TICK)
      for (let i = 0; i < list.length; i++) host.figure(list[i], TICK)
    }
    host.init()
    const clips = (await to.learned(crowd, 'fire'))!
    await to.learned(crowd, 'earth')
    expect(clips.riseOne.span.start, 'behind the other figures').toBeGreaterThan(Math.max(...Object.values((await ease.learned(crowd, 'fire'))!).map((c) => c.span.start)))
    const inside = (f: Figure, of: Clips = clips): FigureId | null => {
      const [p, q, k] = march.shown(f.key)!
      const at = k < 0.5 ? p : q
      return FIGURE_IDS.find((id) => at >= of[id].span.start && at < of[id].span.start + of[id].span.frames) ?? null
    }

    const fire = bakedOf(crowd, 'fire')!
    const spans = structuredClone(fire.spans)
    const f = man()
    const foe = man({ key: 6, side: 'defender', z: 80 })
    const champion = man({ key: -1, x: 3 })
    const seconds = (s: number): void => {
      for (let t = 0; t < s; t += TICK) picture([f, foe, champion])
    }
    seconds(4)
    expect(ease.bearing(f)!.figure, 'nobody in sight: at ease, as before').toBe('ease')
    expect(to.watch(f)!.figure).toBeNull()
    // the outer guard of a base looks on, and so for as long as it likes
    foe.z = 18
    seconds(6)
    expect(['one', 'two']).toContain(inside(f))
    expect(to.watch(foe)!.figure, 'and so do they').not.toBeNull()
    expect(to.watch(champion), 'a champion stands as before').toBeUndefined()
    foe.z = 26
    seconds(6)
    expect(['one', 'two'], 'between the two distances of the old rule, where the guard stayed up for good').toContain(inside(f))
    // here they come
    Object.assign(foe, { z: 14, pace: 3 })
    seconds(0.9)
    expect(inside(f), 'the guard').toBeNull()
    expect(ease.bearing(f)!.figure).toBeNull()
    Object.assign(foe, { z: 18, pace: 0 })
    seconds(6)
    expect(inside(f)).not.toBeNull()
    f.swing = 0.2
    seconds(0.3)
    expect(f.swing, "the siege's own clock is not touched").toBe(0.2)
    expect(inside(f)).toBeNull()
    f.swing = -1
    // `siege-bf-player-in-line` braces whoever stands beside a hero who waits, as if struck two seconds ago
    Object.assign(f, { hitT: 2 })
    Object.assign(foe, { z: 27 })
    seconds(6)
    expect(inside(f), 'the line round the hero').not.toBeNull()
    Object.assign(f, { hitT: 2.01 })
    seconds(1)
    expect(inside(f), 'but not who was struck').toBeNull()
    Object.assign(f, { hitT: 9 })
    Object.assign(foe, { z: 18 })
    seconds(6)
    match.bands.set('s', { march: { up: true } })
    seconds(1)
    expect(inside(f), 'behind a raised shield').toBeNull()
    match.bands.clear()
    seconds(6)
    expect(inside(f)).not.toBeNull()
    match.phase = 'breach_transition'
    seconds(1)
    expect(inside(f)).toBeNull()
    expect(['fist', 'arms'], 'the wall is cheered').toContain(ease.bearing(f)!.figure)
    match.phase = 'stage1_outer_siege'
    expect(fire.spans).toEqual(spans)

    // garbage: 120 soldiers, a third of them on the watch, a third alarmed again and again, a third walking on and stopping
    const list = Array.from({ length: 120 }, (_, k) => man({ key: k + 10, side: k % 2 ? 'attacker' : 'defender', x: (k % 12) - 6, z: Math.floor(k / 12) + (k % 2 ? 0 : 20) }))
    let i = 0
    const frame = (): void => {
      i++
      for (let k = 0; k < list.length; k++) {
        if (k % 3 === 1) list[k].hitT = (i + k * 7) % 900 < 60 ? 1 : 9
        if (k % 3 === 2) list[k].pace = (i + k * 5) % 900 < 20 ? 0.9 : 0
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
    expect(list.filter((m) => to.watch(m)!.figure).length, 'many of them stand to meanwhile').toBeGreaterThan(30)
    to.undo()
    const without = cost()
    console.log(`120 soldiers standing to: ${bytes.toFixed(0)} bytes a picture, ${without.toFixed(0)} without`)
    expect(bytes - without).toBeLessThan(2000)
    ease.undo()
    Crowd.prototype.prepare = own
    for (const n of NAMES) siege[n] = real[n]
  })

  test('the plugin puts itself in and takes itself out', () => {
    const was = [...NAMES.map((n) => siege[n]), Bearing.prototype.step]
    for (const w of was) expect(typeof w, 'the siege still draws one soldier at a time').toBe('function')
    const off = plugin.mount!({} as never) as () => void
    ;[...NAMES.map((n) => siege[n]), Bearing.prototype.step].forEach((w, k) => expect(w).not.toBe(was[k]))
    off()
    ;[...NAMES.map((n) => siege[n]), Bearing.prototype.step].forEach((w, k) => expect(w).toBe(was[k]))
    release()
  })
})
