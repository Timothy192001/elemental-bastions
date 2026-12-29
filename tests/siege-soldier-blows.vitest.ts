// Soldier blows (src/features/siege-soldier-blows): which blow comes when, the five blows taken down on the real fighters'
// skeletons, the plugin on the real `Stage3`, `March` and `Crowd`, and what it leaves behind in a frame. No browser.
import * as THREE from 'three'
import { beforeAll, describe, expect, test } from 'vitest'
import { toElement, type FactionId } from '../src/bases/core/index.ts'
import { Stage3, type Figure } from '../src/bases/integration/stage3/index.ts'
import { ARMY, CROWD_CLIPS, type ClipSpan, type CrowdClip } from '../src/game/army.ts'
import { COMBOS, isKick } from '../src/game/combo.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import { ORDER, type ElementId } from '../src/game/elements.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'
import { March } from '../src/features/ai-soldier-realism-armies/march.ts'
import { bakedOf, refit, release, type Baked, type Model } from '../src/features/ai-soldier-realism-armies/refit.ts'
import { leftStands } from '../src/features/ai-soldier-realism-armies/model.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { takeBlows, type Blow, type Striker } from '../src/features/siege-soldier-blows/bake.ts'
import plugin, { teach } from '../src/features/siege-soldier-blows/register.ts'
import { BLOW, CHAIN, blowsOf, lasts, picturesOf } from '../src/features/siege-soldier-blows/rules.ts'
import { Turns } from '../src/features/siege-soldier-blows/turns.ts'

const TICK = 1 / 60
const man = (more: Partial<Figure> = {}): Figure => ({ key: 5, side: 'attacker', squad: 's', role: 'vanguard', tier: 1, x: 0, z: 0, lift: 0, yaw: 0, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null, ...more })

// ---- a stand-in soldier with one corner at each joint, on a real fighter's skeleton, "baked" as crowd.ts keeps it ----
const JOINTS = ['pelvis', 'spine_03', 'Head', 'neck_01', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'calf_l', 'calf_r'] as const
type Joint = (typeof JOINTS)[number]
function soldier(lib: FullLibrary, el: ElementId): { baked: Baked; model: Model; striker: Striker } {
  const hero = new TestHero(lib, false)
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
  return {
    baked: { spans, dur, bands, verts: n, vatBytes: 0, grips: new Float32Array(frames * GRIPS * 16).fill(7) },
    model: {
      root: holder,
      holder,
      step(speed, dt) {
        holder.position.z += speed * dt
        holder.updateMatrixWorld(true)
        state.speed = speed
        drive.wish(0, 1, speed >= 4.4)
        drive.follow(holder.matrixWorld.elements, dt)
        drive.update(dt, state)
      },
      stands: () => leftStands(drive.body.graph),
    },
    striker: {
      root: holder,
      pose(step, t, dt) {
        holder.position.set(0, 0, 0)
        holder.updateMatrixWorld(true)
        Object.assign(state, { speed: 0, comboStep: step, comboT: t, comboDur: step < 0 ? 0.5 : lasts(el, step) })
        drive.wish(0, 0, false)
        drive.follow(holder.matrixWorld.elements, dt)
        drive.update(dt, state)
      },
    },
  }
}
const vatOf = (b: Baked): Uint16Array => ((b.bands[0].meshes[0].material as THREE.Material).userData.vat as { uVatPos: { value: THREE.DataTexture } }).uVatPos.value.image.data as unknown as Uint16Array
const joint = (b: Baked, frame: number, name: Joint): THREE.Vector3 => {
  const at = (frame * 1024 + JOINTS.length - 1 - JOINTS.indexOf(name)) * 4
  return new THREE.Vector3(...[0, 1, 2].map((k) => THREE.DataUtils.fromHalfFloat(vatOf(b)[at + k])))
}

const field = new THREE.Scene()
const crowd = new Crowd(field)
const men = new Map<ElementId, ReturnType<typeof soldier>>()
beforeAll(async () => {
  for (const el of ORDER) {
    const s = soldier(fighter(el), el)
    expect(await refit(s.baked, s.model), el).toBe(true)
    men.set(el, s)
    ;(crowd as unknown as { els: Map<ElementId, Baked> }).els.set(el, s.baked)
  }
  crowd.prepare = async () => true
}, 120_000)

