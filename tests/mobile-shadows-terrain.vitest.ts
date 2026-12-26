// Practice and the duels on a phone: a real sun shadow on every quality instead of a round dark spot, no light added and
// no shader changed in a fight, ground with relief and depth, and one owner for each thing the four visual features used
// to set twice. The quality governor is the game's own; only WebGL is a stand-in.
import { execFile } from 'node:child_process'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'

/** A renderer that counts what the shadow map would be drawn for. */
const gl = vi.hoisted(() => ({
  make: () => ({ shadowMap: { enabled: false, autoUpdate: true, needsUpdate: false, type: 0 }, domElement: null as unknown, compiled: 0, setPixelRatio() {}, setSize() {}, async compileAsync() { this.compiled++ } }),
}))
vi.mock('three', async (real) => {
  const three = await real<typeof import('three')>()
  class WebGLRenderer {
    shadowMap = gl.make().shadowMap
    info = { render: { calls: 0, triangles: 0 } }
    domElement = new EventTarget()
    debug = { checkShaderErrors: true }
    getContext(): object {
      return { isContextLost: () => false }
    }
    setPixelRatio(): void {}
    setSize(): void {}
    render(): void {}
    async compileAsync(): Promise<void> {}
    dispose(): void {}
    forceContextLoss(): void {}
  }
  class PMREMGenerator {
    fromScene(): object {
      return { texture: new three.Texture(), dispose() {} }
    }
    dispose(): void {}
  }
  return { ...three, WebGLRenderer, PMREMGenerator }
})

import type { BaseHero } from '../src/bases/hero/index.ts'
import { heroLook } from '../src/bases/hero/index.ts'
import { GROUND_DETAIL } from '../src/game/nature.ts'
import { PerfGovernor } from '../src/game/perf.ts'
import { SUN_SHADOW } from '../src/game/sun-shadow.ts'
import combat, { Combat } from '../src/features/astra-combat-realism/register.ts'
import { finish } from '../src/features/astra-visual-upgrade/finish.ts'
import unity from '../src/features/astra-visual-unity-v5/register.ts'
import { Dummy } from '../src/features/duel-practice-dummy/dummy.ts'
import { SPOT, STAND } from '../src/features/duel-practice-dummy/place.ts'
import { Shade } from '../src/features/duel-practice-dummy/shade.ts'
import { FLOOR, ROCKS, groundAt, groundShape, openAt, rockShape } from '../src/features/training-combos-dojo/canyon.ts'
import { Stage } from '../src/features/training-combos-dojo/stage.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { DUELS } from '../src/features/world-realism-v2/duel-shadow.ts'
import { DUEL_DEPTH, DUEL_SHADOW, LAYER_KEY } from '../src/features/world-realism-v2/looks.ts'
import realism from '../src/features/world-realism-v2/register.ts'

const FAR = 260
const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()!()
  vi.unstubAllGlobals()
})

