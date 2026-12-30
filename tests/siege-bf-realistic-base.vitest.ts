import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import type { FeatureContext } from '../src/features/types.ts'
import plugin, { createPlugin } from '../src/features/siege-bf-realistic-base/register.ts'
import type { Castle } from '../src/features/siege-bf-realistic-base/fort.ts'
import { weatherMap } from '../src/features/siege-bf-realistic-base/weather.ts'

const tone = { wall: 0xa9aa9c, cap: 0x66706a, wood: 0x5a4632 }
type World = Castle & Pick<SiegeWorld, 'dispose' | 'setTier'> & {
  buildWalls(t: object): void; buildTowers(t: object): void; open(id: string): void
}
const proto = SiegeWorld.prototype as unknown as World
const original = proto.buildTowers
const remove: (() => void)[] = []
afterEach(() => {
  while (remove.length) remove.pop()!()
  vi.restoreAllMocks()
  expect(proto.buildTowers).toBe(original)
})

function start(faction: FactionId = 'stone', player: 'attacker' | 'defender' = 'attacker', mode = 'siege', keep = true) {
  const feature = createPlugin()
  const camera = new THREE.PerspectiveCamera()
  const ctx = { camera, mode } as FeatureContext
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  vi.spyOn(proto, 'dispose').mockImplementation(() => {})
  vi.spyOn(proto, 'setTier').mockImplementation(() => {})
  const off = feature.mount!(ctx) as () => void
  remove.push(off)
  const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
  const match = new SiegeMatch({
    seed: 17, attacker: faction === 'flame' ? 'stone' : 'flame', defender: faction,
    attackers: ['a', 'b', 'c'].map(men), defenders: ['f', 'g'].map(men),
    wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 },
  })
  // Run the original builders without constructing unrelated FX and audio.
  const root = new THREE.Group()
  const world = Object.assign(Object.create(SiegeWorld.prototype), {
    root, match, front: new Map(), flags: [], own: [], d: { tier: 'medium' },
  }) as World
  world.buildWalls(tone)
  world.buildTowers(tone)
  if (keep) {
    const tower = new THREE.Group()
    tower.name = 'siege-citadel'
    tower.position.z = 33
    root.add(tower)
  }
  const solids = structuredClone(match.walls.solids)
  const door = world.doorMesh!
  const old = { mat: door.material, geo: door.geometry, stone: world.stoneMat.map }
  followersOf(match)
  expect(match.walls.solids).toEqual(solids)
  const find = (id: string) => root.getObjectByName('siege-fort-' + id) as THREE.Mesh | undefined
  const frame = (z: number) => {
    camera.position.z = z
    feature.update!(ctx, 1 / 60)
  }
  return { world, door, old, root, frame, find, off }
}

describe('Attack fortress', () => {
  it('excludes Defend and other modes', () => {
    expect(plugin.id).toBe('siege-bf-realistic-base')
    expect(plugin.modes).toEqual(['siege'])
    for (const mode of ['siege', 'city', 'duel', 'base']) {
      const { find, world, old, door, off } = start('stone', mode === 'siege' ? 'defender' : 'attacker', mode)
      expect(find('gatehouse')).toBeUndefined()
      expect(world.stoneMat.map).toBe(old.stone)
      expect(door.geometry).toBe(old.geo)
      off()
    }
  })

  for (const id of FACTION_IDS) it('builds finite geometry, shared across the towers of ' + id, () => {
    const { root, world, find, frame } = start(id)
    expect(find('postern')).toBeDefined()
    expect((find('watchtowers') as THREE.InstancedMesh).count).toBe(4)
    expect((find('gun-platforms') as THREE.InstancedMesh).count).toBe(world.match.ground.field.turrets.length)
    function triangles(z: number) {
      frame(z)
      let total = 0
      root.traverseVisible(o => {
        if (!(o instanceof THREE.Mesh) || !o.name.startsWith('siege-fort-')) return
        const geo = o.geometry
        expect(Number.isFinite(geo.boundingSphere.radius)).toBe(true)
        total += geo.index.count / 3 * (o instanceof THREE.InstancedMesh ? o.count : 1)
      })
      return total
    }
    const far = triangles(-142), near = triangles(-51)
    console.info(id, 'added triangles at distance / gate', far, near)
    expect(near).toBeGreaterThan(far)
    expect(near).toBeLessThan(30000)
  })

  it('follows the moving gate and removes every attached detail on breach', () => {
    const { find, world, door } = start('flame', 'attacker', 'siege', false)
    expect(find('postern')).toBeUndefined()
    const hinges = find('hinges')!
    const gate = world.front.get('war-gate')!
    expect(hinges.parent!.parent).toBe(door)
    expect(find('gatehouse')!.parent).toBe(gate)
    expect(door.geometry.groups).toHaveLength(2)
    door.scale.y = 0.2
    door.position.y = 4.24
    expect(hinges.localToWorld(new THREE.Vector3(0, 1, 0)).y).toBeCloseTo(4.44)
    world.open('war-gate')
    expect(gate.visible).toBe(false)
    const wall = find('battlements')!.parent!.parent!
    const part = Array.from(world.front).find(([, value]) => value === wall)!
    world.open(part[0])
    expect(wall.visible).toBe(false)
  })

  it('changes detail with quality and releases original materials, geometry and hooks', () => {
    const { frame, find, world, old, door, off } = start()
    frame(-94)
    expect(find('battlements')!.parent!.visible).toBe(true)
    world.setTier('low')
    frame(-94)
    expect(find('battlements')!.parent!.visible).toBe(false)
    expect(world.stoneMat.map).not.toBe(old.stone)
    world.dispose()
    expect(world.stoneMat.map).toBe(old.stone)
    expect(door.geometry).toBe(old.geo)
    expect(door.material).toBe(old.mat)
    expect(world.dispose).toBe(proto.dispose)
    expect(world.setTier).toBe(proto.setTier)
    expect(find('watchtowers')).toBeUndefined()
    off()
    expect(proto.buildTowers).toBe(original)
  })

  it('bakes repeatable weather and releases a live siege on unmount', () => {
    const a = weatherMap(101, 128), b = weatherMap(101, 128)
    expect(a.image.data.every((v, i) => v === b.image.data[i])).toBe(true)
    expect(a.image.data.some((v, i) => i % 4 === 3 && v > 190)).toBe(true)
    a.dispose()
    b.dispose()
    const { off, find, world } = start()
    off()
    expect(find('gatehouse')).toBeUndefined()
    expect(world.dispose).toBe(proto.dispose)
  })

  it('reuses its detail groups while approaching and retreating', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { frame } = start()
    const run = () => { for (let i = 0; i < 4000; i++) frame(-43 - i % 100) }
    run()
    let least = Infinity
    for (let i = 0; i < 4; i++) {
      gc()
      const before = process.memoryUsage().heapUsed
      run()
      least = Math.min(least, (process.memoryUsage().heapUsed - before) / 4000)
    }
    console.info('Fortress bytes per tick', least.toFixed(2))
    expect(least).toBeLessThan(6000)
  })
})
