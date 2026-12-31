// A soldier who is seen through takes what they carry with them (src/features/siege-weapons-in-sight): every thing is left out as
// far as its bearer, whoever left them out; it comes back with them; the drawing is given back; next to no garbage.
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { TROOP_ROLES } from '../src/bases/army/roster/index.ts'
import { CROWD_CLIPS, type ClipSpan, type CrowdClip } from '../src/game/army.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import type { Baked } from '../src/features/ai-soldier-realism-armies/refit.ts'
import { Arms, HOW } from '../src/features/siege-soldier-arms/arms.ts'
import { KITS, THINGS, type Thing } from '../src/features/siege-soldier-arms/rules.ts'
import plugin, { follow, type Bearers } from '../src/features/siege-weapons-in-sight/register.ts'

const N = 120
const DYE = Float32Array.of(1, 0, 0)

/** `N` soldiers of an element as crowd.ts keeps them, in its near list and its far one. */
function baked(): Baked {
  const spans = {} as Record<CrowdClip, ClipSpan>
  let frames = 0
  for (const c of CROWD_CLIPS) {
    spans[c] = { start: frames, frames: 10, loop: true }
    frames += 10
  }
  const grips = new Float32Array(frames * GRIPS * 16)
  for (let f = 0; f < frames; f++) for (let w = 0; w < GRIPS; w++) grips.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, w === 0 ? -0.3 : w === 1 ? 0.3 : 0, w === 2 ? 1.75 : 1.2, 0.2, 1], (f * GRIPS + w) * 16)
  const attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(320 * n), n)
  const bands = [0, 1].map(() => ({ meshes: [], matrix: attr(16), anim: attr(4), glow: attr(3), fade: attr(1), count: 0, tris: 0 }))
  for (const b of bands) for (let i = 0; i < 320; i++) new THREE.Matrix4().makeTranslation(i, 0, 0).toArray(b.matrix.array as Float32Array, i * 16)
  return { spans, dur: {}, bands, verts: 0, vatBytes: 0, grips } as unknown as Baked
}

let undo: (() => void) | null = null
afterEach(() => {
  undo?.()
  undo = null
})
function mounted() {
  const f = follow()
  undo = f.undo
  const arms = new Arms()
  arms.clear()
  const crowd = new Crowd(new THREE.Scene())
  return { arms, crowd, by: f.of(arms) as Bearers }
}
/** One picture: soldier `i` is of role `i` mod 4, every third of them far; `leave` then says who is left out, and how far. */
function picture(arms: Arms, crowd: Crowd, b: Baked, leave: (i: number) => number, n = N): void {
  b.bands[0].count = b.bands[1].count = 0
  arms.begin(1 / 60)
  for (let i = 0; i < n; i++) {
    const band = b.bands[i % 3 === 2 ? 1 : 0]
    const at = band.count++
    band.fade.array[at] = 0
    arms.how[HOW.pace] = 0
    arms.how[HOW.swing] = -1
    arms.how[HOW.struck] = 9
    arms.carry(b, band, at, i + 1, TROOP_ROLES[i & 3], DYE)
  }
  arms.end()
  // (between the drawing and the crowd's leaving, as `siege-clear-view` does)
  const at = [0, 0]
  for (let i = 0; i < n; i++) {
    const k = i % 3 === 2 ? 1 : 0
    b.bands[k].fade.array[at[k]++] = leave(i)
  }
  crowd.end()
}
const carries = (i: number, t: Thing): boolean => {
  const kit = KITS[TROOP_ROLES[i & 3]]
  return kit.main === t || (t === 'shield' && !!kit.shield) || (t === 'quiver' && !!kit.quiver)
}
const shareOf = (arms: Arms, t: Thing): THREE.InstancedBufferAttribute => (arms.group.children[THINGS.indexOf(t)] as THREE.InstancedMesh).geometry.getAttribute('aFade') as THREE.InstancedBufferAttribute