/** A match's field as the game keeps it: its sun and sky, its round spots, a fighter, and its governor. */
function field() {
  const scene = new THREE.Scene()
  const renderer = gl.make() as unknown as THREE.WebGLRenderer
  const sun = new THREE.DirectionalLight(0xffeedd, 3)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { near: 1, far: FAR })
  const sky = new THREE.HemisphereLight(0xc5d7ea, 0x7a6246, 1)
  const spots = new THREE.MeshBasicMaterial({ transparent: true })
  spots.customProgramCacheKey = () => 'eb-blob'
  scene.add(sky, sun, new THREE.Mesh(new THREE.PlaneGeometry(), spots))
  const perf = new PerfGovernor(renderer, { light: sun, scene })
  const ctx = {
    scene, renderer, mode: 'menu', phase: 'play', element: 'earth', paused: false,
    hook: (name: string) => (name === 'perfInfo' ? { tier: perf.tier } : undefined),
  } as unknown as { -readonly [K in keyof FeatureContext]: FeatureContext[K] }
  cleanups.push(realism.mount!(ctx) as () => void)
  const enter = (mode: string): void => {
    ctx.mode = mode
    realism.onModeChange!(ctx, mode)
  }
  const seen = { cast: false, depth: 0, drawn: false, spot: 0, sun: 0, sky: 0, env: 0, ground: 0, bomb: 0, colour: 0, map: 0 }
  /** One picture, in three's own order: the scene's hook, the shadow map, the field, the scene's other hook. */
  const draw = () => {
    const args = [renderer, scene, new THREE.Camera(), null, null, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
    scene.onBeforeRender(...args)
    const { shadowMap } = renderer
    const cam = sun.shadow.camera
    Object.assign(seen, {
      cast: shadowMap.enabled && sun.castShadow && cam.far - cam.near > 100,
      drawn: shadowMap.enabled && (shadowMap.autoUpdate || shadowMap.needsUpdate),
      depth: cam.far - cam.near, spot: spots.opacity, sun: sun.intensity, sky: sky.intensity, env: scene.environmentIntensity,
      ground: GROUND_DETAIL.aoK.value, bomb: GROUND_DETAIL.bomb.value, colour: sun.color.getHex(), map: sun.shadow.mapSize.x,
    })
    shadowMap.needsUpdate = false
    scene.onAfterRender(...args)
    return seen
  }
  /** What is part of every lit shader's key. */
  const key = (): string => {
    let lights = 0
    scene.traverse((o) => void (lights += (o as THREE.Light).isLight ? 1 : 0))
    return [lights, sun.castShadow, renderer.shadowMap.enabled].join()
  }
  return { scene, renderer, sun, sky, spots, perf, ctx, enter, draw, key }
}

/** A touch phone, as `perf.ts` tells one: Auto starts at Medium. */
const phone = (): void => {
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q.includes('coarse') }), innerWidth: 844, innerHeight: 390, devicePixelRatio: 3 })
  vi.stubGlobal('navigator', { maxTouchPoints: 5 })
}
/** Slow frames until Auto has given everything up. */
const struggle = (perf: PerfGovernor): void => {
  for (let i = 0; i < 1500 && perf.tier !== 'low'; i++) perf.frame(0.06)
  expect(perf.tier).toBe('low')
}

