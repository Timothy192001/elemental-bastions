import { describe, expect, it, vi } from 'vitest'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as T from 'three'
import { madeUp, Stage3, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { SiegeCutscene } from '../src/bases/siege/cutscene/index.ts'
import { PostFX } from '../src/game/post.ts'
import type { FeatureContext } from '../src/features/types.ts'
import plugin, { direct } from '../src/features/siege-bf-intro-flyover/register.ts'
import { RETURN, SECONDS } from '../src/features/siege-bf-intro-flyover/flight.ts'

vi.mock('../src/bases/siege/cutscene/overlay.ts', () => ({
  showOverlay: () => ({ title() {}, canSkip() {}, remove() {} }),
}))

function field(side: 'attacker' | 'defender' = 'attacker', still = false, aspect = 844 / 390) {
  const scene = new T.Scene()
  scene.fog = new T.Fog(0xabbaac, 120, 440)
  scene.add(new T.DirectionalLight())
  const camera = new T.PerspectiveCamera(58, aspect, 0.12, 700)
  const hero = { x: 0, z: 0, mv: { vx: 0, vz: 0 }, yaw: 0 }
  const events: string[] = []
  let people = 0
  const host = {
    scene, camera, hero: () => hero, reduceMotion: () => still, surfaceAt: () => 0, tier: () => 'high',
    gameCamera(eye: T.Vector3, aim: T.Vector3) {
      eye.set(0, 3, hero.z - 7)
      aim.set(0, 1.4, hero.z)
    },
    crowd: {
      prepare: async () => true, clipLengths: () => null,
      add(_id: string, _x: number, _y: number, _z: number, _yaw: number, size: number) {
        if (size !== 1) throw Error('scale')
        people++
        return true
      },
    },
    audio: { event: (id: string) => events.push(id) }, music: { setMood() {} },
    play: () => events.push('play'),
  } as unknown as Stage3Host
  const stage = new Stage3(madeUp(side, 'flame', 'stone'), host)
  Object.assign(stage, { hud: { show() {} } })
  hero.z = stage.spawn.z
  const start = () => {
    ;(stage as unknown as { walkUp(): void }).walkUp()
    return stage.cutscene!
  }
  return { scene, camera, hero, stage, start, events, host, people: () => people }
}

const mount = (mode = 'siege') => plugin.mount!({ mode } as FeatureContext) as () => void

describe('War Gate flight', () => {
  it.each([844 / 390, 390 / 844])('tracks the marching host, clears the works and reaches the real camera at aspect %f', aspect => {
    const end = mount()
    const { scene, camera, hero, start, stage, events } = field('attacker', false, aspect)
    const cut = start()
    try {
      expect(cut).toBeInstanceOf(SiegeCutscene)
      expect(cut.times.total).toBe(SECONDS)
      expect(camera.position.z).toBeLessThan(stage.match.ground.field.camp.minZ)
      expect(camera.position.y).toBeGreaterThan(20)
      const last = camera.position.clone()
      let cuts = 0
      for (let i = 1; i <= 695; i++) {
        cut.update(1 / 60)
        if (camera.position.distanceTo(last) > 1) cuts++
        last.copy(camera.position)
        expect(camera.position.y).toBeGreaterThan(2)
        expect(camera.matrixWorld.elements.every(Number.isFinite)).toBe(true)
        if (i === 174) expect(last.y).toBeLessThan(6)
        if (i === 522) expect(last.y).toBeGreaterThan(10)
      }
      expect(cuts).toBe(1)
      expect(last.distanceTo(new T.Vector3(0, 3, hero.z - 7))).toBeLessThan(0.01)
      cut.update(0.02)
      expect(camera.fov).toBe(58)
      expect(hero.z).toBe(stage.spawn.z)
      expect(hero.mv.vz).toBe(0)
      expect(events).toEqual(['drums', 'horn', 'play'])
      expect(stage.cutscene).toBeNull()
      expect(scene.children).toHaveLength(1)
    } finally { end() }
  })

  it('keeps the one second guard, skips once and unwinds on either exit', () => {
    const before = PostFX.prototype.render
    const walk = Stage3.prototype['walkUp']
    const end = mount()
    const a = field()
    const cut = a.start()
    cut.update(0.9)
    cut.skip()
    expect(cut.active).toBe(true)
    cut.update(0.11)
    cut.skip()
    cut.skip()
    expect(a.events).toEqual(['drums', 'play'])
    expect(a.camera.position.z).toBe(a.stage.spawn.z - 7)
    expect(PostFX.prototype.render).toBe(before)
    const b = field()
    b.start().dispose()
    expect(b.events).toEqual(['drums'])
    expect(b.scene.children).toHaveLength(1)
    end()
    expect(Stage3.prototype['walkUp']).toBe(walk)
    expect(PostFX.prototype.render).toBe(before)
  })

  it('leaves defending, and any other mode, alone', () => {
    for (const mode of ['siege', 'duel', 'city', 'stand', 'assault']) {
      const end = mount(mode)
      const cut = field(mode === 'siege' ? 'defender' : 'attacker').start()
      expect(cut.times.total).toBe(8)
      expect(cut.film).toBe(SiegeCutscene.prototype['film'])
      cut.dispose()
      end()
    }
  })

  it('cuts between five locked cameras with motion reduced', () => {
    const end = mount()
    const { camera, start } = field('attacker', true)
    const cut = start()
    const shots = new Set<string>()
    for (let i = 0; i < 115; i++) {
      cut.update(0.1)
      shots.add(camera.matrixWorld.elements.join())
    }
    expect(shots.size).toBe(5)
    cut.dispose()
    end()
  })

  it('uses the shared crowd, with fallback parapets only when needed', () => {
    for (const installed of [false, true]) {
      const a = field()
      const cut = a.start()
      const paths = installed ? { '../siege-bf-trench-lines/register.ts': async () => ({}) } : {}
      direct(cut as unknown as Parameters<typeof direct>[0], a.stage.match, a.host, paths)
      cut.update(SECONDS / 2)
      cut.draw()
      expect(a.people() > 0).toBe(!installed)
      const works = a.scene.getObjectByName('flyover-earthworks')
      expect(!!works).toBe(!installed)
      const textures = new Set<T.Texture>()
      works?.children.forEach(mesh => {
        const m = mesh as T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>
        expect(m.count).toBeLessThanOrEqual(m.instanceMatrix.count)
        expect(m.boundingSphere?.radius).toBeGreaterThan(0)
        const texture = m.material.map!
        expect(texture.generateMipmaps).toBe(true)
        expect(m.material.bumpMap).toBe(texture)
        textures.add(texture)
        const n = m.geometry.attributes.normal
        expect(m.geometry.attributes.color.count).toBe(n.count)
        for (let i = 0; i < n.count; i++) expect(new T.Vector3().fromBufferAttribute(n, i).lengthSq()).toBeGreaterThan(0.9)
      })
      expect(textures.size).toBe(installed ? 0 : 1)
      for (const map of textures) map.addEventListener('dispose', () => textures.delete(map))
      cut.update((RETURN - 0.49) * SECONDS)
      expect(works?.visible).toBeFalsy()
      cut.dispose()
      expect(textures.size).toBe(0)
    }
  })

  it('keeps the flight, air and manned works within the frame budget', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc')
    const end = mount()
    const cut = field().start()
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        cut.t = i % 680 / 60
        cut['film']()
        cut.draw()
      }
    }
    run(5000)
    let least = Infinity
    for (let pass = 0; pass < 4; pass++) {
      gc()
      const before = process.memoryUsage().heapUsed
      run(680)
      const used = process.memoryUsage().heapUsed - before
      if (used >= 0) least = Math.min(least, used / 680)
    }
    cut.dispose()
    end()
    console.info('flight bytes per tick', Math.round(least))
    expect(least).toBeLessThan(2000)
  })
})

