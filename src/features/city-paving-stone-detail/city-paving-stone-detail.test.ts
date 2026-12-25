// The worn floors without a picture: the painted detail, the contact shade, the shader's lines, and one real city per
// faction dressed and put back.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { spawn } from '../../bases/integration/city-details/construction.ts'
import { buildShapes } from '../../bases/walker/index.ts'
import { FLOOR, contactMap, shadeAt, standing } from './contact.ts'
import { WornFloor, wearShader, type FloorKind } from './floor.ts'
import { LOOKS } from './looks.ts'
import { paintDetail } from './paint.ts'
import plugin from './register.ts'

const same = (a: Uint8Array, b: Uint8Array): boolean => a.every((v, i) => v === b[i])
const rest = async (): Promise<void> => undefined
const shader = (): { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> } => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  return { vertexShader, fragmentShader, uniforms: {} }
}

// ---- the pictures: seeded, seamless, something of everything and not too much of it
for (const f of FACTION_IDS) {
  const n = 128
  const a = await paintDetail(LOOKS[f], 7, n, rest)
  assert.deepEqual(a.mask, (await paintDetail(LOOKS[f], 7, n, rest)).mask)
  assert.ok(!same(a.mask, (await paintDetail(LOOKS[f], 8, n, rest)).mask))
  const mean = (c: number): number => {
    let sum = 0
    for (let i = c; i < a.mask.length; i += 4) sum += a.mask[i]
    return sum / (n * n * 255)
  }
  assert.ok(mean(0) > 0.01 && mean(0) < 0.3, `${f}: cracks ${mean(0)}`)
  assert.ok(Math.abs(mean(1) - 0.5) < 0.12, `${f}: the earth keeps its colour ${mean(1)}`)
  assert.ok(mean(2) < 0.3, `${f}: gaps ${mean(2)}`)
  // from the last column to the first is no bigger a step than between any two others
  const step = (x: number): number => {
    let sum = 0
    for (let y = 0; y < n; y++) sum += Math.abs(a.mask[(y * n + x) * 4 + 3] - a.mask[(y * n + ((x + 1) % n)) * 4 + 3])
    return sum / n
  }
  let most = 0
  for (let x = 0; x < n - 1; x++) most = Math.max(most, step(x))
  assert.ok(step(n - 1) <= most, `${f}: a seam`)
}

// ---- contact shade
assert.equal(shadeAt(0, 1), 1)
assert.equal(shadeAt(1, 1), 0)
for (let d = 0; d < 1; d += 0.05) assert.ok(shadeAt(d, 1) >= shadeAt(d + 0.05, 1))
{
  const [w, h] = [84, 132]
  const out = new Uint8Array(w * h)
  const box = buildShapes([{ kind: 'box', minX: 0, maxX: 6, minZ: 0, maxZ: 6, height: 4 }])
  const at = (x: number, z: number): number => out[Math.floor(z - FLOOR.minZ) * w + Math.floor(x - FLOOR.minX)]
  contactMap(box, w, h, out)
  assert.equal(at(3, 3), 255)
  assert.ok(at(6.5, 3) > 40 && at(6.5, 3) < 255)
  assert.equal(at(12, 3), 0)
  const once = out.slice()
  contactMap([...box, ...box], w, h, out)
  assert.deepEqual(out, once, 'nothing adds up')
  contactMap(buildShapes([{ kind: 'box', minX: -90, maxX: 90, minZ: -90, maxZ: 190 }]), w, h, out)
  for (let x = 0; x < w; x++) assert.equal(out[x] + out[(h - 1) * w + x], 0, 'the rim is clear')
}

// ---- the shader: every line finds its place, once, whoever declared the streets' attribute
for (const kind of ['court', 'paving', 'road', 'earth'] as FloorKind[]) for (const relief of [true, false]) {
  const s = shader()
  if (kind === 'court') s.vertexShader = `attribute float aPaved;\n${s.vertexShader}`
  wearShader(s, kind, relief)
  assert.equal(s.vertexShader.split('attribute float aPaved').length - 1, kind === 'court' ? 1 : 0)
  for (const part of ['float pvEarth =', 'roughnessFactor = mix(', 'float pvSky ='])
    assert.equal(s.fragmentShader.split(part).length, 2, `${kind}: ${part}`)
  assert.equal(s.fragmentShader.includes('pvRelief'), relief)
}

// ---- a real city: dressed on top of what others did, heard as it changes, and put back
for (const faction of FACTION_IDS) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
  assert.ok(await world.build(rest))
  const before = new Map<THREE.Material, [unknown, unknown]>()
  const roads: THREE.MeshStandardMaterial[] = []
  let calls = 0
  world.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return
    if (o.material.name === 'city-road') {
      roads.push(o.material)
      o.material.onBeforeCompile = () => void calls++
    }
    before.set(o.material, [o.material.onBeforeCompile, o.material.customProgramCacheKey])
  })
  let ended = 0
  const floor = new WornFloor(world, await paintDetail(LOOKS[faction], 1, 64, rest), () => void ended++)
  const kinds = [...floor.worn.values()]
  for (const k of ['paving', 'road', 'earth'] as FloorKind[]) assert.ok(kinds.includes(k), `${faction}: ${k}`)
  assert.equal(new Set([...floor.worn].map(([m, k]) => `${k} ${m.customProgramCacheKey().includes(`paving-detail-${k}`)}`)).size, new Set(kinds).size)
  const s = shader()
  roads[0].onBeforeCompile(s as never, {} as THREE.WebGLRenderer)
  assert.equal(calls, 1, 'the shader another feature gave it still runs')
  assert.equal(s.uniforms.pvContact.value, floor.contact)

  // the contact shade follows the view, and the gate's leaves are not in it
  const shapes = buildShapes(world.colliders())
  assert.ok(standing(shapes, world.plan.layout.walls.gateOpening).length < shapes.length)
  const data = (): Uint8Array => (floor.contact.image as { data: Uint8Array }).data
  const outpost = data().slice()
  assert.ok(outpost.some((v) => v === 255) && outpost.filter((v) => !v).length > outpost.length * 0.4)
  world.switchView('city', { ...spawn })
  assert.ok(!same(data(), outpost))
  world.switchView('defend', { ...spawn })
  assert.ok(floor.worn.size > kinds.length, 'the field of Defend')
  world.switchView('outpost', { ...spawn })
  assert.deepEqual(data(), outpost)

  if (faction === 'gale') floor.dispose()
  else world.dispose()
  assert.equal(ended, 1)
  for (const [m, [compile, key]] of before) {
    assert.equal(m.onBeforeCompile, compile)
    assert.equal(m.customProgramCacheKey, key)
  }
  assert.ok(!Object.hasOwn(world, 'switchView') || world.switchView === CityWorld.prototype.switchView)
  world.dispose()
  assert.equal(ended, 1)
}

// ---- the plugin meets every city and lets go again
{
  const { build } = CityWorld.prototype
  const off = plugin.mount!({} as never)!
  assert.notEqual(CityWorld.prototype.build, build)
  const world = new CityWorld({ faction: 'stone', seed: 1, quality: 'low', time: 'goldenHour' })
  assert.ok(await world.build(rest))
  assert.ok(plugin.floor)
  world.dispose()
  assert.equal(plugin.floor, null)
  off()
  assert.equal(CityWorld.prototype.build, build)
}

console.log('city-paving-stone-detail: ok')