describe('the sun goes on casting in Practice and the duels', () => {
  it('knows them all', () => {
    expect([...DUELS].sort()).toEqual(['duel', 'trial', 'trial2'])
  })

  for (const mode of DUELS) it(`${mode}: Auto falls to Low in the middle of a fight`, () => {
    phone()
    const f = field()
    expect(f.perf.tier).toBe('medium')
    f.enter(mode)
    let s = f.draw()
    expect([s.cast, s.drawn, s.map]).toEqual([true, true, DUEL_SHADOW.size.other])
    const key = f.key()
    struggle(f.perf)
    // the governor has shut the sun's box: nothing would be in the shadow map
    expect(f.sun.shadow.camera.far - f.sun.shadow.camera.near).toBeLessThan(0.01)
    s = f.draw()
    expect([s.cast, s.drawn, s.depth]).toEqual([true, true, FAR - 1])
    expect(f.sun.shadow.bias).toBeCloseTo(-0.03 / (FAR - 1), 8)
    // smaller there, and every other picture
    expect(s.map).toBe(DUEL_SHADOW.size.low)
    const drawn = Array.from({ length: 10 }, () => f.draw().drawn).filter(Boolean).length
    expect(drawn).toBe(10 / DUEL_SHADOW.every)
    // and no shader was made anew for it
    expect(f.key()).toBe(key)
  })

  it('Low picked by hand has them too, from the moment the mode is entered', () => {
    phone()
    const f = field()
    f.perf.setMode('low')
    expect([f.renderer.shadowMap.enabled, f.sun.castShadow]).toEqual([false, false])
    f.enter('duel')
    // (before the first picture, so that the load compiles the right shaders)
    const key = f.key()
    expect([f.renderer.shadowMap.enabled, f.sun.castShadow]).toEqual([true, true])
    // everything in the field at once, for what rises later must not stop the fight for a shader of its own
    expect((f.renderer as unknown as { compiled: number }).compiled).toBe(1)
    for (let i = 0; i < 6; i++) expect(f.draw().cast).toBe(true)
    expect(f.key()).toBe(key)
    f.enter('menu')
    expect([f.renderer.shadowMap.enabled, f.sun.castShadow]).toEqual([false, false])
  })

  it('leaves everything as the governor wants it for the next mode', () => {
    phone()
    const f = field()
    f.enter('duel')
    f.draw()
    struggle(f.perf)
    f.draw()
    f.enter('siege')
    const s = f.draw()
    expect([s.cast, s.drawn && s.depth > 1, s.spot]).toEqual([false, false, 1])
    expect(f.sun.shadow.mapSize.x).toBe(1024)
    // back up: its own far plane, drawn by itself
    f.perf.setMode('medium')
    expect([f.sun.shadow.camera.far, f.renderer.shadowMap.autoUpdate]).toEqual([FAR, true])
  })

  it('lets go when the quality rises again in the fight', () => {
    phone()
    const f = field()
    f.enter('duel')
    f.draw()
    struggle(f.perf)
    f.draw()
    f.perf.setMode('medium')
    const s = f.draw()
    expect([s.cast, s.drawn, s.map, f.renderer.shadowMap.autoUpdate]).toEqual([true, true, DUEL_SHADOW.size.other, true])
    f.enter('menu')
    expect([f.sun.shadow.camera.far, f.sun.castShadow, f.sun.shadow.mapSize.x]).toEqual([FAR, true, 1024])
  })

  it('the round spot gives way to the shadow, but not where the player switched shadows off', () => {
    phone()
    const f = field()
    f.enter('duel')
    expect(f.draw().spot).toBe(DUEL_SHADOW.stamp.other)
    struggle(f.perf)
    expect(f.draw().spot).toBe(DUEL_SHADOW.stamp.low)
    expect(SUN_SHADOW.blob.alpha * DUEL_SHADOW.stamp.low).toBeLessThan(0.25)
    expect(f.spots.opacity).toBe(1)
    f.sun.shadow.intensity = 0
    expect(f.draw().spot).toBe(1)
  })

  it('an army on Low keeps the cheap way', () => {
    phone()
    const f = field()
    struggle(f.perf)
    f.enter('siege')
    const s = f.draw()
    expect([s.cast, s.spot, s.map]).toEqual([false, 1, 1024])
  })
})