describe('weapons in sight', () => {
  it('leaves out everything as far as its bearer, near or far', () => {
    const { arms, crowd } = mounted()
    const leave = (i: number): number => Math.fround(i % 5 === 0 ? 0 : (i % 7) / 7)
    picture(arms, crowd, baked(), leave)
    for (const t of THINGS) {
      const want = Array.from({ length: N }, (_, i) => i).filter((i) => carries(i, t)).map(leave)
      expect(want.length, t).toBe(arms.count(t))
      expect(want.length, t).toBeGreaterThan(10)
      expect(Array.from(shareOf(arms, t).array.slice(0, want.length)), t).toEqual(want)
    }
  })

  it('brings it back with them, and says nothing to the card while nobody is left out', () => {
    const { arms, crowd } = mounted()
    const b = baked()
    const share = shareOf(arms, 'spear')
    const quiet = share.version
    picture(arms, crowd, b, () => 0)
    expect(share.version).toBe(quiet)
    picture(arms, crowd, b, () => 0.84)
    expect(share.array[0]).toBeCloseTo(0.84)
    const told = share.version
    expect(told).toBeGreaterThan(quiet)
    picture(arms, crowd, b, () => 0)
    expect(share.array[0]).toBe(0)
    expect(share.version).toBeGreaterThan(told)
    const back = share.version
    picture(arms, crowd, b, () => 0)
    expect(share.version).toBe(back)
  })

  it('follows a bearer who is another number in the next picture', () => {
    const { arms, crowd } = mounted()
    const b = baked()
    picture(arms, crowd, b, (i) => (i === 40 ? 0.5 : 0))
    picture(arms, crowd, b, (i) => (i === 4 ? 0.5 : 0), 60)
    const role = TROOP_ROLES[0]
    const share = shareOf(arms, KITS[role].main)
    expect(Array.from(share.array.slice(0, 15))).toEqual(Array.from({ length: 15 }, (_, k) => (k === 1 ? 0.5 : 0)))
  })

  it('is cut by the same grain as the crowd, in a shader of its own name, once', () => {
    const { arms } = mounted()
    arms.clear()
    const m = (arms.group.children[0] as THREE.InstancedMesh).material as THREE.MeshStandardMaterial
    const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
    m.onBeforeCompile(s as never, null as never)
    expect(s.vertexShader).toContain('vEbFade = aFade;')
    expect(s.vertexShader).toContain('aDye')
    expect(s.fragmentShader).toContain('ebDither() < vEbFade) discard;')
    expect(s.fragmentShader.match(/float ebDither\(\)/g)).toHaveLength(1)
    expect(m.customProgramCacheKey()).toBe('eb-siege-arms|in-sight')
  })

  it('leaves the weapons and the crowd as they were', () => {
    const now = () => [Arms.prototype.clear, Arms.prototype.dispose, Arms.prototype.end, (Arms.prototype as unknown as { put: unknown }).put, Crowd.prototype.end]
    const was = now()
    const leave = plugin.mount!(null as never) as () => void
    expect(now().every((f, i) => f !== was[i])).toBe(true)
    const arms = new Arms()
    arms.clear()
    picture(arms, new Crowd(new THREE.Scene()), baked(), () => 0.84)
    expect(shareOf(arms, 'spear').array[0]).toBeGreaterThan(0.8)
    leave()
    expect(now()).toEqual(was)
    expect(Math.max(...shareOf(arms, 'spear').array)).toBe(0)
  })

  it('costs next to no garbage for 120 soldiers', () => {
    const { arms, crowd, by } = mounted()
    const b = baked()
    picture(arms, crowd, b, (i) => (i & 1 ? 0.84 : 0))
    const run = (n: number): void => {
      for (let t = 0; t < n; t++) {
        for (let i = 0; i < 40; i++) by.took(0, i, b.bands[i & 1], i)
        by.follow()
      }
    }
    run(20000)
    const runs: number[] = []
    for (let k = 0; k < 41; k++) {
      const h = process.memoryUsage().heapUsed
      run(1000)
      const more = process.memoryUsage().heapUsed - h
      // (a batch the collector ran in says nothing)
      if (more >= 0) runs.push(more / 1000)
    }
    runs.sort((p, q) => p - q)
    const bytes = runs[runs.length >> 1]
    console.log(`siege-weapons-in-sight: ${bytes.toFixed(0)} bytes a picture for ${N}`)
    expect(runs.length).toBeGreaterThan(10)
    expect(bytes).toBeLessThan(200)
  })
})
