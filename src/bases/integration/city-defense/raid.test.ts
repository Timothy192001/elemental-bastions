// node --experimental-strip-types src/bases/integration/city-defense/raid.test.ts
import assert from 'node:assert/strict'
import type * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { CityDefense, yardTimber, type CityDefenseOptions } from './defense.ts'
import { RAID, Raid, waveMen, waveRams, type RaidHost, type RaidPhase } from './raid.ts'

const host = (o: Partial<RaidHost> = {}): RaidHost => ({ onGate: () => undefined, onPot: () => undefined, targets: () => [], field: () => [], onMan: () => undefined, ...o })

{
  // the raid by itself: every wave comes, larger than the last, and only when the one before it is down
  const phases: string[] = []
  const raid: Raid = new Raid(host({ onPhase: (p, w) => phases.push(`${p}${w}`) }), 3)
  assert.equal(raid.sound(), true)
  let most = 0
  for (let wave = 1; wave <= RAID.waves; wave++) {
    raid.sound()
    raid.update(0.1)
    assert.equal(raid.phase, 'wave')
    assert.equal(raid.sound(), false, 'no second wave on top of the first')
    assert.equal(raid.remaining, waveMen(wave) + waveRams(wave))
    assert.ok(raid.remaining > most)
    most = raid.remaining
    for (let i = 0; i < 200 && raid.phase === 'wave'; i++) {
      for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
      raid.update(0.25)
    }
  }
  assert.equal(raid.phase, 'held')
  assert.deepEqual(phases, [1, 2, 3, 4, 5].flatMap((w) => [`wave${w}`, w < 5 ? `rest${w}` : 'held5']))
  raid.lose()
  assert.equal(raid.phase, 'held', 'what is held is not lost afterwards')
}

{
  // they come to the gate, rams and blades strike it, torches throw at what is there, and nobody walks through it
  let ram = 0
  let blade = 0
  const pots: string[] = []
  const men: number[] = []
  let out: { id: number; x: number; z: number }[] = []
  const raid = new Raid(host({
    onGate: (d, by) => (by === 'ram' ? (ram += d) : (blade += d)), onPot: (p) => pots.push(p.at),
    targets: () => [{ id: 'front-left-1', x: -10, y: 4, z: 43 }], field: () => out, onMan: (id) => men.push(id),
  }), 5)
  raid.sound()
  raid.update(0.1)
  while (raid.phase === 'wave') {
    for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
    raid.update(0.25)
  }
  raid.sound()
  for (let i = 0; i < 240; i++) {
    raid.update(0.25)
    for (const r of raid.living) assert.ok(r.z >= RAID.gate - 0.41 && Number.isFinite(r.x + r.z), `${r.kind} at ${r.z}`)
  }
  assert.ok(ram > 0 && blade > 0 && pots.length > 0 && pots.every((p) => p === 'front-left-1'))
  out = [{ id: 7, x: 0, z: 48 }]
  raid.update(0.25)
  for (let i = 0; i < 40; i++) raid.update(0.25)
  assert.ok(men.includes(7), 'a defender outside is fought')
  // a shove moves a man, a slow and a stagger hold him
  const man = raid.living.find((r) => r.kind === 'blade')!
  const z = man.z
  raid.hurt(man.id, { damage: 1, knock: 9, dirZ: 1, stagger: 0.5, slow: 3, drag: 0.5 })
  raid.update(0.25)
  assert.ok(man.z > z + 0.8 && man.stun > 0 && man.slow > 2)
}

{
  // the same seed, the same raid, whatever the frame rate
  const run = (dt: number): string => {
    const raid = new Raid(host({ targets: () => [{ id: 'a', x: 5, y: 4, z: 43 }] }), 11)
    for (let t = 0; t < 40 - 1e-6; t += dt) raid.update(dt)
    return raid.raiders.map((r) => `${r.kind}${Math.round(r.x)},${Math.round(r.z)}`).join(' ')
  }
  assert.equal(run(1 / 30), run(1 / 15))
}

// ---- the whole of it: walls, garrison, gate, damage, crews and fires, without a picture ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']

/** `well`: guns crewed, timber up, grille down, drops used. Otherwise the garrison is left alone. */
function defend(faction: FactionId, well: boolean): { d: CityDefense; ended: RaidPhase; wave: number; gateSeen: number } {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  const d = new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
  const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }
  if (well) d.order('man-cannons')
  let gateSeen = 1
  for (let t = 0; t < 900 && !d.raid.over; t += 1 / 20) {
    if (well) {
      if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
      if (d.gate.portcullis.state === 'raised') d.portcullis()
      if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
    }
    d.update(1 / 20, frame)
    gateSeen = Math.min(gateSeen, d.report().gate)
  }
  return { d, ended: d.raid.phase, wave: d.raid.wave, gateSeen }
}

for (const faction of FACTION_IDS) {
  const idle = defend(faction, false)
  assert.equal(idle.ended, 'lost', `${faction}: a city nobody defends falls`)
  assert.ok(idle.wave >= 2 && idle.wave <= 4, `${faction}: left alone it fell in wave ${idle.wave}`)
  const well = defend(faction, true)
  assert.equal(well.ended, 'held', `${faction}: well defended, it fell in wave ${well.wave}`)
  console.log(faction, 'alone', idle.wave, 'well', well.wave, well.gateSeen.toFixed(2))
  idle.d.dispose()
  well.d.dispose()
}

{
  const { d } = defend('tide', true)
  // the front wall is scarred, never gone: the ramparts over it still stand
  for (const p of d.city.walls.parts) if (p.id.startsWith('front-')) assert.ok(p.hp > 0, p.id)
  d.dispose()
  // what burns stands inside the walls, and each once
  for (const f of FACTION_IDS) {
    const all = yardTimber(starterBaseLayout(f, 1))
    assert.equal(new Set(all.map((b) => b.id)).size, all.length)
    assert.ok(all.some((b) => b.id === 'tent-2'))
    for (const b of all) assert.ok(Math.abs(b.x) < 40 && Math.abs(b.z) < 40, `${f} ${b.id}`)
  }
}

console.log('city defense: raid rules, whole raids and yard ok')