describe('ground with depth', () => {
  it('a duel has more sun, less light from all round and darker feet of walls; all of it only for the draw', () => {
    phone()
    const f = field()
    const was = [GROUND_DETAIL.aoK.value, GROUND_DETAIL.bomb.value]
    f.enter('siege')
    const plain = { ...f.draw() }
    f.enter('duel')
    const deep = { ...f.draw() }
    expect(deep.sun / deep.sky).toBeGreaterThan((plain.sun / plain.sky) * 1.3)
    expect(deep.env).toBeLessThan(plain.env)
    expect(deep.ground).toBe(DUEL_DEPTH.ground)
    // Low lays the ground's tiles bare, one like the next: not here
    GROUND_DETAIL.bomb.value = 0
    struggle(f.perf)
    expect(f.draw().bomb).toBeGreaterThan(0)
    expect(GROUND_DETAIL.bomb.value).toBe(0)
    GROUND_DETAIL.bomb.value = was[1]
    expect([GROUND_DETAIL.aoK.value, f.sun.intensity, f.sky.intensity, f.scene.environmentIntensity]).toEqual([was[0], 3, 1, 1])
  })

  it("the trials' ground is a canyon floor: level under the ring, banks and stacks behind it, dark where things meet it", () => {
    for (let x = -4.4; x <= 4.4; x += 0.4) for (let z = -3.4; z <= 3.4; z += 0.4) expect(Math.abs(groundAt(x, z) - FLOOR)).toBeLessThan(0.02)
    // nothing rises before the camera
    for (let x = -12; x <= 12; x += 1) for (let z = 5; z <= 20; z += 1) expect(groundAt(x, z)).toBeLessThan(0.1)
    const banks = Array.from({ length: 200 }, (_, i) => groundAt(-20 + (i % 40), -7 - Math.floor(i / 40) * 1.5))
    expect(Math.max(...banks) - Math.min(...banks)).toBeGreaterThan(1)
    const [r] = ROCKS
    expect(openAt(r.x + r.r, r.z)).toBeLessThan(0.6)
    expect(openAt(0, 12)).toBe(1)
    const all = [groundShape(), rockShape()]
    let triangles = 0
    for (const g of all) {
      g.computeBoundingBox()
      expect(Object.values(g.attributes).every((a) => Array.from(a.array).every(Number.isFinite))).toBe(true)
      triangles += (g.index ? g.index.count : g.attributes.position.count) / 3
    }
    expect(all[1].boundingBox!.max.y).toBeGreaterThan(6)
    expect(triangles).toBeLessThan(40_000)
  })
})

