import { expect, it } from 'vitest'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { toElement } from '../src/bases/core/index.ts'
import type { Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { View } from '../src/features/siege-bf-massed-march/view.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import { plan, nearest } from '../src/features/siege-bf-trench-lines/plan.ts'
import { Ranks } from '../src/features/siege-bf-massed-march/ranks.ts'
import { Field } from '../src/features/siege-bf-massed-march/field.ts'
import plugin from '../src/features/siege-bf-massed-march/register.ts'

function match() {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  return m
}

function open() {
  const f = match().ground.field
  f.obstacles = []
  return new Ranks(f, [], 14, 12)
}

function march(r: Ranks, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) r.step(1 / 30)
}

it('keeps both armies dressed at a walk and drives the gait by distance covered', () => {
  expect(plugin.modes).toEqual(['siege'])
  const r = open()
  expect(r.x.length).toBeGreaterThanOrEqual(1000)
  march(r, 3)
  for (let i = 0; i < 6; i++) {
    const k = r.size * i
    const distance = (j: number) => Math.sqrt((r.x[k] - r.x[j]) ** 2 + (r.z[k] - r.z[j]) ** 2)
    expect(distance(k + 1)).toBeCloseTo(1.12)
    expect(distance(k + r.files)).toBeCloseTo(1.38)
    expect(r.travel[k]).toBeGreaterThan(3)
    expect(r.speed[k]).toBeCloseTo(1.52)
    expect(r.blocks[i].contact).toBe(-1)
  }
})

it('holds a stationary shield wall, advances, then charges', () => {
  const r = open()
  r.give('hold')
  march(r, 4)
  const x = r.x[0], z = r.z[0]
  march(r, 1)
  expect(r.x[0]).toBe(x)
  expect(r.z[0]).toBe(z)
  expect(r.x[1] - r.x[0]).toBeCloseTo(0.91)
  r.give('advance')
  march(r, 1)
  const walk = r.blocks[0].speed
  r.give('charge')
  march(r, 1)
  expect(r.blocks[0].speed).toBeGreaterThan(2 * walk)
})

it.each(['left', 'right', 'pincer'] as const)('sweeps wide and draws a counter to %s', order => {
  const r = open()
  r.give(order)
  march(r, 4)
  for (const i of [1, 2]) {
    const wide = order === 'pincer' || (i === 1 ? order === 'left' : order === 'right')
    expect(Math.abs(r.blocks[i].x) > 42).toBe(wide)
    expect(Math.abs(r.blocks[i + 3].tx) === 46).toBe(wide)
  }
  expect(r.blocks[0].speed).toBeLessThan(1.52)
})

it.each([0, 1, 2] as const)('concentrates through the cross-road to sector %i and pulls in support', sector => {
  const r = open()
  r.give('concentrate', sector)
  march(r, 10)
  expect(r.blocks.filter(b => b.sector === sector)).toHaveLength(5)
  const goal = r.blocks[sector].x
  for (const b of r.blocks.slice(0, 3)) expect(Math.abs(b.tx - goal)).toBeLessThan(15)
})

it('keeps the middle back until a wing needs relief', () => {
  const r = open()
  const z = r.blocks[0].z
  r.give('reserve')
  march(r, 3)
  expect(r.blocks[0].z).toBe(z)
  r.blocks[2].strength = 0.5
  march(r, 2)
  expect(r.blocks[0].sector).toBe(2)
  expect(r.blocks[0].z).toBeGreaterThan(z + 4)
})

it('passes the trench through openings and restores the free combat step at contact', () => {
  const m = match(), cuts = plan(m.ground.field)
  const army = new Army(m, 'low'), guards = new FieldArmy(m)
  const field = new Field(m, cuts, 'low'), r = field.ranks
  const walk = m['walk']
  field.bind([army, guards])
  m.begin()
  for (let i = 0; i < 420; i++) {
    m.step(1 / 30)
    army.step(1 / 30)
    guards.step(1 / 30)
    if (i === 30) {
      expect(field.lines.every(l => !l.free)).toBe(true)
      expect(army.figures[0].z).toBeCloseTo(r.z[r.files * 2])
    }
    if (i % 30 === 0) {
      let min = Infinity
      for (let j = 0; j < r.x.length; j++) min = Math.min(min, nearest(r.x[j], r.z[j], cuts))
      expect(min).toBeGreaterThan(1.3)
    }
  }
  expect(field.lines.every(l => l.free)).toBe(true)
  expect(r.blocks[0].contact).toBe(3)
  expect(r.swing.some(v => v >= 0)).toBe(true)
  const before = field.lines.reduce((sum, l) => sum + l.men.reduce((n, s) => n + s.hitsN, 0), 0)
  for (let i = 0; i < 120; i++) {
    m.step(1 / 30)
    guards.step(1 / 30)
  }
  const after = field.lines.reduce((sum, l) => sum + l.men.reduce((n, s) => n + s.hitsN, 0), 0)
  expect(after).toBeGreaterThan(before)
  field.dispose()
  expect(m['walk']).toBe(walk)
})

it('reacts to accepted drawer commands and leaves detached squads alone', () => {
  const m = match(), army = new Army(m, 'medium'), guards = new FieldArmy(m)
  const field = new Field(m, [], 'medium')
  field.bind([army, guards])
  m.begin()
  m.step(1 / 30)
  expect(army.give('left')).toBeNull()
  m.step(1 / 30)
  expect(field.ranks.order).toBe('left')
  expect(field.give('concentrate', 2)).toBeNull()
  m.step(1 / 30)
  expect(field.ranks.blocks[1].sector).toBe(2)
  const l = field.lines[0]
  expect(m.command({ command: 'regroup', squads: [l.band.id] }).ok).toBe(true)
  m.step(1 / 30)
  expect(l.free).toBe(true)
  expect(field.ranks.order).toBe('concentrate')
  field.dispose()
})

it('keeps the large formation under the tick budget', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc')
  const m = match(), f = m.ground.field
  const r = new Ranks(f, plan(f), 14, 12)
  m.begin()
  // A tiny baked mesh with the same instance and animation contract.
  const source = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1)
  const span = { start: 0, frames: 16, loop: true }
  const baked = {
    bands: [null, { meshes: [source], tris: 12 }],
    dur: { idle: 1, walk: 1, run: 1, sprint: 1 },
    spans: { idle: span, punch: span, walk: span, run: span, sprint: span },
    grips: new Float32Array(16 * 48),
  }
  const els = new Map([[toElement(m.o.attacker), baked], [toElement(m.o.defender), baked]])
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-80, 80, 80, -80, 1, 400)
  const frustum = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix)
  const host = { heightAt: () => 0, scene, crowd: { els, frustum }, reduceMotion: () => true } as unknown as Stage3Host
  const view = new View(host, m, r)

  function run() {
    for (let i = 0; i < 250; i++) {
      r.step(1 / 60)
      view.frame(1 / 60)
    }
  }
  run()
  run()
  run()
  let least = Infinity
  for (let k = 0; k < 4; k++) {
    gc()
    const before = process.memoryUsage().heapUsed
    run()
    const bytes = (process.memoryUsage().heapUsed - before) / 250
    if (bytes >= 0) least = Math.min(least, bytes)
  }
  console.info('Massed march', least.toFixed(1), 'bytes per tick')
  const streams = view.root.children.filter(o => o.name.startsWith('files-')) as THREE.InstancedMesh[]
  expect(streams.map(o => o.count)).toEqual([504, 504])
  expect(source.count).toBe(1)
  view.dispose()
  expect(scene.children.length).toBe(0)
  expect(least).toBeLessThan(6000)
})
