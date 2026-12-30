import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { makeTrapField, TRAP_KINDS, type Trap, type TrapLook } from '../src/bases/siege/defense/traps/index.ts'
import plugin from '../src/features/main-ci-budget-tests-green/register.ts'
import artwork from '../src/features/siege-trap-looks/register.ts'
import { LOOK } from '../src/features/siege-trap-looks/rules.ts'
import { TrapLooks } from '../src/features/siege-trap-looks/looks.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { plumes, setPlumes } from '../src/game/plumes.ts'
import * as settings from '../src/game/settings.ts'

const cleanup: (() => void)[] = []
function mount(p: FeaturePlugin, scene = new THREE.Scene()) {
  const off = p.mount!({ scene } as FeatureContext)
  if (off) cleanup.push(off)
}
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
  vi.restoreAllMocks()
})

// Exercise the original private pass and its real Three buffers without building a city.
function world() {
  const traps = makeTrapField<number>(3)
  for (let i = 0; i < LOOK.slots; i++) {
    const kind = TRAP_KINDS[i % TRAP_KINDS.length]
    traps.traps.push({ id: i, x: i * 8, z: 0, kind, phase: kind === 'lava-pit' ? 'active' : 'spent', t: 0.4, hits: 0 })
  }
  const pool = () => new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 100)
  const sheets = pool()
  for (const key of ['aLife', 'aWind'])
    sheets.geometry.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(100), 1))
  const plates = pool()
  plates.setColorAt(0, new THREE.Color())
  const pass = Object.create(SiegeWorld.prototype) as {
    showTraps(): void
    trap(t: Trap, look: Readonly<TrapLook>, mine: boolean): void
  }
  return Object.assign(pass, {
    match: { traps, o: { player: 'attacker' } }, time: 0,
    plates, spikes: pool(), sheets, nPlates: 0, nSpikes: 0, nSheets: 1,
    m: new THREE.Matrix4(), q: new THREE.Quaternion(), v: new THREE.Vector3(), s: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0), col: new THREE.Color(),
    d: { surfaceAt: (x: number) => x * 0.02, smoke: { mist() {} } },
  })
}

it('preserves the original fallback, including barrier sheets, both sides and expired traps', () => {
  const w = world()
  const original = w.showTraps
  const snapshot = () => {
    w.nSheets = 1
    w.showTraps()
    return {
      matrices: [w.plates, w.spikes, w.sheets].map(m => m.instanceMatrix.array.slice(0, m.count * 16)),
      colors: w.plates.instanceColor!.array.slice(0, w.plates.count * 3),
      life: w.sheets.geometry.getAttribute('aLife').array.slice(0, w.sheets.count),
      wind: w.sheets.geometry.getAttribute('aWind').array.slice(0, w.sheets.count),
    }
  }
  w.match.traps.traps[0].phase = 'armed'
  w.match.traps.traps[1].t = 100
  for (const player of ['attacker', 'defender']) {
    w.match.o.player = player
    const before = snapshot()
    mount(plugin)
    expect(w.showTraps).not.toBe(original)
    expect(snapshot()).toEqual(before)
    expect(w.plates.count).toBe(player === 'attacker' ? 21 : 22)
    expect(w.spikes.count).toBe(14)
    expect(w.sheets.count).toBe(11)
    cleanup.pop()!()
    expect(w.showTraps).toBe(original)
  }
})

function withEffects() {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  const previous = plumes()
  setPlumes({ count: Math.floor, gust() {}, smoke() {}, burning() {}, flame() {}, coil() {} } as never)
  cleanup.push(() => setPlumes(previous))
}

it('feeds the mounted trap renderer and clears empty pools without re-uploading them', () => {
  withEffects()
  const scene = new THREE.Scene()
  const w = world()
  const reads = vi.spyOn(settings, 'getSettings')
  mount(plugin, scene)
  mount(artwork, scene)
  followersOf(w.match as never)
  reads.mockClear()
  const ground = scene.getObjectByName('siege-trap-ground') as THREE.Mesh
  const rock = scene.getObjectByName('siege-trap-rock') as THREE.InstancedMesh
  const ice = scene.getObjectByName('siege-trap-ice') as THREE.InstancedMesh
  expect(ground.renderOrder).toBe(2)
  for (let i = 0; i < 30; i++) {
    w.time += 1 / 60
    w.showTraps()
  }
  expect(ground.geometry.drawRange.count).toBeGreaterThan(0)
  expect(reads).toHaveBeenCalledTimes(30)
  expect(rock.count).toBeGreaterThan(0)
  expect(ice.count).toBeGreaterThan(0)
  expect(w.plates.count).toBe(0)
  expect(w.spikes.count).toBe(0)
  expect(w.plates.instanceMatrix.version).toBe(0)
  expect(w.sheets.count).toBe(1)
  expect(w.sheets.instanceMatrix.version).toBe(30)
  w.match.traps.traps.length = 0
  w.nSheets = 0
  w.showTraps()
  expect(rock.count + ice.count + w.sheets.count).toBe(0)
  expect(w.sheets.instanceMatrix.version).toBe(30)
  cleanup.pop()!()
  expect(scene.children).toHaveLength(0)
})

it('samples motion again each frame and releases the reader even on mid-frame teardown', () => {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  const read = vi.fn(() => false)
  const host = { scene: new THREE.Scene(), ground: () => 0, calm: read, cards: () => null }
  const looks = new TrapLooks(host)
  cleanup.push(() => looks.dispose())
  mount(plugin, host.scene)
  looks.begin(0.1)
  looks.end()
  expect(looks.patch.time.value).toBeCloseTo(0.1)
  expect(host.calm).toBe(read)
  read.mockReturnValue(true)
  looks.begin(0.1)
  expect(looks.patch.time.value).toBeCloseTo(0.1 + LOOK.calm * 0.1)
  cleanup.pop()!()
  expect(host.calm).toBe(read)
  looks.end()
})

function sample(w: ReturnType<typeof world>) {
  const runs: number[] = []
  function frames(n: number) {
    for (let i = 0; i < n; i++) {
      w.time += 1 / 60
      w.showTraps()
    }
  }
  frames(10000)
  for (let j = 0; j < 15; j++) {
    const before = process.memoryUsage().heapUsed
    frames(400)
    const delta = process.memoryUsage().heapUsed - before
    if (delta > 0) runs.push(delta / 400)
  }
  expect(runs.length).toBeGreaterThan(5)
  return runs.sort((a, b) => a - b)[runs.length >> 1]
}

it('dispatches a full field without creating a draw callback per frame', () => {
  const w = world()
  let visits = 0
  w.trap = () => { visits++ }
  const before = sample(w)
  mount(plugin)
  visits = 0
  const after = sample(w)
  expect(visits).toBe(16000 * LOOK.slots)
  console.info('Trap dispatch bytes/frame', before, '->', after)
  expect(after).toBeLessThan(64)
})

it('keeps the mounted artwork and settings reads within the trap budget', () => {
  withEffects()
  const w = world()
  mount(artwork)
  followersOf(w.match as never)
  const before = sample(w)
  cleanup.pop()!()
  mount(plugin)
  mount(artwork)
  followersOf(w.match as never)
  const after = sample(w)
  console.info('Trap dispatch with artwork bytes/frame', before, '->', after)
  expect(after).toBeLessThan(1500)
})
