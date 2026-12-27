import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Momentum } from '../src/features/astra-ref-ribbon-speed/camera.ts'
import { Puffs } from '../src/features/astra-ref-ribbon-speed/effects.ts'
import { LENGTH, LIFE, LINKS, Sash } from '../src/features/astra-ref-ribbon-speed/physics.ts'
import plugin from '../src/features/astra-ref-ribbon-speed/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'

describe('waist sash', () => {
  it.each([30, 60, 120])('streams, trails a turn and settles at %i Hz', hz => {
    const sash = new Sash()
    const p = sash.points, tip = LINKS * 3
    let x = 0, z = 0, error = 0
    function move(vx: number, vz: number) {
      x += vx / hz
      z += vz / hz
      sash.anchor.x = x
      sash.anchor.y = 1
      sash.anchor.z = z
      sash.step(1 / hz, vx, vz)
      for (let i = 3; i < p.length; i += 3) {
        const a = p[i] - p[i - 3], b = p[i + 1] - p[i - 2], c = p[i + 2] - p[i - 1]
        error = Math.max(error, Math.abs(Math.sqrt(a * a + b * b + c * c) - LENGTH))
      }
    }
    for (let i = 0; i < hz; i++) move(0, 6)
    expect(p[tip + 2] - z).toBeLessThan(-0.6)
    move(6, 0)
    expect(p[tip + 2] - z).toBeLessThan(-0.45)
    for (let i = 1; i < hz; i++) move(6, 0)
    expect(p[tip] - x).toBeLessThan(-0.6)
    for (let i = 0; i < hz; i++) move(0, 0)
    expect(p[tip + 1]).toBeLessThan(0.25)
    expect(error).toBeLessThan(1e-10)
    expect(p[0]).toBe(x)
    expect(p[2]).toBe(z)
    expect(sash.points).toBe(p)
  })
})

it('pools one burst per new sprint contact, even through speed changes', () => {
  const dust = new Puffs()
  const slots = dust.slots.slice()
  const touch = (down: boolean, fast: boolean, x = 0) => {
    dust.origin.x = x
    dust.origin.y = 2
    dust.origin.z = 4
    if (dust.landed(0, down) && fast) dust.emit(0, 6)
  }
  touch(false, false)
  touch(true, false)
  touch(true, true)
  dust.step(0)
  expect(dust.mesh.count).toBe(0)
  for (let i = 1; i <= 4; i++) {
    touch(false, true)
    touch(true, true, i)
    touch(true, true, 99)
    dust.step(0.02)
    expect(dust.mesh.count).toBe(Math.min(3 * i, slots.length))
  }
  expect(slots[0].x).toBe(4)
  expect(slots[0].y).toBe(2)
  expect(slots[0].z).toBe(4)
  slots.forEach((slot, i) => expect(dust.slots[i]).toBe(slot))
  dust.step(LIFE)
  dust.step(0)
  expect(dust.mesh.visible).toBe(false)
})

it('eases within the extra lens budget and restores the latest camera after every draw', () => {
  const lens = new Momentum()
  const camera = new THREE.PerspectiveCamera(58)
  let last = 0
  for (let i = 0; i < 240; i++) {
    const sprint = i < 100
    const base = i % 2 ? 58 : 61
    camera.fov = base
    camera.position.set(1, 2, 5)
    camera.updateProjectionMatrix()
    const saved = camera.projectionMatrix.clone()
    lens.step(1 / 60, sprint)
    lens.apply(camera, false)
    const gain = camera.fov - base
    expect(gain).toBeGreaterThanOrEqual(0)
    expect(gain).toBeLessThanOrEqual(3)
    expect(sprint ? gain >= last : gain <= last).toBe(true)
    if (i === 99) {
      expect(gain).toBeGreaterThan(2.9)
      expect(camera.position.z).toBeCloseTo(4.9)
    }
    last = gain
    lens.restore()
    expect(camera.fov).toBe(base)
    expect(camera.position.z).toBe(5)
    expect(camera.projectionMatrix.equals(saved)).toBe(true)
  }
  expect(last).toBe(0)
})

it.each([true, false])('follows the live hero and releases the scene on exit (home %s)', home => {
  const scene = new THREE.Scene()
  const h = new TestHero(fighter('fire'), home)
  const camera = new THREE.PerspectiveCamera(60, home ? 390 / 844 : 844 / 390)
  const ctx = {
    mode: home ? 'city' : 'duel', phase: home ? 'menu' : 'play', camera,
    scene: home ? new THREE.Scene() : scene, player: () => h.holder.parent!.position,
  } as unknown as FeatureContext
  if (home) {
    h.holder.name = 'base-hero-test'
    scene.add(h.holder)
  } else {
    const figure = new THREE.Group(), ring = new THREE.Group()
    ring.name = 'ring'
    figure.add(h.holder, ring)
    scene.add(figure)
  }
  const before = scene.onBeforeRender, after = scene.onAfterRender
  const off = plugin.mount!(ctx)
  const args = [null, scene, camera, null, null, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
  try {
    let peaks = 0, active = false, widest = 0
    for (let i = 0; i < 210; i++) {
      const sprint = i >= 60
      const v = home ? (sprint ? 5.148 : 3.9) : 6.9
      const root = home ? h.holder : h.holder.parent!
      root.position.z += v / 60
      scene.updateMatrixWorld(true)
      h.state.speed = v
      h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
      if (!home) h.drive.wish(0, 1, sprint)
      h.drive.update(1 / 60, h.state)
      scene.updateMatrixWorld(true)
      scene.onBeforeRender(...args)
      widest = Math.max(widest, camera.fov - 60)
      const particles = scene.getObjectByName('sprint-dust') as THREE.InstancedMesh
      if (!sprint) {
        expect(particles.count).toBe(0)
        expect(widest).toBe(0)
      }
      if (particles.count && !active) peaks++
      active = particles.count > 0
      scene.onAfterRender(...args)
      expect(camera.fov).toBe(60)
    }
    expect(peaks).toBeGreaterThan(0)
    expect(widest).toBeCloseTo(home ? 4 : 3)
    expect(scene.getObjectByName('sprint-sash')).toBeDefined()
    plugin.onModeChange!(ctx, 'menu')
    expect(scene.getObjectByName('sprint-sash')).toBeUndefined()
    expect(scene.getObjectByName('sprint-dust')).toBeUndefined()
    expect(scene.onBeforeRender).toBe(before)
    expect(scene.onAfterRender).toBe(after)
  } finally {
    off?.()
  }
})
