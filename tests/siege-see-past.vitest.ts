// The hero is seen through what stands before them in a siege (src/features/siege-see-past): the rule, the piece of shader on three.js's
// own shaders, and the plugin on the real engines.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { afterEach, expect, test } from 'vitest'
import { SEE } from '../src/game/see-through.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { ON, glaze, wants } from '../src/features/siege-see-past/glass.ts'
import plugin from '../src/features/siege-see-past/register.ts'
import { PAST, SEEN_THROUGH, leftOut } from '../src/features/siege-see-past/rules.ts'
import { EngineLooks } from '../src/features/siege-ram-catapult/looks.ts'

const KEY = 'eb-see-past'
let undo: (() => void) | void

function context(): { c: FeatureContext; set(mode: string, phase: string): void; drawn: Set<unknown> } {
  const drawn = new Set<unknown>()
  const c = { scene: new THREE.Scene(), mode: 'siege', phase: 'intro', renderer: { properties: { has: (m: unknown) => drawn.has(m) } } }
  return { c: c as unknown as FeatureContext, set: (mode, phase) => void Object.assign(c, { mode, phase }), drawn }
}

afterEach(() => {
  undo?.()
  undo = undefined
  SEE.on.value = 0
  plugin.onModeChange?.({} as FeatureContext, 'menu')
})

// the camera 5 m behind the hero and a little over their chest, as in play
const cut = (x: number, y: number, z: number): number => leftOut(0, 2.3, 0, 0, 1.3, 5, x, y, z)

test('what is before the hero goes, what they stand at and what is past them stays', () => {
  for (const [y, z] of [[1.6, 3], [1, 3.5], [1.9, 2.5]]) expect(cut(0, y, z)).toBeGreaterThanOrEqual(0.88)
  for (const [x, y, z] of [[0, 1.3, 5], [0, 1.3, 6], [0.4, 0.2, 5.2], [0, 1.3, 30]]) expect(cut(x, y, z)).toBe(0)
  // a ghost of it stays, but for what is at the lens
  expect(cut(0, 1.7, 3)).toBeLessThan(1)
  expect(cut(0.3, 2.1, 0.8)).toBe(1)
  // far to the side nothing changes
  expect(cut(4.5, 1.6, 4)).toBe(0)
  // and nothing pops: no step of 2 cm changes a fifth
  for (let x = -6; x < 6; x += 0.5) for (let z = -2; z < 8; z += 0.02) expect(Math.abs(cut(x, 1.5, z) - cut(x, 1.5, z + 0.02))).toBeLessThan(0.2)
})

test('the groups are called what their features call them', () => {
  const texts: string[] = []
  const read = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) read(join(dir, e.name))
      else if (e.name.endsWith('.ts') && !dir.endsWith('siege-see-past')) texts.push(readFileSync(join(dir, e.name), 'utf8'))
    }
  }
  read('src/features')
  for (const name of SEEN_THROUGH) expect(texts.some((t) => t.includes(`'${name}'`)), name).toBe(true)
})

test('the piece goes into the shaders of three.js, after what was there, and tells materials apart as before', () => {
  const calls: string[] = []
  const a = new THREE.MeshStandardMaterial()
  const b = new THREE.MeshStandardMaterial()
  a.onBeforeCompile = () => void calls.push('a')
  b.onBeforeCompile = () => void calls.push('b, another patch')
  for (const m of [a, b]) glaze(m)
  expect(wants(a)).toBe(false)
  expect(a.customProgramCacheKey()).toContain(KEY)
  expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey())
  for (const kind of ['standard', 'lambert', 'basic'] as const) {
    const s = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib[kind].vertexShader, fragmentShader: THREE.ShaderLib[kind].fragmentShader }
    a.onBeforeCompile(s as never, null as never)
    expect(s.vertexShader).toContain('vSpW = (modelMatrix')
    expect(s.fragmentShader).toContain('discard')
    expect(s.fragmentShader).toContain(`smoothstep(${PAST.front[0].toFixed(3)}, ${PAST.front[1].toFixed(3)}, spT)`)
    expect(s.uniforms.uSpOn).toBe(ON)
  }
  expect(calls).toEqual(['a', 'a', 'a'])
  expect(wants(new THREE.MeshBasicMaterial({ transparent: true }))).toBe(false)
})

test('the engines of a siege get it while it loads; walls do not; and it is off everywhere else', () => {
  const { c, set, drawn } = context()
  undo = plugin.mount!(c) as () => void
  const looks = new EngineLooks('gale', 'gale', () => 0)
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  const siege = new THREE.Group()
  siege.name = 'siege'
  const camp = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  camp.name = 'siege-woven-camp'
  siege.add(wall, camp)
  c.scene.add(looks.group, siege)
  SEE.on.value = 1
  plugin.update!(c, 0.016)
  const keyOf = (o: THREE.Object3D | undefined): string => ((o as THREE.Mesh).material as THREE.Material).customProgramCacheKey()
  for (const n of ['ram-carriage', 'ram-log', 'trebuchet-frame', 'trebuchet-arm', 'trebuchet-weight']) expect(keyOf(looks.group.getObjectByName(n)), n).toContain(KEY)
  expect(keyOf(camp)).toContain(KEY)
  expect(keyOf(wall)).not.toContain(KEY)
  expect(keyOf(looks.group.getObjectByName('siege-rings'))).not.toContain(KEY)
  expect(ON.value).toBe(1)

  // in the fight: what comes new gets it, what has been drawn without it is not made anew
  set('siege', 'play')
  const [late, old] = [0, 1].map(() => new THREE.Mesh(wall.geometry, new THREE.MeshStandardMaterial()))
  drawn.add(old.material)
  looks.group.add(late, old)
  for (let i = 0; i < 200; i++) plugin.update!(c, 0.016)
  expect(keyOf(late)).toContain(KEY)
  expect(keyOf(old)).not.toContain(KEY)

  // (the walkable city wears some of the same materials, under a camera of its own)
  set('city', 'menu')
  plugin.update!(c, 0.016)
  expect(ON.value).toBe(0)
  looks.dispose()
})