describe('the two practice screens of the city', () => {
  const hero = (): BaseHero => {
    const root = new THREE.Group()
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), { castShadow: true }))
    return { root, look: heroLook('stone', undefined), state: { hits: 0, parries: 0, staggers: 0, guardHits: 0 }, update() {}, strike() {}, dispose() {} } as unknown as BaseHero
  }

  it('their light is painted again when the phone gives the picture back, until they are closed', () => {
    vi.stubGlobal('innerWidth', 844)
    vi.stubGlobal('innerHeight', 390)
    vi.stubGlobal('devicePixelRatio', 3)
    const stage = new Stage({ faction: 'stone', canvas: {} as HTMLCanvasElement, light: true, sound() {} }, hero(), hero())
    const { scene, renderer } = { scene: stage['scene'], renderer: stage['renderer'] }
    const back = (): THREE.Texture | null => {
      renderer.domElement.dispatchEvent(new Event('webglcontextrestored'))
      return scene.environment
    }
    const first = scene.environment
    expect(first).toBeTruthy()
    const second = back()
    expect(second).toBeTruthy()
    expect(second).not.toBe(first)
    stage.dispose()
    expect(back()).toBe(second)
  })

  it('the trials cast real shadows on a phone, with the one sun they always had', () => {
    vi.stubGlobal('innerWidth', 844)
    vi.stubGlobal('innerHeight', 390)
    vi.stubGlobal('devicePixelRatio', 3)
    const stage = new Stage({ faction: 'stone', canvas: {} as HTMLCanvasElement, light: true, sound() {} }, hero(), hero())
    const scene = stage['scene']
    const lights: THREE.Light[] = []
    let casts = 0
    let receives = 0
    scene.traverse((o) => {
      if ((o as THREE.Light).isLight) lights.push(o as THREE.Light)
      if (!(o as THREE.Mesh).isMesh) return
      casts += Number(o.castShadow)
      receives += Number(o.receiveShadow)
    })
    const sun = lights.find((l): l is THREE.DirectionalLight => l instanceof THREE.DirectionalLight)!
    expect([lights.length, sun.castShadow, stage['renderer'].shadowMap.enabled]).toEqual([2, true, true])
    expect(sun.shadow.mapSize.x).toBeGreaterThanOrEqual(1024)
    expect(casts).toBeGreaterThan(5)
    expect(receives).toBeGreaterThan(5)
    const ground = scene.getObjectByName('dojo-canyon')!.children[0]
    expect([ground.receiveShadow, ground.castShadow]).toEqual([true, false])
    // the sun is the light there: what it does not reach is dark
    expect(sun.intensity).toBeGreaterThan(5 * lights.find((l) => l !== sun)!.intensity)
    stage.dispose()
  })

  it("the practice dummy takes the city's shadows where it has them, and brings the pair's own where it has none", () => {
    const scene = new THREE.Scene()
    const sun = new THREE.DirectionalLight(0xffffff, 2)
    sun.name = 'city-sun'
    sun.position.set(-20, 18, 9)
    const h = hero()
    h.root.position.set(STAND.x, 0, STAND.z)
    const d = new Dummy('stone', { calm: false, light: true })
    d.group.position.set(SPOT.x, 0, SPOT.z)
    const shade = new Shade(d.solid, h.root)
    d.onDraw = (r, s) => shade.look(r, s)
    scene.add(sun, sun.target, h.root, d.group, shade.mesh)
    scene.updateMatrixWorld()
    for (const o of d.solid) expect([o.castShadow, o.receiveShadow]).toEqual([true, true])

    let taken: THREE.Object3D[] = []
    const state = { enabled: false, target: null as unknown, clear: [new THREE.Color(0x123456), 1] as [THREE.Color, number] }
    const renderer = {
      shadowMap: { get enabled() { return state.enabled }, autoUpdate: true }, info: { autoReset: true }, state: { buffers: { depth: { setMask() {} } } },
      getRenderTarget: () => state.target, setRenderTarget: (t: unknown) => void (state.target = t),
      getClearAlpha: () => state.clear[1], getClearColor: (c: THREE.Color) => c.copy(state.clear[0]), clear() {},
      setClearColor: (c: THREE.ColorRepresentation, a: number) => void (state.clear = [new THREE.Color(c), a]),
      render: (s: THREE.Scene) => void (taken = [...s.children]),
    } as unknown as THREE.WebGLRenderer
    const picture = (): void => {
      for (const m of [d.solid[1], shade.mesh]) if (m.visible) m.onBeforeRender(renderer, scene, new THREE.PerspectiveCamera(), null as never, null as never, null as never)
    }
    picture()
    const u = shade.mesh.material.uniforms
    expect(taken).toEqual([...d.solid, h.root.children[0]])
    expect(u.uDark.value).toBeGreaterThan(0.4)
    // everything of the picture it is in the middle of is put back, and nobody has lost a parent
    expect([state.target, state.clear[0].getHex(), state.clear[1], renderer.info.autoReset, renderer.shadowMap.autoUpdate]).toEqual([null, 0x123456, 1, true, true])
    expect(h.root.children[0].parent).toBe(h.root)
    // it falls away from the sun: over the fighter's head and over their feet's far side lies the same point of the picture
    const at = (v: THREE.Vector3): THREE.Vector3 => v.applyMatrix4(u.uSun.value)
    const head = at(new THREE.Vector3(STAND.x, 1.8, STAND.z))
    const ground = at(new THREE.Vector3(STAND.x + (1.8 * 20) / 18, 0, STAND.z - (1.8 * 9) / 18))
    expect(Math.hypot(head.x - ground.x, head.y - ground.y)).toBeLessThan(1e-5)
    expect(Math.max(Math.abs(head.x), Math.abs(head.y))).toBeLessThan(1)

    // the drawer's switch; a city that draws its own
    shade.wanted = false
    picture()
    expect(shade.mesh.visible).toBe(false)
    shade.wanted = true
    state.enabled = sun.castShadow = true
    picture()
    expect(shade.mesh.visible).toBe(false)
    let lights = 0
    scene.traverse((o) => void (lights += Number(!!(o as THREE.Light).isLight)))
    expect(lights).toBe(1)
    shade.dispose()
    d.dispose()
  })
})

