// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-gate-breach/siege-gate-breach.test.ts
// The rules, the painted marks, then the wear on real raids without a picture. How it looks: lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, RAID, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { FeatureContext } from '../types.ts'
import { Painter, texel, type Texel } from './paint.ts'
import plugin from './register.ts'
import { GATE, GateVoice, SHAPE, SOUND, SURFACES, WEAR, WearBook, damageOf, kindOf, leafTop, marksFor, onLeaf, onStone, sootAt, type GateCue, type GateShape } from './rules.ts'
import { GateWear } from './wear.ts'

const test = async (name: string, run: () => void | Promise<void>): Promise<void> => {
  await run()
  console.log(`ok - ${name}`)
}
const G: GateShape = { half: 5, clear: 5.8, face: 43 }

await test('the worse the gate, the more marks; none on a whole one', () => {
  assert.equal(marksFor(0, 24), 0)
  assert.equal(marksFor(0.01, 24), 1)
  assert.equal(marksFor(1, 24), 24)
  let was = 0
  for (let d = 0; d <= 1; d += 0.01) {
    assert.ok(marksFor(d, 24) >= was)
    was = marksFor(d, 24)
  }
  assert.equal(damageOf(0, 100), 1)
  assert.equal(damageOf(25, 100), 0.75)
  assert.equal(damageOf(1, 0), 0)
  assert.equal(marksFor(NaN, 24), 0)
})

await test('mending takes the newest marks away, and new blows open the old places again', () => {
  const b = new WearBook<number>(20)
  let made = 0
  const make = (n: number): number => (made++, n)
  b.follow(0.5, make)
  const full = b.shown
  assert.equal(made, full)
  b.follow(0.2, make)
  assert.equal(b.shown, marksFor(0.2, 20))
  b.follow(0.5, make)
  assert.equal(b.shown, full)
  assert.equal(made, full, 'nothing was made anew')
  // a nail or two changes nothing, a whole gate shows nothing
  b.follow(0.49, make)
  assert.equal(b.shown, full)
  b.follow(0, make)
  assert.equal(b.shown, 0)
})

await test('timber splinters and stone chips under everybody; Flame scorches, Tide cracks it with frost', () => {
  const kinds = (s: 'left' | 'stone', f: FactionId) => new Set(Array.from({ length: 9 }, (_, n) => kindOf(s, n, f)))
  for (const f of FACTION_IDS) {
    assert.ok(kinds('left', f).has('splinter') && kinds('stone', f).has('chip'))
    assert.equal(kinds('left', f).has('scorch'), f === 'flame')
    assert.equal(kinds('left', f).has('frost'), f === 'tide')
    assert.ok(!kinds('left', f).has('chip') && !kinds('stone', f).has('splinter'))
  }
})

await test('marks lie on the timber and the masonry, facing out', () => {
  for (let i = 0; i < 400; i++) {
    const [a, b, c] = [(i * 0.618) % 1, (i * 0.414) % 1, (i * 0.732) % 1]
    const r = 0.25 + a * 0.6
    for (const side of ['left', 'right'] as const)
      for (const inside of [false, true]) {
        const s = onLeaf(side, G, b * 7 - 1, c * 7, r, inside, 0)
        assert.ok(s.x > 0 && s.x + r * 0.9 <= G.half && s.y - r > 0 && s.y <= leafTop(s.x, G.half, G.clear), JSON.stringify(s))
        // the leaf's own +z is out for the left one, in for the right one, which is turned round
        const out = (side === 'left' ? 1 : -1) * Math.cos(s.yaw)
        assert.equal(Math.round(out), inside ? -1 : 1)
        assert.equal(Math.sign(s.z), Math.round(Math.cos(s.yaw)), 'on the side it faces')
      }
    const t = onStone(G, i % 2 ? 1 : -1, c * 6, r, [a, b, c])
    assert.ok(t.y - r >= SHAPE.turret.foot - 1e-9 && t.z >= G.face && t.z <= G.face + 1.72 && Math.abs(t.x) >= 5.48 && Math.abs(t.x) + (t.yaw ? 0 : t.rx) <= 8.501)
    if (t.yaw) assert.ok(Math.sin(t.yaw) * t.x < 0, 'towards the passage')
  }
  assert.equal(sootAt(G, 24, 4, 1, 0.5), null)
  const s = sootAt(G, -10.3, 4.5, 1, 0.5)!
  assert.ok(s.x < -8.5 && Math.sin(s.yaw) < 0)
})

