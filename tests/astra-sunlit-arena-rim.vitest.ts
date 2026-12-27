import * as T from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { CityWorld } from '../src/bases/integration/city-details/city.ts'
import plugin from '../src/features/astra-sunlit-arena-rim/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { RIM } from '../src/game/captain.ts'
import { ContactShadows } from '../src/game/contact-shadow.ts'
import * as settings from '../src/game/settings.ts'

const initial = RIM.color.value.clone()
const fill = RIM.viewFill.value
let off: (() => void) | void
afterEach(() => {
  off?.()
  off = undefined
  RIM.color.value.copy(initial)
  RIM.viewFill.value = fill
  vi.restoreAllMocks()
})

function stage(city: boolean) {
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xfff2da, city ? 3.6 : 4.5)
  const sky = new T.HemisphereLight(0xcceeff, 0x908060, 1.2)
  const spell = new T.PointLight(0xff4400, 5)
  if (city) {
    const air = new T.Group()
    air.name = 'city-atmosphere'
    sun.name = 'city-sun'
    air.add(sun, sky)
    scene.add(air)
  } else scene.add(sun, sky)
  scene.add(spell)
  const camera = new T.PerspectiveCamera()
  const renderer = { toneMappingExposure: 1 } as T.WebGLRenderer
  const floor = new T.MeshStandardMaterial()
  const turf = new T.MeshStandardMaterial({ name: 'vibrant-turf' })
  const props = new T.MeshBasicMaterial({ opacity: 0.31 })
  const tint = new T.Vector3(2, 2, 2)
  const slab = new T.Color()
  const ao = { value: 0.6 }
  const compile: typeof floor.onBeforeCompile = shader => {
    const u = shader.uniforms
    if (city) u.ocSlabTint = { value: slab }
    else {
      u.uCourtTint = { value: tint }
      u.uLush = { value: 0.82 }
      u.uAoK = ao
    }
  }
  floor.onBeforeCompile = compile
  floor.customProgramCacheKey = () => city ? 'open-starter-courtyard' : 'eb-ground-court'
  const ground = new T.Mesh(new T.PlaneGeometry(), floor)
  if (city) {
    floor.name = 'courtyard-earth'
    scene.add(ground)
  } else {
    const group = new T.Group()
    group.name = 'ground'
    group.add(ground)
    scene.add(group)
  }
  function finish() {
    const boots = new ContactShadows(scene, true)
    const material = boots.mesh.material as T.ShaderMaterial
    if (city) {
      boots.mesh.name = 'hero-boot-contact'
      scene.add(Object.assign(new T.Mesh(ground.geometry, props), { name: 'courtyard-contact' }))
    }
    scene.add(new T.Mesh(ground.geometry, turf))
    const shader = { uniforms: {} } as T.WebGLProgramParametersWithUniforms
    floor.onBeforeCompile(shader, renderer)
    return { u: shader.uniforms, material }
  }
  const begin = () => scene.onBeforeRender(renderer, scene, camera, ground.geometry, floor, null!)
  const end = () => scene.onAfterRender(renderer, scene, camera, ground.geometry, floor, null!)
  return { scene, sun, sky, spell, floor, turf, props, tint, ao, compile, finish, begin, end, renderer }
}

async function setup() {
  const field = stage(false)
  const city = stage(true)
  const options = settings.getSettings()
  vi.spyOn(settings, 'getSettings').mockReturnValue(options)
  const build = vi.spyOn(CityWorld.prototype, 'build').mockResolvedValue(true)
  vi.spyOn(CityWorld.prototype, 'dispose').mockImplementation(() => {})
  const world = Object.assign(Object.create(CityWorld.prototype), { scene: city.scene }) as CityWorld
  const state = { scene: field.scene, mode: 'duel', phase: 'play' }
  const ctx = state as FeatureContext
  off = plugin.mount!(ctx)
  await world.build(async () => {})
  function enter(mode: string) {
    state.mode = mode
    plugin.onModeChange!(ctx, mode)
  }
  enter('duel')
  const step = () => plugin.update!(ctx, 1 / 60)
  return { field: { ...field, ...field.finish() }, city: { ...city, ...city.finish() }, world, options, enter, step, build }
}

