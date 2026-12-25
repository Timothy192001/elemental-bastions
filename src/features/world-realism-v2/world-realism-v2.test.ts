// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/world-realism-v2/world-realism-v2.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeatureContext } from '../types.ts'
import walls from '../city-wall-stone-detail/register.ts'
import { BOX, Contacts, dealMotes, Drift, Haze, RINGS } from './air.ts'
import { addLayer, Dresser, fits, LAYER_KEY } from './layer.ts'
import { aroundDraw, FieldLight, lean } from './light.ts'
import { BUDGET, KINDS, LIGHTS, MOTES, mute, SURFACES, surfaceOf } from './looks.ts'
import plugin from './register.ts'
import { paintSurface, paintSurfaces } from './textures.ts'

const close = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)
const luma = (c: { r: number; g: number; b: number }): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b

// ---------- the close-ups: the same every time, seamless, no change of brightness as a whole, never flat ----------
const N = 64
for (const kind of KINDS) {
  const p = paintSurface(kind, N)
  assert.deepEqual(paintSurface(kind, N), p, `${kind}: the same every time`)
  let tone = 0
  let tilt = 0
  let open = 0
  for (let i = 0; i < p.length; i += 4) {
    tone += p[i + 3]
    tilt += Math.abs(p[i] - 127.5) + Math.abs(p[i + 1] - 127.5)
    open += p[i + 2]
  }
  const n = N * N
  close(tone / n, 127.5, 5, `${kind}: its tone`)
  assert.ok(tilt / n > 2, `${kind} is flat: ${tilt / n}`)
  assert.ok(open / n > 170 && open / n < 254, `${kind}: hollows ${open / n}`)
  // no seam: the step over the edge is like any other
  const step = (x0: number, x1: number): number => {
    let sum = 0
    for (let y = 0; y < N; y++) sum += Math.abs(p[(y * N + x0) * 4 + 3] - p[(y * N + x1) * 4 + 3])
    return sum / N
  }
  let inside = 0
  for (let x = 0; x < N - 1; x++) inside = Math.max(inside, step(x, x + 1))
  assert.ok(step(N - 1, 0) <= inside * 1.25 + 1, `${kind}: a seam of ${step(N - 1, 0)}, ${inside} inside`)
}

// ---------- what things are made of ----------
for (const [material, mesh, want] of [
  ['fort-masonry', '', 'masonry'], ['', 'wall-defense-stone', 'masonry'], ['fort-timber', '', 'timber'], ['eb-building-metal', '', 'metal'],
  ['city-paving', '', 'paving'], ['city-ground', '', 'earth'], ['', 'cloth', 'cloth'], ['city-hills', '', 'hills'], ['', '', 'plain'],
  ['eb-citizen', '', 'soldier'], ['', 'wall-defense-garrison', 'soldier'], ['eb-building-glow', '', null], ['flora-leaves', '', 'leaves'], ['city-water', '', null],
] as const) assert.equal(surfaceOf(material, mesh), want, `${material}/${mesh}`)
for (const [id, s] of Object.entries(SURFACES)) assert.ok(s.most <= 0.7 && s.colour > 0.6 && s.colour <= 1, id)
assert.ok(SURFACES.soldier.most < 0.5 && SURFACES.soldier.colour > 0.9, 'armour keeps its colour and is never washed out')

// ---------- colour ----------
{
  const c = new THREE.Color(0.8, 0.2, 0.1)
  const y = luma(c)
  mute(c, 0.5)
  close(luma(c), y, 1e-6, 'as bright as it was')
  assert.ok(c.r < 0.8 && c.g > 0.2)
  lean(c, new THREE.Color(0x8fb4dc), 1)
  close(luma(c), y, 1e-6, 'as bright as it was')
  assert.ok(c.b > c.r, 'and cool now')
}
for (const f of FACTION_IDS) {
  const [sun, sky, bounce] = [LIGHTS[f].sun, LIGHTS[f].sky, LIGHTS[f].bounce].map((h) => new THREE.Color(h))
  assert.ok(sun.r > sun.b && sky.b > sky.r, `${f}: a warm key and a cool fill`)
  if (f !== 'tide') assert.ok(bounce.r > bounce.b, `${f}: a warm bounce`)
  close(Object.values(MOTES[f].mix).reduce((a, b) => a + b), 1, 1e-9, `${f}: its motes' shares`)
}