await test('the gate is heard at each step once, again only after real mending, and groans near its end', () => {
  const heard: GateCue[] = []
  const tell = (c: GateCue): void => void heard.push(c)
  const v = new GateVoice('tide', 1)
  const say = (d: number, dt = 1 / 30): number => {
    heard.length = 0
    v.update(dt, d, null, false, tell)
    return heard.length
  }
  assert.equal(say(0.1), 0)
  assert.equal(say(SOUND.steps[0]), 2)
  assert.deepEqual(heard.map((c) => c.cue), ['splinter', 'crack'])
  assert.equal(say(SOUND.steps[0]), 0)
  assert.equal(say(SOUND.steps[0] - 0.02), 0)
  assert.equal(say(SOUND.steps[0]), 0, 'a nail does not sound it again')
  say(SOUND.steps[0] - 0.1)
  assert.equal(say(SOUND.steps[0]), 2)
  assert.ok(say(0.9) >= 2 && v.step === SOUND.steps.length)
  heard.length = 0
  for (let t = 0; t < 30; t += 0.1) v.update(0.1, 0.9, null, true, tell)
  const groans = heard.filter((c) => c.cue === 'creak').length
  assert.ok(groans >= 3 && groans <= 7, `${groans} groans in 30 s`)
  // small ones keep their distance
  heard.length = 0
  const w = new GateVoice('gale', 1)
  for (let t = 0; t < 7; t += 1 / 30) w.update(1 / 30, 0.1, 'splinter', true, tell)
  assert.ok(heard.length >= 8 && heard.length <= 11, String(heard.length))
  assert.equal(new GateVoice('gale', 1, 0.7).step, 2, 'come upon a broken gate, nothing breaks')
})

await test('four marks are painted, each its own, clear at the edge, in slices as in one go', () => {
  const t: Texel = [0, 0, 0, 0]
  const sums = WEAR.map((_, cell) => {
    let [cover, pale, glow] = [0, 0, 0]
    for (let y = -0.99; y < 1; y += 0.04)
      for (let x = -0.99; x < 1; x += 0.04) {
        texel(cell, x, y, t)
        for (const v of t) assert.ok(Number.isFinite(v))
        if (Math.max(Math.abs(x), Math.abs(y)) > 0.98) assert.equal(t[0], 0)
        cover += t[0]
        pale += t[0] * t[1]
        glow += t[0] * t[2]
      }
    return { cover: cover / 2500, pale: pale / cover, glow }
  })
  for (const s of sums) assert.ok(s.cover > 0.08 && s.cover < 0.6, JSON.stringify(sums))
  assert.ok(sums[1].pale < 0.25 && sums[1].glow > 5, 'soot is dark, with embers in it')
  assert.ok(sums[0].pale > 0.3 && sums[0].glow === 0 && sums[3].glow === 0)
  const [a, b] = [new Painter(16), new Painter(16)]
  a.rows(99)
  while (!b.done) b.rows(3)
  assert.deepEqual(a.data, b.data)
})

const nothing = (): void => undefined
const quiet = new Proxy({}, { get: () => nothing }) as unknown as CityDefenseOptions['cards']
const picture = new Painter(8)
picture.rows(16)

function city(faction: FactionId, more: Partial<CityDefenseOptions> = {}): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  const d = new CityDefense({ faction, layout, seed: 1, quality: 'medium', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet, ...more })
  new THREE.Scene().add(d.group)
  return d
}
const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }

await test('a raid on every faction wears its gate down, from what the raid itself does', () => {
  for (const f of FACTION_IDS) {
    const cues: string[] = []
    const d = city(f, { onSound: (s) => void cues.push(s.cue) })
    const before = d.group.children.length
    const w = new GateWear(d, picture.data, picture.edge)
    assert.deepEqual([w.info().left, w.info().stone, w.info().bits], [0, 0, 0])
    d.raid.sound()
    let was = 0
    let bits = 0
    for (let t = 0; t < 400 && !d.raid.over; t += 1 / 15) {
      if (d.raid.phase === 'rest') d.raid.sound()
      d.update(1 / 15, frame)
      w.update()
      const i = w.info()
      bits = Math.max(bits, i.bits)
      if (d.raid.phase === 'wave') assert.ok(i.left + 1 >= was - 1)
      was = i.left
    }
    const i = w.info()
    assert.equal(d.raid.phase, 'lost', `${f}: a garrison alone does not hold`)
    assert.equal(i.damage, 1)
    assert.deepEqual([i.left, i.right, i.stone], [GATE.leaf.medium, GATE.leaf.medium, GATE.stone.medium])
    assert.ok(bits > 0 && bits <= GATE.bits.medium && i.step === SOUND.steps.length)
    assert.ok(i.heard.splinter >= 1 && i.heard.creak >= 1, JSON.stringify(i.heard))
    assert.ok(cues.length > 0)
    // on the doors where they were struck: on both leaves, spread out
    for (const s of ['left', 'right'] as const) {
      const xs = w.books[s].marks.map((m) => m.x)
      assert.ok(Math.max(...xs) - Math.min(...xs) > 1.5, `${f} ${s}`)
      assert.ok(w.books[s].marks.some((m) => Math.sign(m.z) !== (s === 'left' ? 1 : -1)), 'some planks are split through')
    }
    w.dispose()
    assert.equal(d.group.children.length, before)
    d.dispose()
  }
})

