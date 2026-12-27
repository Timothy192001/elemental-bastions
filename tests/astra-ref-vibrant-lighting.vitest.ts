import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { CharacterFlair } from '../src/character/flair.ts'
import { RIM, type Captain, type CaptainState } from '../src/game/captain.ts'
import { chargeNow, showCharge, tellThrown } from '../src/game/hold-charge.ts'
import { setImpacts, type ImpactVisuals } from '../src/game/impact-visuals.ts'
import { surfaceAt } from '../src/game/terrain.ts'
import { skyUniforms } from '../src/game/sky-dome.ts'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/astra-ref-vibrant-lighting/register.ts'
import { daylight } from '../src/features/astra-ref-vibrant-lighting/daylight.ts'
import { Impacts } from '../src/features/astra-ref-vibrant-lighting/impacts.ts'
import { Pulse, tints } from '../src/features/astra-ref-vibrant-lighting/lights.ts'

describe('elemental light', () => {
  it('peaks on release, fades, and reuses the light for each element', () => {
    const pulse = new Pulse()
    const light = pulse.light
    for (const f of ['flame', 'tide', 'stone', 'gale'] as const) {
      pulse.start(f, 5, 0.2, 0.4)
      expect(light.color.equals(tints[f])).toBe(true)
      expect(light.intensity).toBe(0)
      pulse.step(0.1)
      expect(light.intensity).toBeGreaterThan(0)
      expect(light.intensity).toBeLessThan(5)
      pulse.step(0.1)
      expect(light.intensity).toBe(5)
      pulse.step(0.2)
      expect(light.intensity).toBeCloseTo(1.25)
      pulse.step(0.21)
      expect(light.intensity).toBe(0)
      expect(pulse.light).toBe(light)
      expect(light.visible).toBe(true)
    }
  })

  it('keeps ring, chip and GPU buffers bounded through overlapping volleys', () => {
    const fx = new Impacts()
    const { geometry } = fx.mesh
    const data = geometry.getAttribute('centre').array
    const original = fx.rings.slice()
    const chips = original.map(r => r.chips.slice())
    for (let i = 0; i < 180; i++) {
      const x = (i % 6) * 2
      expect(fx.hit('stone', x, surfaceAt(x, 0), 0, 1, 1, false)).toBe(true)
      expect(fx.hit('stone', x, surfaceAt(x, 0), 0, 1, 1, false)).toBe(false)
      fx.step(0.03)
      expect(geometry.instanceCount).toBeGreaterThan(1)
      expect(geometry.instanceCount).toBeLessThanOrEqual(data.length / 12)
    }
    expect(geometry.getAttribute('centre').array).toBe(data)
    expect(data.every(Number.isFinite)).toBe(true)
    expect(fx.rings).toHaveLength(original.length)
    original.forEach((r, i) => {
      expect(fx.rings[i]).toBe(r)
      expect(r.chips).toHaveLength(chips[i].length)
      r.chips.forEach((c,j) => expect(c).toBe(chips[i][j]))
    })
    fx.step(0.6)
    expect(fx.mesh.visible).toBe(false)
    fx.hit('tide', 0, surfaceAt(0,0), 0, 1, 1, true)
    fx.step(0.03)
    expect(geometry.instanceCount).toBe(1)
    fx.dispose()
  })

  it('borrows daylight only for the draw and leaves night and disabled shadows alone', () => {
    const scene = new THREE.Scene()
    const sun = new THREE.DirectionalLight(0xffddbb, 4)
    sun.shadow.intensity = 0
    const sky = skyUniforms()
    sky.uMid.value.set(0.4, 0.45, 0.6)
    scene.add(sun, new THREE.Mesh(undefined, new THREE.ShaderMaterial({ uniforms: sky })))
    const key = sun.color.clone(), mid = sky.uMid.value.clone(), fill = RIM.viewFill.value
    const before = vi.fn(), after = vi.fn()
    scene.onBeforeRender = before
    scene.onAfterRender = after
    const remove = daylight(scene, () => true)
    try {
      for (let i = 0; i < 2; i++) {
        Reflect.apply(scene.onBeforeRender, scene, [])
        expect(sun.intensity).toBeGreaterThan(4)
        expect(sun.shadow.intensity).toBe(0)
        expect(sky.uMid.value.z).toBeGreaterThan(mid.z)
        expect(RIM.viewFill.value).toBeGreaterThan(fill)
        Reflect.apply(scene.onAfterRender, scene, [])
        expect(sun.intensity).toBe(4)
        expect(sun.color).toEqual(key)
        expect(sky.uMid.value).toEqual(mid)
        expect(RIM.viewFill.value).toBe(fill)
      }
      sun.color.setHex(0xc9d3ee)
      Reflect.apply(scene.onBeforeRender, scene, [])
      expect(sun.intensity).toBe(4)
      expect(RIM.viewFill.value).toBe(fill)
      Reflect.apply(scene.onAfterRender, scene, [])
    } finally {
      remove()
    }
    expect(scene.onBeforeRender).toBe(before)
    expect(scene.onAfterRender).toBe(after)
  })

  it.each([true, false])('tracks the player and ground hits across pause and rematch (phone %s)', phone => {
    vi.stubGlobal('matchMedia', () => ({ matches: phone }))
    const charge = { ...chargeNow.match }
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
    const game = { scene, camera, phase: 'play', mode: 'duel', paused: false }
    const ctx = game as FeatureContext
    const proto = CharacterFlair.prototype
    const body = vi.spyOn(proto, 'body').mockImplementation(() => {})
    const frame = vi.spyOn(proto, 'frame').mockImplementation(() => {})
    const blast = vi.fn()
    const bus = { blast } as unknown as ImpactVisuals
    setImpacts(bus)
    const remove = plugin.mount!(ctx)
    try {
      plugin.onModeChange!(ctx, game.mode)
      const lights = scene.children.filter(o => o instanceof THREE.PointLight)
      expect(lights).toHaveLength(phone ? 1 : 2)
      const marks = scene.children.find(o => o instanceof THREE.Mesh)!
      const root = new THREE.Group(), twist = new THREE.Group(), figure = new THREE.Group()
      figure.add(twist)
      twist.add(root)
      const hero = { root, animator: { motion: null } } as unknown as Captain
      const s = { alive: true, cast: 'spell', castLead: 0.1, comboStep: -1 } as CaptainState
      proto.frame(0.016, {} as never, hero, null, camera)
      proto.body({ ...hero }, 'fire', 0.016, s, 0)
      plugin.update!(ctx, 0.1)
      expect(lights[0].intensity).toBe(0)
      proto.body(hero, 'water', 0.016, s, 0)
      plugin.update!(ctx, 0.1)
      expect(lights[0].intensity).toBeGreaterThan(0)
      expect(lights[0].position.z).toBeLessThan(figure.position.z)
      expect(lights[0].color).toEqual(tints.tide)
      s.cast = ''
      for (let i = 0; i < 5; i++) plugin.update!(ctx, 0.1)
      showCharge(chargeNow.match, true, 'stone', 1)
      proto.body(hero, 'fire', 0.016, s, 0)
      plugin.update!(ctx, 0.08)
      const held = lights[0].intensity
      expect(held).toBeGreaterThan(0)
      showCharge(chargeNow.match, false)
      tellThrown(chargeNow.match, 'stone', 1)
      proto.body(hero, 'fire', 0.016, s, 0)
      plugin.update!(ctx, 0.08)
      expect(lights[0].intensity).toBeGreaterThan(held)
      expect(lights[0].color).toEqual(tints.stone)
      const y = surfaceAt(0, 0)
      bus.blast('fire', 0, y, 0, 1, 0.4)
      bus.blast('earth', 0, y + 6, 0, 1)
      plugin.update!(ctx, 0.016)
      expect(marks.visible).toBe(false)
      bus.blast('air', 0, y, 0, 1)
      plugin.update!(ctx, 0.016)
      expect(blast).toHaveBeenCalledTimes(3)
      expect(marks.visible).toBe(true)
      const active = lights[phone ? 0 : 1]
      const peak = active.intensity
      expect(peak).toBeGreaterThan(0)
      game.paused = true
      plugin.update!(ctx, 0.1)
      expect(active.intensity).toBe(peak)
      game.phase = 'ended'
      plugin.update!(ctx, 0.1)
      expect(marks.visible).toBe(false)
      for (const l of lights) {
        expect(l.intensity).toBe(0)
        expect(l.parent).toBe(scene)
      }
      game.phase = 'play'
      game.paused = false
      plugin.update!(ctx, 0.1)
      expect(marks.visible).toBe(false)
      expect(scene.children.filter(o => o instanceof THREE.PointLight)).toEqual(lights)
    } finally {
      if (remove) remove()
      Object.assign(chargeNow.match, charge)
      vi.unstubAllGlobals()
      setImpacts(null)
      body.mockRestore()
      frame.mockRestore()
    }
    expect(bus.blast).toBe(blast)
    expect(scene.children).toHaveLength(0)
  })
})