// ---------- the layer in three.js's own shader, over somebody else's, and off again ----------
{
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  assert.ok(fits({ vertexShader, fragmentShader }), 'three.js still has the places the layer needs')
  for (const fine of [true, false]) {
    const s = { uniforms: {}, vertexShader, fragmentShader }
    assert.ok(addLayer(s, { wrOn: { value: 1 } }, fine))
    assert.ok(fits(s), 'and another layer can still follow')
    assert.equal((s.fragmentShader.match(/textureGrad\(/g) ?? []).length, fine ? 3 : 2)
  }
  const bare = { uniforms: {}, vertexShader, fragmentShader: 'void main() {}' }
  assert.equal(addLayer(bare, {}, true), false)
  assert.equal(bare.fragmentShader, 'void main() {}', 'a shader without them is left alone')

  const dresser = new Dresser(await paintSurfaces(8), true)
  let own = 0
  const m = new THREE.MeshStandardMaterial({ name: 'fort-masonry' })
  const mine = (m.onBeforeCompile = () => { own++ })
  const key = m.customProgramCacheKey()
  const glass = new THREE.MeshStandardMaterial({ name: 'x', transparent: true })
  const topped = new THREE.MeshStandardMaterial({ name: 'fort-iron' })
  const root = new THREE.Group().add(new THREE.Mesh(undefined, m), new THREE.Mesh(undefined, m), new THREE.Mesh(undefined, glass), new THREE.Mesh(undefined, topped))
  assert.equal(dresser.dress(root), 2, 'each material once, and nothing you can look through')
  assert.equal(dresser.dress(root), 0)
  assert.equal(m.customProgramCacheKey(), key + LAYER_KEY)
  const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader, fragmentShader }
  m.onBeforeCompile(s as never, null as never)
  assert.ok(own === 1 && s.uniforms.wrOn.value === 1 && s.fragmentShader.includes('wrOpen'))
  const theirs = (topped.onBeforeCompile = () => undefined)
  dresser.dispose()
  assert.equal(m.onBeforeCompile, mine)
  assert.equal(m.customProgramCacheKey(), key)
  assert.equal(topped.onBeforeCompile, theirs, 'a layer put over ours stays')
  assert.equal(s.uniforms.wrOn.value, 0, 'and ours lies still under it')
  assert.equal(dresser.size, 0)
}

// ---------- round a draw: what is borrowed is given back, whoever listens beside us ----------
{
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xffeedd, 3)
  const hemi = new THREE.HemisphereLight(0xc5d7ea, 0x7a6246, 1)
  scene.add(hemi, sun)
  const field = new FieldLight(scene, () => 'flame')
  assert.ok(field.find())
  let seen = 0
  const off = aroundDraw(scene, () => field.wear(), () => field.bare())
  const draw = (): void => {
    const args = [{}, scene, null, null, null, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
    scene.onBeforeRender(...args)
    seen = sun.intensity
    scene.onAfterRender(...args)
  }
  for (let i = 0; i < 3; i++) draw()
  assert.ok(seen > 3 && sun.intensity === 3 && hemi.intensity === 1 && hemi.color.getHex() === 0xc5d7ea)
  off()
  draw()
  assert.equal(seen, 3)
  assert.ok(!Object.hasOwn(scene, 'onBeforeRender') && !Object.hasOwn(scene, 'onAfterRender'))
}

// ---------- the air ----------
for (const f of FACTION_IDS) {
  const dealt = dealMotes(f, 200)
  for (const [kind, share] of Object.entries(MOTES[f].mix)) {
    close(dealt.filter((k) => k === kind).length, share * 200, 2, `${f}: ${kind}`)
    close(dealt.slice(0, 60).filter((k) => k === kind).length, share * 60, 2, `${f}: ${kind} among the first`)
  }
}
assert.ok(dealMotes('flame', 50).includes('ember') && dealMotes('tide', 50).includes('mist') && dealMotes('gale', 50).includes('leaf'))
{
  // haze between the hills' rings (CitySky: 135 to 155, 190 to 235, 260 to 347), the farthest drawn first
  assert.ok(RINGS[0].r > RINGS[1].r && RINGS[1].r > RINGS[2].r && RINGS[2].r > 155 && RINGS[2].r < 190 && RINGS[1].r > 235 && RINGS[1].r < 260)
  assert.ok(BOX.x > 10)
  const c = new Contacts(3)
  c.begin()
  c.end()
  assert.equal(c.mesh.visible, false, 'nobody about, nothing drawn')
  c.begin()
  for (let i = 0; i < 5; i++) c.add(i, 7, 2, 0.5)
  c.end()
  assert.equal(c.mesh.count, 3)
  const at = new THREE.Matrix4()
  c.mesh.getMatrixAt(2, at)
  assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(at).toArray().map((v) => +v.toFixed(2)), [2, 7.01, 2])
  c.dispose()
  const d = new Drift('stone', 100, 1, 1)
  d.share(0.35)
  assert.equal(d.mesh.geometry.instanceCount, 35)
  d.dispose()
  new Haze().dispose()
}

