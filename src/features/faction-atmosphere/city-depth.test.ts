import assert from 'node:assert/strict'
import * as THREE from 'three'
import '../../game/atmosphere.ts'
import { FACTION_IDS } from '../../bases/core/types.ts'
import { lampsFrom, type Lamp } from '../../bases/city-expansion/night-lighting-plus/index.ts'
import { propColliders } from '../../bases/city-details/street-props/index.ts'
import { fixtureCircles } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'
import { CAST, MOST_SHADOWS, blocked, planShadows, shadowOf } from './cast.ts'
import { CityDepth } from './city-depth.ts'
import { FOG_LINE, raiseSkyline } from './skyline.ts'
import { Substances, substanceShader, type Substance } from './substances.ts'

const near = (a: number, b: number, by = 1e-6): void => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`)
const flat = (): number => 0
const lamp = (x: number, z: number, more: Partial<Lamp> = {}): Lamp => ({ kind: 'lantern', x, y: 1.86, z, ground: 0, yaw: 0, phase: 0.3, scale: 1, ...more })
const box = (x: number, z: number, r: number, height: number): BaseCollider => ({ kind: 'box', minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, height })
const corners = (x: number, z: number, r: number) => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]] as const

// ---- the fog: one line changed, put back, and the match's own branch untouched
{
  const was = THREE.ShaderChunk.fog_fragment
  const linear = was.slice(was.indexOf('#else'))
  const lower = raiseSkyline()
  assert.ok(lower, 'atmosphere.ts still has the line')
  const now = THREE.ShaderChunk.fog_fragment
  assert.ok(!now.includes(FOG_LINE) && now.endsWith(linear))
  assert.ok(now.indexOf('faAir') > now.indexOf('FOG_EXP2') && now.indexOf('faAir') < now.lastIndexOf('#else'))
  assert.equal(raiseSkyline(), null, 'not twice')
  lower!()
  assert.equal(THREE.ShaderChunk.fog_fragment, was)
  // somebody has changed it since: theirs stays
  const chunks = { fog_fragment: was }
  const off = raiseSkyline(chunks)!
  chunks.fog_fragment += '\n// more'
  off()
  assert.ok(chunks.fog_fragment.endsWith('// more'))
  assert.equal(raiseSkyline({ fog_fragment: 'nothing' }), null)
}

// ---- one lamp, one crate
{
  const s = shadowOf(lamp(0, 0), corners(2, 0, 0.4), 0.93, flat)!
  near(s.dx, 1)
  near(s.dz, 0)
  near(s.x, 2)
  near(s.from, 0.4)
  // half as high as the lamp: its far edge's shadow ends twice as far out
  near(s.x + s.length, 4.8)
  near(s.to, 0.4 * 2.4)
  const tall = shadowOf(lamp(0, 0), corners(2, 0, 0.1), 5, flat)!
  near(tall.x + tall.length, 2.1 + CAST.most)
  assert.equal(shadowOf(lamp(2, 0), corners(2, 0, 0.1), 2, flat), null, 'not of its own post')
  assert.equal(shadowOf(lamp(0, 0), corners(20, 0, 0.4), 1, flat), null)
  assert.equal(shadowOf(lamp(0, 0, { kind: 'brazier', yaw: -Math.PI / 2 }), corners(2, 0, 0.4), 1, flat), null, 'nothing behind a torch\'s wall')
}
// ---- several
{
  const crate = box(2, 0, 0.4, 0.9)
  const one = planShadows([lamp(0, 0)], [crate], flat, 9)
  const two = planShadows([lamp(0, 0), lamp(4, 0)], [crate], flat, 9)
  assert.equal(one.length, 1)
  assert.equal(two.length, 2)
  assert.ok(two[0].dark < one[0].dark, 'the other lamp lightens it')
  const wall: BaseCollider = { kind: 'box', minX: 0.9, maxX: 1.1, minZ: -5, maxZ: 5, height: 5 }
  assert.ok(blocked(0, 0, 2, 0, [[[0.9, -5], [1.1, -5], [1.1, 5], [0.9, 5]]]))
  assert.equal(planShadows([lamp(0, 0)], [crate, wall], flat, 9).length, 0, 'a wall stops the light')
  assert.equal(planShadows([lamp(0, 0)], [crate], (x) => (x > 3 ? 1 : 0), 9).length, 0, 'none across a step')
}
// ---- the real cities: enough of them, sound, within the budget, quickly made
for (const f of FACTION_IDS) {
  const plan = planCityDetails(f, 1)
  const lamps = lampsFrom(plan.places)
  const solids: BaseCollider[] = [
    ...propColliders(plan.props.filter((p) => !p.y)),
    ...fixtureCircles(plan.places).map((c) => box(c.x, c.z, c.r, 2)),
  ]
  const t = performance.now()
  const all = planShadows(lamps, solids, flat, MOST_SHADOWS.high)
  const took = performance.now() - t
  assert.ok(all.length >= 8 && all.length <= MOST_SHADOWS.high, `${f}: ${all.length}`)
  assert.ok(took < 400, `${took} ms`)
  for (const s of all) {
    assert.ok([s.x, s.z, s.length, s.from, s.to, s.dark].every(Number.isFinite))
    near(Math.hypot(s.dx, s.dz), 1)
    assert.ok(s.length > 0 && s.to >= s.from && s.dark >= CAST.faint && s.dark <= CAST.dark)
  }
  const few = planShadows(lamps, solids, flat, MOST_SHADOWS.low)
  assert.deepEqual(few, all.slice(0, MOST_SHADOWS.low), 'phones keep the darkest')
  console.log(`${f}: ${all.length} shadows, ${took.toFixed(1)} ms`)
}

// ---- the surfaces
const std = (name: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ name })
{
  const pool = std('eb')
  pool.customProgramCacheKey = () => 'eb-landmark-water-pool'
  let below = 0
  pool.onBeforeCompile = () => { below++ }
  const root = new THREE.Group()
  const ice = std('monument-ice'), glow = std('monument-glow'), plain = std('wall')
  for (const m of [ice, glow, pool, plain]) root.add(new THREE.Mesh(new THREE.BoxGeometry(), m))
  const s = new Substances('flame', false)
  s.dress(root)
  s.dress(root)
  assert.deepEqual([...s.dressed.values()], ['ice', 'molten', 'pool'])
  assert.ok(!Object.hasOwn(plain, 'onBeforeCompile'))
  assert.equal(new Set([ice, glow, pool].map((m) => m.customProgramCacheKey())).size, 3, 'a program each')
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const shader = { uniforms: {}, vertexShader, fragmentShader } as THREE.WebGLProgramParametersWithUniforms
  pool.onBeforeCompile(shader, null as never)
  assert.equal(below, 1, 'what was there is kept')
  assert.ok('faTime' in shader.uniforms && shader.fragmentShader.includes('faNet'))
  // somebody builds on the ice: theirs stays, the rest goes back
  const over = (): void => undefined
  ice.onBeforeCompile = over
  s.dispose()
  assert.equal(ice.onBeforeCompile, over)
  assert.ok(!Object.hasOwn(glow, 'onBeforeCompile') && pool.customProgramCacheKey() === 'eb-landmark-water-pool')
  assert.equal(s.dressed.size, 0)

  const stone = new Substances('stone', true)
  glow.name = 'monument-glow'
  stone.dress(root)
  assert.ok(![...stone.dressed.values()].includes('molten'), 'only Flame\'s glow runs')
  stone.dispose()
  for (const kind of ['ice', 'molten', 'pool'] as Substance[]) {
    const lite = { vertexShader, fragmentShader }
    substanceShader(lite, kind, true)
    assert.ok(lite.fragmentShader.includes('#define FA_LITE'))
    const odd = { vertexShader: 'a', fragmentShader: 'b' }
    substanceShader(odd, kind, true)
    assert.deepEqual(odd, { vertexShader: 'a', fragmentShader: 'b' }, 'a shader without the places is left alone')
  }
}

// ---- a city's life with it
{
  const scene = new THREE.Scene()
  const look = { lamps: 0, fire: 0.3, fogDensity: 0.004 }
  let gone = 0, stepped = 0
  const plan = planCityDetails('tide', 1)
  const solids = propColliders(plan.props.filter((p) => !p.y))
  let asked = 0
  const world = {
    scene, plan, quality: 'low', view: 'outpost', floor: { drawn: flat, body: flat }, settlement: { buildings: [null, null] as unknown[] }, air: { look },
    colliders: () => (asked++, solids), update: () => void stepped++, dispose: () => void gone++,
  }
  const own = { update: world.update, dispose: world.dispose }
  const d = new CityDepth(world as never, { calm: false, shadows: true })
  const step = (): void => (world.update as (...a: unknown[]) => void)(1 / 60)
  step()
  assert.equal(stepped, 1)
  assert.ok(!d.info().drawn && asked === 0, 'by day nothing is drawn and nothing worked out')
  look.lamps = 1
  look.fire = 1
  for (let i = 0; i < 5; i++) step()
  assert.ok(d.info().drawn && d.info().shadows > 5 && d.info().shadows <= MOST_SHADOWS.low)
  assert.equal(asked, 1, 'once a district')
  world.view = 'city'
  step()
  world.settlement.buildings[1] = {}
  step()
  assert.equal(asked, 3)
  d.shadows.on = false
  step()
  assert.ok(!d.info().drawn, 'the Shadows switch')
  // the monument joins later
  const later = new THREE.Mesh(new THREE.BoxGeometry(), std('monument-ice'))
  scene.add(later)
  assert.deepEqual(d.info().substances, ['ice'])
  world.dispose()
  assert.ok(gone === 1 && d.over && !scene.children.includes(d.shadows.mesh))
  assert.deepEqual({ update: world.update, dispose: world.dispose }, own)
  assert.ok(!Object.hasOwn(later.material, 'onBeforeCompile'))
}
console.log('faction-atmosphere city depth: ok')