await test('it stands still with the raid, lets go as the gate is mended, and hangs on the doors', () => {
  const d = city('stone')
  const w = new GateWear(d, picture.data, picture.edge)
  const gate = d.city.walls.parts.find((p) => p.id === 'war-gate')!
  const step = (n: number): void => {
    for (let i = 0; i < n; i++) {
      d.update(1 / 30, frame)
      w.update()
    }
  }
  gate.hp = gate.maxHp * 0.3
  step(10)
  const worn = w.info()
  assert.ok(worn.left > 5 && worn.right > 5 && worn.stone > 5)
  const wear = w.sheets.left.mesh.geometry.getAttribute('aWear') as THREE.InstancedBufferAttribute
  assert.equal(wear.getY(0), 1)
  const version = wear.version
  for (let i = 0; i < 30; i++) w.update()
  assert.equal(wear.version, version, 'nothing is uploaded while the raid stands still')
  gate.hp = gate.maxHp
  step(60)
  assert.equal(w.info().left + w.info().right + w.info().stone, 0)
  assert.equal(wear.getY(0), 0)
  gate.hp = gate.maxHp * 0.3
  step(10)
  assert.equal(w.info().left, worn.left)
  // both outer faces look down the road, whichever way the leaf's own axes point
  d.group.updateMatrixWorld(true)
  for (const s of SURFACES.slice(0, 2)) {
    const m = new THREE.Matrix4()
    w.sheets[s].mesh.getMatrixAt(0, m)
    m.premultiply(w.sheets[s].mesh.matrixWorld)
    const n = new THREE.Vector3(0, 0, 1).transformDirection(m)
    const p = new THREE.Vector3().setFromMatrixPosition(m)
    assert.ok(n.z > 0.99 && p.z > 41.6 && (s === 'left' ? p.x < 0 : p.x > 0), `${s} ${n.z} ${p.x} ${p.z}`)
  }
  w.dispose()
  d.dispose()
})

await test('fire pots soot the turrets beside them, never without end', () => {
  const d = city('gale')
  const w = new GateWear(d, picture.data, picture.edge)
  for (let i = 0; i < 20; i++) {
    d.raid.pots.push({ x: 9, z: 61, toX: i % 2 ? 10.3 : -10.3, toZ: 43, toY: 4.5, t: RAID.torch.flight - 0.05, at: i % 2 ? 'front-right-1' : 'front-left-1' })
    for (let k = 0; k < 4; k++) {
      d.update(1 / 30, frame)
      w.update()
    }
    if (!i) assert.equal(w.info().soot, 1)
  }
  assert.equal(w.info().soot, GATE.soot)
  assert.equal(w.info().left, 0, 'the gate itself is whole')
  w.dispose()
  d.dispose()
})

await test('the plugin: one a raid, a new one for the next, none outside the city; a strange gate is left alone', async () => {
  let raid: CityDefense | null = null
  let mode = 'city'
  const ctx = { get mode() { return mode }, hook: () => raid } as unknown as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 60; i++) {
      plugin.update!(ctx, 1 / 60)
      await new Promise((r) => setTimeout(r, 1))
    }
  }
  await settle()
  assert.equal(plugin.wear, null)
  raid = city('flame')
  await settle()
  const first = plugin.wear!
  assert.ok(first && first.raid === raid)
  raid = city('tide')
  await settle()
  assert.ok(plugin.wear && plugin.wear !== first && first.sheets.left.mesh.parent === null)
  mode = 'menu'
  plugin.onModeChange!(ctx, mode)
  assert.equal(plugin.wear, null)
  mode = 'city'
  raid = city('stone')
  raid.walls.group.traverse((o) => { if (o.name === 'wall-defense-gate') o.name = 'other' })
  const warn = console.warn
  let said = 0
  console.warn = () => void said++
  await settle()
  console.warn = warn
  assert.equal(plugin.wear, null)
  assert.equal(said, 1)
  off()
})