describe('the final picture', () => {
  it.each([['low', false], ['medium', false], ['high', false], ['high', true]] as const)('borrows depth only on High and restores the lighting (%s, still %s)', (tier, still) => {
    const end = mount()
    const a = field('attacker', still)
    const sun = a.scene.children[0] as T.DirectionalLight
    const position = sun.position.clone()
    const cut = a.start()
    const depthTexture = new T.DepthTexture(16, 16)
    const passes = [{}, { depthTexture }]
    const composer = {
      passes,
      insertPass(p: object, index: number) { passes.splice(index, 0, p) },
      removePass(p: object) { passes.splice(passes.indexOf(p), 1) },
      render() {
        expect(sun.position.equals(position)).toBe(false)
        expect(a.scene.fog?.color.getHex()).toBe(0xd5b18b)
        if (tier === 'high' && !still) {
          expect(passes[2].uniforms.zBuffer.value).toBe(depthTexture)
          expect(passes).toHaveLength(3)
        } else expect(passes).toHaveLength(2)
      },
    }
    const post = Object.assign(Object.create(PostFX.prototype), { tier, scene: a.scene, camera: a.camera, composer })
    try {
      post.render()
      post.render()
      expect(sun.position.equals(position)).toBe(true)
      expect(a.scene.fog?.color.getHex()).toBe(0xabbaac)
    } finally {
      cut.dispose()
      end()
    }
    expect(passes).toHaveLength(2)
  })
})

it('frames the manned flank clear of the rally tent on an extended approach', () => {
  const end = mount()
  const a = field()
  const camp = a.stage.match.ground.field.camp
  camp.maxZ -= 17
  a.hero.z = camp.maxZ + 6
  const cut = a.start()
  try {
    expect(a.scene.getObjectByName('flyover-camp')?.children.length).toBeGreaterThan(0)
    cut.update(SECONDS / 2)
    const eye = a.camera.position
    const target = new T.Vector3(11, 1.35, -121).project(a.camera)
    expect(eye.x).toBeGreaterThan(0)
    expect(Math.abs(target.x)).toBeLessThan(0.5)
    expect(Math.abs(target.y)).toBeLessThan(0.65)
    cut.skip()
    expect(a.scene.getObjectByName('flyover-camp')).toBeUndefined()
  } finally {
    cut.dispose()
    end()
  }
})