describe('one owner each', () => {
  it("the field's sun and sky: world-realism-v2, and nobody beside it", () => {
    phone()
    const f = field()
    cleanups.push(unity.mount!(f.ctx) as () => void)
    combat.onModeChange!(f.ctx, 'siege')
    cleanups.push(() => combat.onModeChange!(f.ctx, 'menu'))
    unity.update!(f.ctx, 0.016)
    f.ctx.mode = 'siege'
    // without it nothing leans on them
    expect(Object.hasOwn(f.scene, 'onBeforeRender')).toBe(false)
    expect([f.draw().colour, f.draw().sun]).toEqual([0xffeedd, 3])
    f.enter('siege')
    expect(f.draw().colour).not.toBe(0xffeedd)
    expect([f.sun.color.getHex(), f.sun.intensity]).toEqual([0xffeedd, 3])
    // the moon stays the moon
    f.sun.color.setHex(0x8899ff)
    expect(f.draw().colour).toBe(0x8899ff)
  })

  it('what lies under a fighter: the game alone; no light and no stamp come with the combat feature on a phone', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse') }))
    const scene = new THREE.Scene()
    const crowd = new THREE.Group()
    crowd.name = 'crowd'
    scene.add(crowd)
    const fight = new Combat(scene, 'stone', true, null)
    crowd.add(Object.assign(new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'armour' }), 4), { name: 'crowd-earth-near-armour' }))
    for (let i = 0; i < 4; i++) fight.update(0.03)
    let lights = 0
    scene.traverse((o) => void (lights += Number(!!(o as THREE.Light).isLight)))
    expect([lights, (scene.getObjectByName('combat-contacts') as THREE.InstancedMesh).count]).toEqual([0, 0])
    fight.dispose()
  })

  it("a fighter's finish: no glow of the combat feature's own in the shade, and roughness and metal left alone", () => {
    const scene = new THREE.Scene()
    const crowd = new THREE.Group()
    crowd.name = 'crowd'
    scene.add(crowd)
    const m = new THREE.MeshStandardMaterial({ name: 'armour', roughness: 0.39, metalness: 0.56 })
    crowd.add(Object.assign(new THREE.InstancedMesh(new THREE.BoxGeometry(), m, 1), { name: 'crowd-water-near-armour' }))
    const fight = new Combat(scene, 'stone', false, null)
    const s = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<THREE.Material['onBeforeCompile']>[0]
    m.onBeforeCompile(s, {} as THREE.WebGLRenderer)
    expect(s.fragmentShader).toContain('acAlloy')
    expect(s.fragmentShader).not.toMatch(/totalEmissiveRadiance \+=|acFinish\.[xy]/)
    expect([m.roughness, m.metalness]).toEqual([0.39, 0.56])
    fight.dispose()
  })

  it("a city wall's shine: world-realism-v2's where its layer lies, the older boost only elsewhere", () => {
    for (const layered of [true, false]) {
      const root = new THREE.Group()
      const m = new THREE.MeshStandardMaterial({ name: 'fort-dressed', envMapIntensity: 0.5 })
      if (layered) m.customProgramCacheKey = () => `wall${LAYER_KEY}`
      root.add(new THREE.Mesh(new THREE.BoxGeometry(), m))
      const undo = finish(root, 'stone', { get: () => ({}) } as unknown as Parameters<typeof finish>[2])
      if (layered) expect(m.envMapIntensity).toBe(0.5)
      else expect(m.envMapIntensity).toBeGreaterThan(0.5)
      undo()
      expect(m.envMapIntensity).toBe(0.5)
    }
  })
})

// These have no line in package.json (that file is everybody's).
describe("the features' own checks", () => {
  for (const file of ['astra-visual-upgrade/astra-visual-upgrade', 'astra-visual-unity-v5/unity', 'astra-combat-realism/astra-combat-realism', 'world-realism-v2/world-realism-v2', 'duel-practice-dummy/duel-practice-dummy', 'training-combos-dojo/training-combos-dojo'])
    it.concurrent(file, () => new Promise<void>((done, fail) => {
      execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', `src/features/${file}.test.ts`], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done()))
    }), 120_000)
})