it('registers for Base and matches and borrows each scene only during its draw', async () => {
  expect(plugin.id).toBe('astra-sunlit-arena-rim')
  expect(plugin.label).toBeTruthy()
  expect(plugin.modes).toBeUndefined()
  const { field, city, enter, step } = await setup()
  RIM.viewFill.value = 0.22
  const calls = field.scene.children.length
  for (const mode of ['duel', 'trial2', 'stand']) {
    enter(mode)
    step()
    field.begin()
    expect(field.sun.intensity).toBeGreaterThan(4.5)
    expect(field.sky.intensity).toBeLessThan(1.2)
    expect(field.u.uCourtTint.value.x).toBeGreaterThan(field.tint.x)
    expect(field.u.uLush.value).toBeGreaterThan(0.82)
    field.ao.value = 0.85
    expect(field.u.uAoK.value).toBeGreaterThan(0.85)
    expect(field.turf.color.g).toBeGreaterThan(field.turf.color.r)
    expect(field.material.uniforms.uSoleShade.value).toBeGreaterThan(0)
    expect(RIM.color.value.r).toBeGreaterThan(initial.r)
    expect(RIM.viewFill.value).toBeLessThan(0.22)
    expect(field.spell.intensity).toBe(5)
    expect(field.renderer.toneMappingExposure).toBe(1)
    field.end()
    expect(field.sun.intensity).toBe(4.5)
    expect(field.sun.color.getHex()).toBe(0xfff2da)
    expect(field.u.uCourtTint.value).toBe(field.tint)
    expect(field.u.uAoK.value).toBe(0.85)
    expect(field.turf.color.r).toBe(1)
    expect(RIM.color.value).toEqual(initial)
    expect(RIM.viewFill.value).toBe(0.22)
  }
  expect(field.scene.children.length).toBe(calls)
  expect(field.floor.version).toBe(0)
  for (const mode of ['city', 'base', 'visit']) {
    enter(mode)
    step()
    field.begin()
    expect(field.sun.intensity).toBe(4.5)
    field.end()
    city.begin()
    expect(city.u.ocSlabTint.value.r).toBeGreaterThan(1)
    expect(city.props.opacity).toBeGreaterThan(0.31)
    expect(city.material.uniforms.uSoleShade.value).toBeGreaterThan(0)
    expect(city.sun.intensity).toBeGreaterThan(3.6)
    expect(RIM.color.value.r).toBeGreaterThan(initial.r)
    city.end()
    expect(city.props.opacity).toBe(0.31)
    expect(city.sun.intensity).toBe(3.6)
  }
})

it('respects dim skies, quiet settings, shadow controls and interrupted draws', async () => {
  const { field, city, enter, step, options, build } = await setup()
  options.quality = 'low'
  options.reduceMotion = true
  field.sun.shadow.intensity = 0
  step()
  field.begin()
  expect(field.material.uniforms.uSoleShade.value).toBe(0)
  expect(field.u.uAoK.value).toBe(field.ao.value)
  expect(field.sun.shadow.intensity).toBe(0)
  enter('menu')
  expect(field.sun.intensity).toBe(4.5)
  expect(RIM.color.value).toEqual(initial)
  enter('duel')
  options.timeOfDay = 'night'
  step()
  field.begin()
  expect(field.sun.intensity).toBe(4.5)
  field.end()
  enter('city')
  city.sun.intensity = 1.5
  city.begin()
  expect(city.props.opacity).toBe(0.31)
  city.end()
  city.sun.intensity = 3.6
  city.begin()
  off?.()
  off = undefined
  expect(city.sun.intensity).toBe(3.6)
  expect(city.props.opacity).toBe(0.31)
  expect(city.turf.color.g).toBe(1)
  expect(RIM.color.value).toEqual(initial)
  expect(CityWorld.prototype.build).toBe(build)
  for (const place of [field, city]) {
    expect(place.floor.onBeforeCompile).toBe(place.compile)
    expect(place.scene.onBeforeRender).toBe(T.Scene.prototype.onBeforeRender)
    expect(place.scene.onAfterRender).toBe(T.Scene.prototype.onAfterRender)
    expect(place.material.fragmentShader).not.toContain('uSoleShade')
    expect(place.material.uniforms.uSoleShade).toBeUndefined()
  }
})

it('keeps update and the active draw callbacks within the tick budget', async () => {
  const { field, city, enter, step } = await setup()
  for (const mode of ['city', 'duel']) {
    enter(mode)
    const place = mode === 'city' ? city : field
    const uniform = place.u.ocSlabTint ?? place.u.uCourtTint
    const n = 4096
    let sum = 0
    for (const draw of [false, true]) {
      const run = () => {
        for (let i = 0; i < n; i++) {
          step()
          if (draw) {
            place.begin()
            sum += uniform.value.x ?? uniform.value.r
            place.end()
          }
        }
      }
      for (let i = 0; i < 6; i++) run()
      const samples: number[] = []
      for (let i = 0; i < 11; i++) {
        const before = process.memoryUsage().heapUsed
        run()
        samples.push((process.memoryUsage().heapUsed - before) / n)
      }
      const median = samples.sort((a, b) => a - b)[5]
      console.log(process.version, mode, draw ? 'update + draw' : 'update', median.toFixed(2), 'bytes/tick')
      expect(median).toBeGreaterThanOrEqual(0)
      expect(median).toBeLessThan(draw ? 128 : 2)
    }
    expect(sum).toBeGreaterThan(n)
  }
})
