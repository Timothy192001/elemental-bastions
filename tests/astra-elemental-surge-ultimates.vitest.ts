import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { FACTION_IDS, toElement } from '../src/bases/core/index.ts'
import * as kit from '../src/bases/city-expansion/elemental-ultimate-surge/index.ts'
import { chargeNow, tellThrown } from '../src/game/hold-charge.ts'
import { GuardWalls } from '../src/game/guard-wall.ts'
import { createUltimates, NAMES } from '../src/features/astra-elemental-surge-ultimates/register.ts'
import { FieldWays, makeField, MoveRunner, type Body } from '../src/features/charged-techniques/seam.ts'
import { createSurgeUlt } from '../src/features/elemental-surge-ult/register.ts'
import { SurgeLine } from '../src/features/elemental-surge-ult/line.ts'
import type { FeatureContext } from '../src/features/types.ts'

const dt = 1 / 60
const body = (id: number, side: number, z: number): Body => ({
  id, side, x: 0, y: 0, z, r: .5, tall: 1.8, yaw: 0, alive: true, immune: false, frozen: false,
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each(FACTION_IDS)('%s spends one full meter and hits enemies and structures on its visible front', async el => {
  // Use the real release listener, move field, meter, finisher and status line.
  const nodes: { className?: string; textContent?: string }[] = []
  const node = () => ({
    style: {}, classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, setAttribute() {}, remove() {}, append() {}, querySelector: () => null,
  })
  vi.stubGlobal('document', {
    createElement() {
      const element = { ...node(), className: '', textContent: '' }
      nodes.push(element)
      return element
    },
    createElementNS: node, head: node(), querySelector: () => null,
  })
  vi.spyOn(MoveRunner.prototype, 'drive').mockReturnValue({} as never)
  vi.spyOn(MoveRunner.prototype, 'step').mockImplementation(() => {})
  vi.spyOn(GuardWalls.prototype, 'struck').mockImplementation(() => {})
  const scene = new THREE.Scene()
  const busy = new THREE.PointLight(0x887766, 5, 4)
  const idle = new THREE.PointLight(0x113355, 0, 12)
  idle.position.set(40, 2, 50)
  scene.add(busy, idle)
  const state = {
    scene, mode: 'duel', phase: 'play', element: toElement(el), paused: false,
    hook: () => ({ tier: 'low' }), camera: new THREE.PerspectiveCamera(),
    renderer: { getRenderTarget: () => null, setRenderTarget() {}, compileAsync: async () => {} },
  }
  const ctx = state as unknown as FeatureContext
  const source = createSurgeUlt(async () => kit)
  const plugin = createUltimates(source)
  const { surge, finisher } = source.now
  const step = finisher.step
  const tell = SurgeLine.prototype.tell
  const view = chargeNow.match
  const saved = { ...view }
  const off = plugin.mount!(ctx) as () => void
  const undo = source.mount!(ctx) as () => void
  const root = scene.getObjectByName(plugin.id)!
  const meshes = root.children.slice() as THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]
  const [front, debris, spray] = meshes
  const u = front.material.uniforms
  const freed = vi.fn()
  for (const mesh of meshes) {
    mesh.addEventListener('dispose', freed)
    mesh.material.addEventListener('dispose', freed)
    mesh.geometry.addEventListener('dispose', freed)
  }

  try {
    source.update!(ctx, dt)
    await vi.waitFor(() => expect(source.now.looks?.ready).toBe(true))
    const world = makeField()
    world.open = { mark: 2, solid: () => false }
    const me = body(1, 0, 0)
    const gate = { ...body(3, 1, 6), thing: true, tall: 4 }
    const bodies = [me, body(2, 1, 3), gate, body(4, 0, 2), body(5, 1, 30), { ...body(6, 1, 3), immune: true }]
    const runner: MoveRunner = Object.assign(Object.create(MoveRunner.prototype), {
      world, bodies, sides: [{ f: { body: me, state: { id: null } } }],
    })
    const walls = Object.create(GuardWalls.prototype) as GuardWalls
    const tick = () => {
      runner.step(dt)
      plugin.update!(ctx, dt)
    }
    const release = (charge: number) => {
      tellThrown(view, el, charge)
      view.blows++
      runner.drive({} as never, null, true, dt)
      tick()
    }
    const fill = () => { for (let n = 0; n < 8; n++) walls.struck(1, true) }
    release(1)
    expect(root.visible).toBe(false)
    fill()
    release(.8)
    expect(surge.full).toBe(true)
    expect(root.visible).toBe(false)
    release(1)
    expect(surge.value).toBe(0)
    expect(source.now.thrown).toBe(1)
    expect(root.visible).toBe(true)
    expect(front.visible).toBe(true)
    expect(debris.visible).toBe(false)
    expect(world.hits).toHaveLength(0)
    expect(nodes.find(n => n.className === 'ebzu-say')?.textContent).toBe(NAMES[el])

    const draw = () => {
      scene.updateMatrixWorld()
      expect(busy.intensity).toBe(5)
      expect(idle.intensity).toBeGreaterThan(0)
      expect(idle.color.equals(u.uTint.value)).toBe(true)
      const z = idle.position.z
      ;(spray.onAfterRender as () => void)()
      expect(idle.position.toArray()).toEqual([40, 2, 50])
      expect(idle.color.getHex()).toBe(0x113355)
      expect([idle.intensity, idle.distance]).toEqual([0, 12])
      return z
    }
    expect(draw()).toBeLessThan(0)
    const age = u.uAge.value
    state.paused = true
    plugin.update!(ctx, .1)
    expect(u.uAge.value).toBe(age)
    state.paused = false
    for (let i = 0; i < 90 && u.uAge.value < 0 && finisher.on; i++) tick()
    expect(debris.visible).toBe(true)
    expect(draw()).toBeCloseTo(finisher.blast.z)
    expect(root.position.z).toBe(el === 'tide' ? 3 : 0)
    for (let i = 0; i < 40 && finisher.on; i++) {
      tick()
      const faction = finisher.blast.faction
      expect(u.uFront.value).toBeCloseTo(kit.blastFront(faction, finisher.age, kit.ULTIMATES[faction].reach))
    }
    expect(finisher.struck).toBe(2)
    expect(world.hits.filter(h => h.heavy).map(h => h.to)).toEqual([2, 3])
    expect(world.hits.every(h => (h.to === 2 || h.to === 3) && h.damage > 0 && h.soak === (el === 'tide'))).toBe(true)
    expect(world.hits.some(h => h.dirZ < 0)).toBe(el === 'gale' || el === 'tide')
    for (let n = 0; n < 90; n++) tick()
    expect(root.visible).toBe(false)
    fill()
    release(1)
    expect(root.visible).toBe(true)
    expect(root.children.every((mesh, i) => mesh === meshes[i])).toBe(true)
    me.alive = false
    tick()
    expect(root.visible).toBe(false)
    me.alive = true
    fill()
    release(1)
    scene.updateMatrixWorld()
    expect(idle.intensity).toBeGreaterThan(0)
    plugin.onModeChange!(ctx, 'menu')
    expect(root.visible).toBe(false)
    expect(idle.intensity).toBe(0)
  } finally {
    undo()
    off()
    Object.assign(view, saved)
  }
  expect(freed).toHaveBeenCalledTimes(meshes.length * 3)
  expect(scene.children).toEqual([busy, idle])
  expect(finisher.step).toBe(step)
  expect(SurgeLine.prototype.tell).toBe(tell)
})

it('stays below 6000 bytes per charge tick and 3000 per hold tick', () => {
  const scene = new THREE.Scene()
  const lamp = new THREE.PointLight(0xffffff, 0)
  scene.add(lamp)
  const ctx = { scene, mode: 'duel', phase: 'play', paused: false } as FeatureContext
  const source = createSurgeUlt()
  const plugin = createUltimates(source)
  const off = plugin.mount!(ctx) as () => void
  const root = scene.getObjectByName(plugin.id)!
  const after = root.children[2].onAfterRender as () => void
  const { finisher } = source.now
  const ways = new FieldWays()
  ways.me = { id: 1, x: 0, y: 0, z: 0, side: 0, yaw: 0, tall: 2, r: .5, alive: true, frozen: false, immune: false }
  ways.world = makeField()
  const told = { burst() {}, flung() {} }

  // Measure the plugin update and light callbacks, with the simulation clock
  // advancing over a gather or a sustained effect, excluding the host renderer.
  function frame(age: number): void {
    finisher.age = age
    plugin.update!(ctx, 1 / 60)
    scene.updateMatrixWorld()
    after()
  }
  function measure(start: number, budget: number): number {
    const run = () => {
      for (let i = 0; i < 512; i++) frame(start + (i % 20) / 60)
    }
    for (let n = 0; n < 10; n++) run()
    const samples: number[] = []
    for (let n = 0; n < 5; n++) {
      globalThis.gc?.()
      const before = process.memoryUsage().heapUsed
      run()
      const bytes = (process.memoryUsage().heapUsed - before) / 512
      if (bytes >= 0) samples.push(bytes)
    }
    const bytes = samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]
    expect(root.visible && lamp.intensity === 0).toBe(true)
    expect(bytes).toBeLessThan(budget)
    return Math.ceil(bytes)
  }

  try {
    for (const el of FACTION_IDS) {
      finisher.begin(ways, el, 0, 4)
      finisher.step(dt, ways, kit, told)
      const charge = measure(-.37, 6000)
      const hold = measure(kit.ULTIMATES[finisher.blast.faction].delay, 3000)
      console.log(el, 'bytes per charge tick', charge, 'hold', hold)
    }
  } finally {
    off()
  }
})
