import { readFileSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { markParts, keepParts } from '../src/game/body-parts.ts'
import { CaptainLod, makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { lightFace } from '../src/game/hero-skin.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import { Eyes } from '../src/features/astra-face-realism/motion.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import plugin from '../src/features/astra-lifelike-eyes-gaze-blink/register.ts'
import { Gaze } from '../src/features/astra-lifelike-eyes-gaze-blink/gaze.ts'
import type { FeatureContext } from '../src/features/types.ts'

// Measure the actual skinned pupils independently of the browser camera.
// Once the head transform is removed, only local eye movement should remain.
function checkSprint(root: THREE.Group, eyes: THREE.SkinnedMesh, face: HeroFace, rest: THREE.BufferGeometry) {
  const lib = fighter('fire')
  const drive = new MotionDrive(new MotionBody(root, lib.rest, lib), 'fire')
  const holder = new THREE.Group().add(root)
  const head = eyes.skeleton.getBoneByName('Head')!
  const bind = eyes.skeleton.boneInverses[eyes.skeleton.bones.indexOf(head)].clone().multiply(eyes.bindMatrix)
  const { uv, position } = eyes.geometry.attributes
  const pupils = [-1, 1].map(side => {
    let index = -1, best = Infinity
    for (let i = 0; i < uv.count; i++) {
      if (side * position.getX(i) <= 0) continue
      const d = Math.abs(uv.getX(i) - 0.5) + Math.abs(uv.getY(i) - 0.5)
      if (d < best) { index = i; best = d }
    }
    expect(best).toBeLessThan(0.05)
    return { index, center: new THREE.Vector3().fromBufferAttribute(rest.attributes.position, index) }
  })
  const state = makeCaptainState()
  const actual = new THREE.Vector3(), expected = new THREE.Vector3()
  const dt = 1 / 60
  let error = 0, excursion = 0
  for (const calm of [true, false]) {
    state.calm = calm
    state.speed = calm ? 5.15 : 6.96
    state.foeDist = calm ? Infinity : 4
    for (let i = 0; i < 120; i++) {
      holder.position.z += state.speed * dt
      holder.updateMatrixWorld(true)
      drive.wish(0, 1, true)
      drive.follow(holder.matrixWorld.elements, dt)
      state.lookYaw = 0.4 * Math.sin(i * 0.08)
      drive.update(dt, state)
      face.update(dt, state)
      holder.updateMatrixWorld(true)
      for (const { index, center } of pupils) {
        eyes.getVertexPosition(index, actual).applyMatrix4(eyes.matrixWorld)
        expected.fromBufferAttribute(position, index)
        excursion = Math.max(excursion, expected.distanceTo(center))
        expected.applyMatrix4(bind).applyMatrix4(head.matrixWorld)
        error = Math.max(error, actual.distanceTo(expected))
      }
    }
  }
  // The gaze must move within the socket, with less than 0.1 mm of drift.
  expect(excursion).toBeGreaterThan(0.001)
  expect(excursion).toBeLessThan(0.005)
  expect(error).toBeLessThan(0.0001)
}

function rig() {
  const root = new THREE.Group()
  const neck = new THREE.Bone(), head = new THREE.Bone()
  head.name = 'Head'
  root.add(neck)
  neck.add(head)
  const eyes = new THREE.SkinnedMesh()
  root.add(eyes)
  // A rotated rest joint must not steer the eyes.
  head.rotation.x = 0.45
  root.updateMatrixWorld(true)
  eyes.bind(new THREE.Skeleton([neck, head]))
  const gaze = new Gaze(root, eyes, 13)
  const clock = new FaceClock(13)
  const state = makeCaptainState()
  const w = clock.weights
  function aim(quiet = false) {
    for (let i = 0; i < 40; i++) {
      w.yaw = w.pitch = 0
      w.lid = 0.16
      gaze.step(clock, 1 / 60, state, quiet)
    }
    return gaze.output.yaw
  }
  return { root, neck, state, gaze, clock, w: gaze.output, aim }
}

describe(plugin.label, () => {
  it('tracks the residual angle after the head and chest turn, including across the rear wrap', () => {
    const { aim, state, neck, root, w } = rig()
    state.foeDist = 5
    root.rotation.y = -2
    state.lookYaw = 0.8
    state.twist = -0.1
    expect(aim()).toBeCloseTo(0.22)
    neck.rotation.y = 0.6
    expect(aim()).toBeCloseTo(0.1, 3)
    neck.rotation.y = 0.7
    expect(aim()).toBeCloseTo(0)
    state.lookYaw = -0.8
    neck.rotation.y = 0
    expect(aim()).toBeCloseTo(-0.22)
    state.foeDist = Infinity
    state.twist = 0
    state.speed = 8
    for (const a of [3.13, -3.13]) {
      state.lookYaw = a
      expect(aim()).toBeCloseTo(0)
    }
    neck.rotation.x = 0.2
    state.lookYaw = 0.12
    expect(aim()).toBeGreaterThan(0.11)
    expect(w.pitch).toBeCloseTo(0.085)
    expect(aim(true)).toBe(0)
    expect(w.pitch).toBe(0)
  })

  it.each([true, false])('keeps one seeded blink rhythm, a longer release, doubles and small saccades (fitted lids: %s)', fitted => {
    const { clock, state, w, gaze } = rig()
    const lids = new Eyes(13, 'fire')
    const gaps: number[] = []
    let peak = 0, last = -1, doubles = 0, closed = false, start = -1
    for (let i = 0; i < 14400; i++) {
      const dt = 1 / 60
      const before = clock.blinks
      clock.step(dt, state)
      if (fitted) lids.step(clock, dt, false)
      gaze.step(clock, dt, state, false)
      peak = Math.max(peak, Math.abs(w.yaw))
      if (clock.blinks !== before) start = i
      if (w.lid > 0.99 && !closed) {
        if (last >= 0 && i - last < 30) doubles++
        else {
          if (last >= 0) gaps.push((i - last) * dt)
          last = i
        }
      }
      closed = w.lid > 0.99
      if (start >= 0 && i - start === 4) expect(w.lid).toBe(1)
      if (start >= 0 && i - start === 9) expect(w.lid).toBeGreaterThan(0.25)
    }
    expect(gaps.length).toBeGreaterThan(40)
    expect(Math.min(...gaps)).toBeGreaterThan(2)
    expect(Math.max(...gaps)).toBeLessThan(6)
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(1)
    expect(doubles).toBeGreaterThan(0)
    expect(doubles).toBeLessThan(gaps.length / 3)
    expect(peak).toBeGreaterThan(0.02)
    expect(peak).toBeLessThan(0.07)
    state.alive = false
    for (let i = 0; i < 60; i++) {
      clock.step(1 / 60, state)
      if (fitted) lids.step(clock, 1 / 60, false)
      gaze.step(clock, 1 / 60, state, false)
    }
    expect(w.lid).toBeGreaterThan(0.99)
    expect(w.yaw).toBe(0)
  })

  it('covers the pupil even if a slow frame crosses peak closure', () => {
    const { clock, state, w, gaze } = rig()
    clock.blinks++
    gaze.step(clock, 0.1, state, false)
    clock.weights.lid = 0.55
    gaze.step(clock, 0.1, state, false)
    expect(w.lid).toBe(1)
    expect(w.lower).toBe(0)
  })

  it('captures both closures at 10 Hz even in a preview with no heading', () => {
    const { clock, gaze, w } = rig()
    const preview = { foeDist: Infinity }
    let doubles = 0
    for (let i = 0; i < 64; i++) {
      clock.blinks++
      for (let frame = 0; frame < 10; frame++) {
        gaze.step(clock, 0.1, preview, false)
        if (frame === 1) expect(w.lid).toBe(1)
        if (frame === 3 && w.lid === 1) doubles++
      }
    }
    expect(doubles).toBeGreaterThan(0)
    expect(doubles).toBeLessThan(16)
    expect(w.yaw).toBeCloseTo(0)
    expect(w.pitch).toBeCloseTo(0)
  })

  it('keeps both pupils on the head through Base and combat sprints and restores the previous layers', async () => {
    vi.stubGlobal('self', globalThis)
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
    const ctx = { mode: 'city', paused: false } as FeatureContext
    const off = realism.mount!(ctx) as () => void
    const find = HeroFace.find, pose = FaceClock.prototype.step, read = CaptainLod.prototype.parts
    const stop = plugin.mount!(ctx) as () => void
    let material: THREE.Material | undefined
    try {
      const bytes = readFileSync('public/models/forge/fighters/fire.glb')
      const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
      sculptHero(scene)
      const get = (name: string) => scene.getObjectByName(name) as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>
      const eyes = get('Eyes'), skin = get('Skin')
      material = eyes.material
      lightFace(skin.material)
      lightFace(eyes.material)
      const lod = new CaptainLod(scene)
      Object.assign(lod, { meshes: [skin, eyes].map(mesh => ({ mesh, geos: [mesh.geometry] })) })
      lod.parts()
      lod.parts()
      keepParts(scene, markParts([skin, eyes, get('Lashes'), get('Brows')]))
      const original = eyes.geometry
      const face = HeroFace.find(scene, 13)!
      const s = makeCaptainState()
      s.lookYaw = 0.6
      s.foeDist = 3
      const q = get('Head').quaternion.clone()
      for (let i = 0; i < 30; i++) face.update(1/60, s)
      expect(face.clock.step(0, s).yaw).toBeGreaterThan(0.15)
      const positions = eyes.geometry.attributes.position
      const mid = positions.getX(0)
      s.lookYaw = -0.6
      for (let i = 0; i < 30; i++) face.update(1/60, s)
      expect(face.clock.step(0, s).yaw).toBeLessThan(-0.15)
      expect(positions.getX(0)).not.toBe(mid)
      expect(eyes.geometry.attributes.position).toBe(positions)
      expect(get('Head').quaternion.equals(q)).toBe(true)
      expect(eyes.material).toBe(material)
      const shader = { ...THREE.ShaderLib.physical, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
      material.onBeforeCompile(shader, null as never)
      expect(shader.fragmentShader.match(/float limbal =/g)).toHaveLength(1)
      expect(shader.fragmentShader).toContain('float limbus')
      expect(shader.fragmentShader.indexOf('float limbal')).toBeLessThan(shader.fragmentShader.indexOf('#include <lights_physical_fragment>'))
      expect(shader.fragmentShader).toContain('reflect(-V, normal)')
      expect(shader.uniforms.uIrisDetail).toBeDefined()
      expect(material.customProgramCacheKey()).toContain('cornea')
      checkSprint(scene, eyes, face, original)
      face.dispose()
      expect(eyes.geometry).toBe(original)
    } finally {
      stop()
      expect(HeroFace.find).toBe(find)
      expect(FaceClock.prototype.step).toBe(pose)
      expect(CaptainLod.prototype.parts).toBe(read)
      expect(material?.customProgramCacheKey()).not.toContain('cornea')
      off()
      vi.unstubAllGlobals()
    }
  })

  it('reuses the gaze and blink state on a moving skeleton', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc')
    const { gaze, clock, neck } = rig()
    // Prepare the animator's inputs once. Rewriting fractional fields on
    // the clock's keyed record can box numbers on Node 22, even though
    // the gaze layer only reads them. Keep the live joint moving.
    const w = clock.weights
    w.lid = 0.15
    w.lower = 0.18
    w.yaw = 0.02
    w.pitch = 0.007
    const frames = Array.from({ length: 240 }, (_, i) => {
      const angle = i * Math.PI / 120
      return {
        pose: new THREE.Euler(0.05 * Math.cos(angle), 0.1 * Math.sin(2 * angle), 0),
        state: { speed: 7, foeDist: i < 120 ? Infinity : 5, lookYaw: 0.45 * Math.sin(angle), twist: 0 },
      }
    })
    const out = gaze.output
    function run(n: number) {
      for (let i = 0; i < n; i++) {
        const index = i % frames.length
        if (index === 0) clock.blinks++
        const frame = frames[index]
        neck.quaternion.setFromEuler(frame.pose, false)
        gaze.step(clock, 1 / 60, frame.state, false)
      }
    }
    run(5)
    expect(out.lid).toBe(1)
    run(60)
    expect(out.yaw).toBeGreaterThan(0.15)
    run(180)
    expect(out.yaw).toBeLessThan(-0.15)
    run(40000)
    let best = Infinity
    for (let i = 0; i < 5; i++) {
      gc()
      const before = process.memoryUsage().heapUsed
      run(8000)
      const bytes = (process.memoryUsage().heapUsed - before) / 8000
      if (bytes >= 0) best = Math.min(best, bytes)
    }
    console.log('Eye motion bytes per tick', best.toFixed(2))
    expect(gaze.output).toBe(out)
    expect(w).toMatchObject({ lid: 0.15, lower: 0.18, yaw: 0.02, pitch: 0.007 })
    expect(best).toBeLessThan(8)
  })
})