// ---------- the real cities, beside the feature that lays their walls: on as they are built, off with them ----------
const own = CityWorld.prototype.build
const field = new THREE.Scene()
const ctx = { mode: 'city', scene: field, element: 'fire', paused: false, hook: () => null } as unknown as FeatureContext
const leaveWalls = walls.mount!(ctx) as () => void
const leave = plugin.mount!(ctx) as () => void
const frame = { toneMappingExposure: 1 }
for (const [i, faction] of FACTION_IDS.entries()) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: i % 2 ? 'night' : 'goldenHour' })
  const { scene } = world
  assert.equal(await world.build(async () => undefined), true)
  const city = plugin.city
  assert.ok(city, faction)
  assert.ok(city!.info().layers >= 12, `${faction}: ${city!.info().layers} layers`)
  assert.ok(city!.info().objects <= 8, 'the promised draw calls')
  const mine = scene.children.filter((o) => o.name.startsWith('world-realism-'))
  assert.equal(mine.length, city!.info().objects)

  const sun = scene.getObjectByName('city-sun') as THREE.DirectionalLight
  const was = [sun.intensity, sun.color.getHex(), scene.environmentIntensity, (scene.fog as THREE.FogExp2).density]
  const draw = (): number => {
    const args = [frame, scene, new THREE.PerspectiveCamera(), null, null, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
    scene.onBeforeRender(...args)
    const seen = sun.intensity
    scene.onAfterRender(...args)
    return seen
  }
  assert.notEqual(draw(), was[0])
  draw()
  assert.deepEqual([sun.intensity, sun.color.getHex(), scene.environmentIntensity, (scene.fog as THREE.FogExp2).density], was, `${faction}: the light is given back`)
  assert.equal(frame.toneMappingExposure, 1)

  plugin.update!(ctx, 1 / 60)
  assert.ok(city!.info().people > 0, `${faction}: somebody stands about`)
  // Defend: a raid's ground and ramparts are dressed as they come, once
  const stone = new THREE.MeshStandardMaterial()
  const ramparts = new THREE.Mesh(new THREE.BoxGeometry(), stone)
  ramparts.name = 'wall-defense-stone'
  const raid = new THREE.Group().add(ramparts)
  raid.name = 'city-defense'
  const layers = city!.info().layers
  scene.add(raid)
  assert.ok(city!.info().layers > layers && stone.customProgramCacheKey().includes(LAYER_KEY))
  scene.remove(raid)
  // and what another feature hangs in the yard later, but no fighter
  const flag = new THREE.MeshStandardMaterial({ name: 'banners-outpost' })
  const skin = new THREE.MeshStandardMaterial()
  const yard = scene.children.find((o) => o.name === 'outpost')!
  yard.add(new THREE.Mesh(new THREE.PlaneGeometry(), flag))
  scene.add(new THREE.Group().add(new THREE.SkinnedMesh(new THREE.BoxGeometry(), skin), new THREE.Mesh(new THREE.BoxGeometry(), skin)))
  assert.ok(flag.customProgramCacheKey().includes(LAYER_KEY) && !skin.customProgramCacheKey().includes(LAYER_KEY))

  world.dispose()
  assert.equal(plugin.city, null, 'gone with its city')
  assert.ok(mine.every((o) => !o.parent))
  assert.ok(!stone.customProgramCacheKey().includes(LAYER_KEY) && !flag.customProgramCacheKey().includes(LAYER_KEY))
  assert.ok(!Object.hasOwn(world, 'dispose'))
}

// leaving the walk takes it off a city that still stands, and so does the plugin going
{
  const world = new CityWorld({ faction: 'gale', seed: 2, quality: 'low', time: 'midday' })
  await world.build(async () => undefined)
  assert.ok(plugin.city)
  plugin.onModeChange!(ctx, 'menu')
  assert.equal(plugin.city, null)
  assert.ok(!world.scene.children.some((o) => o.name.startsWith('world-realism-')))
  world.dispose()
}
leave()
leaveWalls()
assert.equal(CityWorld.prototype.build, own)
for (const b of Object.values(BUDGET)) assert.ok(b.motes <= 200)
console.log('world-realism-v2 ok')