describe('which blow comes next', () => {
  test('every role has blows of its element, and more than one', () => {
    for (const el of ORDER) {
      expect(blowsOf(el, 'vanguard')).toEqual([0, 1, 2, 3, 4])
      for (const role of ['vanguard', 'shieldbearer', 'ranged', 'breacher'] as const) {
        const plan = blowsOf(el, role)
        expect(new Set(plan).size, `${el} ${role}`).toBeGreaterThan(1)
        for (const s of plan) expect(s >= 0 && s < CHAIN && Number.isInteger(s), `${el} ${role} ${s}`).toBe(true)
      }
      expect(blowsOf(el, 'ranged').some((s) => isKick(el, s)), 'nobody throws with a foot').toBe(false)
      for (let s = 0; s < CHAIN; s++) expect(picturesOf(el, s)).toBeGreaterThanOrEqual(7)
    }
  })

  /** Plays a siege's clock for one soldier who strikes every `every` seconds; the blows shown, in order. */
  const play = (f: Figure, el: ElementId, every: number, seconds: number, turns = new Turns()): { shown: number[]; gaps: number } => {
    const shown: number[] = []
    let last = -1
    let gaps = 0
    let share = 0
    for (let i = 0; i * TICK < seconds; i++) {
      const t = (i * TICK) % every
      f.swing = t < BLOW.swing ? t : -1
      turns.begin()
      const step = turns.next(f, el, TICK)
      if (step >= 0) {
        if (last < 0) shown.push(step)
        else expect(step, 'a blow is not left for another in the middle').toBe(last)
        if (last >= 0) expect(turns.shown[0]).toBeGreaterThan(share)
        share = turns.shown[0]
        expect(share).toBeLessThan(BLOW.swing)
      } else gaps++
      last = step
    }
    return { shown, gaps }
  }

  test('a soldier goes through the chain, a neighbour is elsewhere in it', () => {
    const a = play(man({ key: 5 }), 'fire', 1.1, 6 * 1.1)
    const b = play(man({ key: 6 }), 'fire', 1.1, 6 * 1.1)
    expect(a.shown).toEqual([0, 1, 2, 3, 4, 0])
    expect(b.shown).toEqual([1, 2, 3, 4, 0, 1])
  })

  test('struck again too soon, the next blow waits for the end of this one', () => {
    // the finisher of Stone takes 0.92 s, and inside the walls somebody may strike again after 0.62
    const { shown, gaps } = play(man({ key: 1, role: 'breacher' }), 'earth', 0.65, 12)
    expect(shown.length).toBeGreaterThan(10)
    expect(gaps, 'a picture without a blow between any two').toBeGreaterThanOrEqual(shown.length - 1)
  })

  test('who walks on, is hit after the blow or falls leaves it', () => {
    for (const [more, still] of [[{}, true], [{ pace: 2 }, false], [{ hitT: 0.1 }, false], [{ alive: false }, false]] as const) {
      const turns = new Turns()
      const f = man({ key: 4 }) // the finisher, 0.92 s
      f.swing = 0
      expect(turns.next(f, 'earth', TICK)).toBe(4)
      Object.assign(f, { swing: -1 }, more)
      expect(turns.next(f, 'earth', TICK) === 4, JSON.stringify(more)).toBe(still)
    }
  })

  test('there is always room for who is there', () => {
    const turns = new Turns()
    for (let wave = 0; wave < 6; wave++) {
      for (let i = 0; i < 40; i++) turns.begin()
      for (let k = 0; k < 400; k++) expect(turns.next(man({ key: 1 + wave * 400 + k, swing: 0 }), 'water', TICK)).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('the blows on the real fighters', () => {
  test('each of the five is a blow of its own, on the spot, out of the guard', { timeout: 120_000 }, async () => {
    for (const [el, { baked: b, striker }] of men) {
      const before = vatOf(b).slice()
      const spans = structuredClone(b.spans)
      const grips = b.grips.slice()
      const blows = (await takeBlows(b, el, striker))!
      expect(blows, el).not.toBeNull()
      expect(vatOf(b).subarray(0, before.length).every((v, i) => v === before[i]), 'what was there is as it was').toBe(true)
      expect(b.grips.subarray(0, grips.length).every((v, i) => v === grips[i])).toBe(true)
      expect(b.spans).toEqual(spans)
      expect(blows).toHaveLength(CHAIN)
      const peaks: THREE.Vector3[][] = []
      blows.forEach(({ span, dur }, s) => {
        const what = `${el} ${s}`
        expect(dur * ARMY.bakeFps, what).toBeCloseTo(span.frames - 1, 6)
        const at = span.start + Math.round((COMBOS[el][s].hitAt / COMBOS[el][s].dur) * (span.frames - 1))
        const limbs: readonly Joint[] = isKick(el, s) ? ['foot_l', 'foot_r'] : ['hand_l', 'hand_r']
        // the limb that strikes goes out (or down, for a slam) as the blow lands
        let reach = 0
        for (const l of limbs) for (let f = at - 1; f <= at + 1; f++) reach = Math.max(reach, joint(b, f, l).distanceTo(joint(b, span.start, l)))
        expect(reach, `${what}: ${reach.toFixed(2)} m`).toBeGreaterThan(0.25)
        let low = Infinity
        let away = 0
        let jump = 0
        for (let f = 0; f < span.frames; f++) {
          const p = joint(b, span.start + f, 'pelvis')
          away = Math.max(away, Math.sqrt(p.x * p.x + p.z * p.z))
          for (const j of JOINTS) {
            const q = joint(b, span.start + f, j)
            expect(Number.isFinite(q.x + q.y + q.z), what).toBe(true)
            low = Math.min(low, q.y)
            if (f) jump = Math.max(jump, q.distanceTo(joint(b, span.start + f - 1, j)))
          }
        }
        expect(low, `${what}: nothing under the ground`).toBeGreaterThan(-0.05)
        expect(away, `${what}: over the spot (${away.toFixed(2)} m)`).toBeLessThan(0.75)
        expect(jump, `${what}: ${jump.toFixed(2)} m from one picture to the next`).toBeLessThan(1.7)
        for (let w = 0; w < 3; w++) {
          const m = new THREE.Matrix4().fromArray(b.grips, (at * GRIPS + w) * 16)
          expect(m.determinant(), `${what}: grip ${w}`).toBeCloseTo(1, 3)
        }
        peaks.push(JOINTS.map((j) => joint(b, at, j)))
      })
      for (let p = 0; p < CHAIN; p++) for (let q = 0; q < p; q++) {
        const apart = Math.max(...peaks[p].map((v, i) => v.distanceTo(peaks[q][i])))
        expect(apart, `${el}: ${p} and ${q} look alike`).toBeGreaterThan(0.2)
      }
      learned.set(el, blows)
    }
  })

  test("another body's soldier is left alone", async () => {
    const s = soldier(fighter('fire'), 'fire')
    const was = vatOf(s.baked)
    expect(await takeBlows(s.baked, 'fire', soldier(fighter('earth'), 'earth').striker)).toBeNull()
    expect(vatOf(s.baked)).toBe(was)
  })
})
const learned = new Map<ElementId, readonly Blow[]>()

describe('in a siege', () => {
  const siege = Stage3.prototype as unknown as { init(): void; draw(...a: unknown[]): void; dispose(): void; figure(f: Figure, dt: number): void }
  const NAMES = ['init', 'draw', 'dispose', 'figure'] as const

  test('the crowd shows the blow, and everything is given back', async () => {
    const real = Object.fromEntries(NAMES.map((n) => [n, siege[n]])) as unknown as typeof siege
    // (as `ai-soldier-realism-armies` draws a siege's soldiers; the siege round them is not needed)
    const march = new March()
    const flash = [1, 0.5, 0.2]
    const level = (): number => 0
    const o: Record<'attacker' | 'defender', FactionId> = { attacker: 'flame', defender: 'stone' }
    let during = ''
    let told = true
    siege.init = () => {}
    siege.dispose = () => {}
    siege.draw = () => {}
    siege.figure = function (f) {
      const el = toElement(o[f.side])
      const b = bakedOf(crowd, el)!
      if (told) during = `${b.spans.punch.start} ${f.swing.toFixed(3)}`
      march.draw(crowd, el, f, level, flash)
    }
    const host = Object.assign(Object.create(siege) as typeof siege, { h: { crowd }, match: { o } })
    const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 500)
    camera.position.set(0, 3, -9)
    camera.lookAt(0, 1, 0)
    camera.updateMatrixWorld()
    const { undo, learned: learn } = teach(async (el) => men.get(el)!.striker)
    const picture = (list: readonly Figure[]): void => {
      march.begin(TICK)
      crowd.begin(camera)
      host.draw(TICK)
      for (let i = 0; i < list.length; i++) host.figure(list[i], TICK)
    }
    const f = man()
    const fire = bakedOf(crowd, 'fire')!
    const spans = structuredClone(fire.spans)
    f.swing = 0.1
    picture([f])
    expect(during, 'until they have learned it they have their one punch').toBe(`${spans.punch.start} 0.100`)

    host.init()
    const blows = (await learn(crowd, 'fire'))!
    expect(await learn(crowd, 'fire'), 'once').toBe(blows)
    await learn(crowd, 'earth')
    f.swing = -1
    // (what is left of that punch flows out)
    for (let i = 0; i < 30; i++) picture([f])
    const seen = new Set<number>()
    for (let i = 0; i < 60 * 9; i++) {
      const t = (i * TICK) % 1.1
      f.swing = t < BLOW.swing ? t : -1
      const swing = f.swing
      picture([f])
      expect(f.swing, "the siege's own clock is not touched").toBe(swing)
      const [p] = march.shown(f.key)!
      blows.forEach(({ span }, s) => void (p >= span.start && p < span.start + span.frames && seen.add(s)))
      expect(p >= spans.punch.start && p < spans.punch.start + spans.punch.frames, 'the old punch').toBe(false)
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4])
    expect(fire.spans).toEqual(spans)
    // a champion fights as before
    picture([man({ key: -3, swing: 0.2 })])
    expect(during).toBe(`${spans.punch.start} 0.200`)

    // garbage: 120 soldiers at it
    const list = Array.from({ length: 120 }, (_, k) => man({ key: k + 1, side: k % 2 ? 'attacker' : 'defender', role: (['vanguard', 'shieldbearer', 'ranged', 'breacher'] as const)[k % 4], x: (k % 12) - 6, z: Math.floor(k / 12) }))
    let i = 0
    const frame = (): void => {
      i++
      for (let k = 0; k < list.length; k++) {
        const t = (i * TICK + k * 0.09) % 1.15
        list[k].swing = t < BLOW.swing ? t : -1
      }
      picture(list)
    }
    const heap = (): number => process.memoryUsage().heapUsed
    const cost = (): number => {
      for (let n = 0; n < 3000; n++) frame()
      const runs: number[] = []
      for (let r = 0; r < 31; r++) {
        const h = heap()
        for (let n = 0; n < 100; n++) frame()
        const left = (heap() - h) / 100
        if (left >= 0) runs.push(left)
      }
      return runs.sort((p, q) => p - q)[runs.length >> 1]
    }
    told = false
    const bytes = cost()
    undo()
    const without = cost()
    told = true
    console.log(`120 soldiers striking: ${bytes.toFixed(0)} bytes a picture, ${without.toFixed(0)} without the blows`)
    expect(bytes).toBeLessThan(6000)
    expect(bytes - without).toBeLessThan(2000)
    picture([Object.assign(f, { swing: 0.3 })])
    expect(during, 'gone').toBe(`${spans.punch.start} 0.300`)
    for (const n of NAMES) siege[n] = real[n]
  })

  test('the plugin puts itself in and takes itself out', () => {
    const was = NAMES.map((n) => siege[n])
    for (const w of was) expect(typeof w, 'Stage3 still draws one soldier at a time').toBe('function')
    const off = plugin.mount!({} as never) as () => void
    NAMES.forEach((n, k) => expect(siege[n]).not.toBe(was[k]))
    off()
    NAMES.forEach((n, k) => expect(siege[n]).toBe(was[k]))
    release()
  })
})
