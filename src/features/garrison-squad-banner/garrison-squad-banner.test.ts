// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/garrison-squad-banner/garrison-squad-banner.test.ts
// What victories open, the save, the places, victories seen, and the squads on the real citizens and the real garrison.
// In the running game: lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createLivingCitizensSystem, type LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { TEXELS } from '../../bases/city-details/living-citizens/material.ts'
import { BONES } from '../../bases/city-details/living-citizens/rig.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { BASE_SLOTS_KEY, activeBase, changeBaseSlots, createBase, duplicateBase, exportCity, loadBaseSlots, parseCity, useBase, type BaseSlots, type SlotChange } from '../../bases/city-expansion/base-save-slots/index.ts'
import { CLEAR, colorGap } from '../../bases/city-expansion/heraldry-editor/index.ts'
import { GarrisonVisuals } from '../../bases/city-expansion/wall-defense/garrisonVisuals.ts'
import { planRamparts } from '../../bases/city-expansion/wall-defense/index.ts'
import { CITY_SEED, planCityDetails } from '../../bases/integration/city-details/index.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { buildShapes, pushOut } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import { ATLAS, paintAtlas, type Pen } from './paint.ts'
import { FOOT, STANDS, shotOf } from './places.ts'
import plugin from './register.ts'
import {
  CHOICES, LADDER, NO_SAVE, SHAPES, SORT, SQUADS, addWin, choiceName, colorOf, emblemColor, firstLivery, liveryOf, markSeen, needs, nextAt, openedBetween, pick,
  readSquads, unpick, writeSquads, type Livery, type Part, type Sort, type SquadSave,
} from './rules.ts'
import { SquadStage, type CitizensInside, type GarrisonInside } from './stage.ts'
import { SQUADS_KEY, changeSquads, loadSquads } from './store.ts'
import { VictoryWatch } from './watch.ts'

const wins = (n: number): SquadSave => ({ ...NO_SAVE, wins: n })
const SORTS = Object.keys(CHOICES) as Sort[]
const all = (f: FactionId): Livery[] => SQUADS.map((s) => firstLivery(f, s.id))

// ---- what victories open
{
  assert.equal(plugin.id, 'garrison-squad-banner')
  assert.equal(SQUADS.length, 3)
  for (const f of FACTION_IDS) {
    for (const s of SQUADS) {
      const l = firstLivery(f, s.id)
      for (const [part, sort] of Object.entries(SORT) as [Part, Sort][]) assert.equal(needs(f, sort, l[part]), 0, `${f} ${s.id}: ${part} is free`)
      assert.ok(colorGap(emblemColor(l.trim, l.field), colorOf(l.field)) >= CLEAR, `${f} ${s.id}: the emblem can be seen`)
    }
    assert.equal(new Set(all(f).map((l) => JSON.stringify(l))).size, 3, 'three squads, three looks')
    for (const sort of SORTS) {
      const at = CHOICES[sort].map((id) => needs(f, sort, id))
      assert.ok(at.includes(0) && at.some((n) => n > 0), `${f}: some ${sort} is free, some is won`)
      assert.ok(at.filter((n) => n > 0).length <= LADDER[sort].length, `${f}: every ${sort} has its own step`)
      for (const id of CHOICES[sort]) assert.ok(choiceName(sort, id) !== id, `${id} has a name`)
    }
    assert.ok(openedBetween(f, 0, 1) > 0, 'the first victory opens something')
    assert.equal(nextAt(f, 0), 1)
    assert.equal(nextAt(f, 20), null, 'twenty victories open everything')
    assert.equal(openedBetween(f, 0, 20), SORTS.reduce((n, s) => n + CHOICES[s].filter((id) => needs(f, s, id) > 0).length, 0))
  }
  for (const [, steps] of Object.entries(LADDER)) assert.deepEqual([...steps], [...steps].sort((a, b) => a - b))
  assert.equal(needs('stone', 'dye', 'mud'), Infinity)
  assert.equal(Object.keys(SHAPES).length, 4)
  // whatever is chosen, the emblem can be seen
  for (const a of CHOICES.dye) for (const b of CHOICES.dye) assert.ok(colorGap(emblemColor(a, b), colorOf(b)) >= CLEAR, `${a} on ${b}`)
}

// ---- choosing, and what a save may say
{
  const locked = CHOICES.shape.find((id) => needs('stone', 'shape', id) > 0)!
  const at = needs('stone', 'shape', locked)
  assert.equal(pick(NO_SAVE, 'stone', 'gate', 'shape', locked), NO_SAVE, 'locked')
  assert.equal(pick(wins(99), 'stone', 'gate', 'shape', 'mud').picks.gate, undefined, 'unknown')
  const one = pick(wins(at), 'stone', 'gate', 'shape', locked)
  assert.equal(liveryOf(one, 'stone', 'gate').shape, locked)
  assert.equal(liveryOf(one, 'stone', 'wall').shape, 'stone', 'the others keep theirs')
  assert.equal(pick(one, 'stone', 'gate', 'shape', locked), one, 'the same again changes nothing')
  assert.deepEqual(unpick(one, 'gate'), wins(at))
  assert.deepEqual(readSquads(JSON.parse(JSON.stringify(writeSquads(one)))), one)
  // a choice without the victories for it (a pasted city, another faction) is kept, not worn
  const cheat = readSquads({ version: 1, wins: 0, squads: { gate: { shape: locked } } })
  assert.equal(liveryOf(cheat, 'stone', 'gate').shape, 'stone')
  assert.equal(cheat.picks.gate?.shape, locked)
  assert.equal(addWin(wins(2)).wins, 3)
  assert.equal(markSeen(wins(2)).seen, 2)
  for (const junk of [null, 3, 'x', [], {}, { version: 2, wins: 5 }, { version: 1, wins: -3, squads: { gate: { shape: 'mud', field: 7 }, nobody: { shape: 'stone' }, wall: [] } }, { version: 1, wins: 'many', squads: 'x' }]) {
    assert.deepEqual(readSquads(junk), NO_SAVE)
  }
  assert.equal(readSquads({ version: 1, wins: 1e12, seen: 1e12 }).wins, 9999)
}

// ---- each save slot has its own
{
  const kept = new Map<string, string>()
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } })
  const done = (by: (s: BaseSlots) => SlotChange): string => {
    const r = changeBaseSlots(by)
    assert.ok(r.ok)
    return r.ok ? r.id : ''
  }
  const first = loadSquads()
  assert.deepEqual(first.save, NO_SAVE)
  assert.equal(changeSquads(addWin), null)
  assert.equal(changeSquads(addWin, first.slot), null)
  const { faction } = activeBase(loadBaseSlots()).city
  const dye = CHOICES.dye.find((id) => needs(faction, 'dye', id) === 1)!
  assert.equal(changeSquads((s) => pick(s, faction, 'yard', 'trim', dye)), null)
  assert.equal(loadSquads().save.picks.yard?.trim, dye)
  const second = done((s) => createBase(s, 'gale'))
  done((s) => useBase(s, second))
  assert.deepEqual(loadSquads().save, NO_SAVE, 'a new base starts with none')
  assert.equal(changeSquads(addWin), null)
  assert.equal(loadSquads().save.wins, 1, 'a victory goes to the base in use')
  done((s) => useBase(s, first.slot))
  assert.equal(loadSquads().save.wins, 2, 'and the first base has its own')
  const copy = done((s) => duplicateBase(s, first.slot))
  assert.equal(loadBaseSlots().bases.find((b) => b.id === copy)!.extras[SQUADS_KEY] !== undefined, true, 'copied with its base')
  const base = activeBase(loadBaseSlots())
  const text = parseCity(exportCity(base.city, base.extras))
  assert.equal('error' in text ? null : readSquads(text.extras[SQUADS_KEY]).picks.yard?.trim, dye, 'and sent with it as text')
  const was = kept.get(BASE_SLOTS_KEY)
  assert.equal(changeSquads((s) => s), null)
  assert.equal(kept.get(BASE_SLOTS_KEY), was, 'no change, nothing written over')
  assert.ok(changeSquads(addWin, 'gone'), 'a base that is gone says so')
}

// ---- the standards' places: clear of streets, doors, people, plots and Decorate's pads, whatever the faction
{
  assert.equal(STANDS.length, 6)
  for (const f of FACTION_IDS) {
    const plan = planCityDetails(f, CITY_SEED)
    // (all that is planned, but for the ring of 24 corners that only keeps the plaza open)
    const taken = buildShapes(plan.taken.filter((t) => t.length !== 24).map((points) => ({ kind: 'poly', points: points.map((q) => [q.x, q.z] as const) })))
    const { stairs } = planRamparts(plan.layout)
    assert.ok(stairs.length > 0)
    for (const p of STANDS) {
      const what = `${f}: ${p.squad} at ${p.x} ${p.z}`
      const at = pushOut(taken, p.x, p.z, FOOT + 0.2)
      assert.ok(at.free && at.x === p.x && at.z === p.z, `${what} is free`)
      for (const s of plan.layout.paths) assert.ok(distanceToSegment(s.start, s.end, p.x, p.z) > s.width / 2 + FOOT, `${what} is off the paths`)
      for (const q of [...plan.points, ...plan.layout.npcs]) assert.ok(Math.hypot(q.x - p.x, q.z - p.z) > 1.3, `${what} is no door`)
      for (const w of plan.waypoints) for (const id of w.links ?? []) {
        const to = plan.waypoints.find((o) => o.id === id)
        if (to) assert.ok(distanceToSegment(w, to, p.x, p.z) > FOOT + 0.35, `${what}: nobody walks through it`)
      }
      for (const [x, z] of [[5.6, 21], [7, 13]]) assert.ok(Math.hypot(Math.abs(p.x) - x, p.z - z) > 2.4, `${what}: Decorate has its pads there`)
    }
  }
  for (const s of SQUADS) for (const upright of [false, true]) {
    const { from, to } = shotOf(s.id, upright)
    assert.ok(Math.hypot(from[0] - to[0], from[2] - to[2]) > 4 && from[1] > 2)
  }
}

// ---- the picture
{
  let deep = 0, fills = 0
  const plain: [string, number, number][] = []
  const pen = {
    fillStyle: '', strokeStyle: '', lineWidth: 0, lineJoin: '', globalAlpha: 1, save: () => void deep++, restore: () => void deep--, beginPath() {}, closePath() {}, clip() {}, stroke() {}, translate() {}, scale() {}, clearRect() {},
    moveTo: (x: number, y: number) => assert.ok(Number.isFinite(x + y)), lineTo: (x: number, y: number) => assert.ok(Number.isFinite(x + y)), fill: () => void fills++,
    fillRect(x: number, y: number, w: number) { if (w === ATLAS.dyes.w) plain.push([pen.fillStyle, x, y]) },
  }
  for (const f of FACTION_IDS) paintAtlas(pen as unknown as Pen, all(f), f)
  assert.equal(deep, 0)
  assert.ok(fills >= 4 * 6 * 3)
  assert.equal(plain.length, 4 * 3 * 4)
  assert.equal(plain[0][0], `#${colorOf(firstLivery(FACTION_IDS[0], 'gate').trim).toString(16).padStart(6, '0')}`)
  assert.ok(ATLAS.banner.x + 2 * ATLAS.banner.step + ATLAS.banner.w < ATLAS.shield.x && ATLAS.shield.x + ATLAS.shield.w < ATLAS.dyes.x)
  assert.ok(ATLAS.shield.y + 2 * ATLAS.shield.step + ATLAS.shield.h <= ATLAS.height && ATLAS.dyes.x + 4 * ATLAS.dyes.w <= ATLAS.width)
}

// ---- on the real citizens
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-4
{
  const scene = new THREE.Scene()
  const yard = new THREE.Group()
  const life = new THREE.Group()
  life.name = 'living-city'
  scene.add(yard)
  yard.add(life)
  const posts = (role: 'guard' | 'recruit', n: number, x: number) => Array.from({ length: n }, (_, i) => ({ id: `${role}${i}`, x: x + i * 2, z: 0, yaw: 0.4 * i, role, activity: 'idle' as const }))
  const make = (parent: THREE.Object3D, w: ReturnType<typeof posts>): LivingCitizensSystem => {
    const s = createLivingCitizensSystem({ faction: 'tide', seed: 4, waypoints: w, maxCount: w.length, quality: 'low', workProps: false, sparks: false })
    parent.add(s.group)
    return s
  }
  const street = make(yard, [...posts('guard', 3, 0), ...posts('recruit', 2, 10)])
  const wall = make(life, posts('guard', 2, 20))
  const people = street.citizens.length + wall.citizens.length
  assert.equal(people, 7)
  const stage = new SquadStage({ faction: 'tide', fine: false, shadows: false, canvas: null })
  scene.add(stage.root)
  const liveries = all('tide').map((l, i) => ({ ...l, trim: ['gold', 'crimson', 'moss'][i], cape: ['plum', 'ember', 'sky'][i] }))
  stage.watch(street as unknown as CitizensInside)
  stage.wear(liveries)
  stage.watch(wall as unknown as CitizensInside)
  stage.watch(wall as unknown as CitizensInside)
  const c = new THREE.Color()
  const wears = (s: LivingCitizensSystem, name: string, slot: number, dye: string): void => {
    const { crews } = s as unknown as CitizensInside
    const crew = crews.find((k) => k.mesh.name === name)!
    c.setHex(colorOf(dye))
    for (let row = 0; row < crew.mesh.geometry.attributes.aRow.count; row++) {
      const at = (row * TEXELS + BONES.length * 3 + slot) * 4
      assert.ok(near(crew.data[at], c.r) && near(crew.data[at + 1], c.g) && near(crew.data[at + 2], c.b) && crew.data[at + 3] === 1, `${name} wears ${dye}`)
    }
  }
  const dressed = (): void => {
    wears(street, 'citizens-guard', SLOT.trim, 'gold')
    wears(street, 'citizens-recruit', SLOT.outer, 'sky')
    wears(wall, 'citizens-guard', SLOT.trim, 'crimson')
  }
  dressed()
  for (let i = 0; i < 20; i++) {
    for (const s of [street, wall]) s.update(1 / 30, { x: 0, z: 0 })
    stage.update(1 / 30, false)
  }
  dressed()
  const info = stage.info()
  assert.deepEqual([info.standards, info.shields, info.trims, info.dyed, info.draws], [6 + 3, 6 + 4, 0, 7, 2])
  // every shield hangs behind somebody's back, at the height of it
  const shields = stage.root.children.find((o) => o.name === 'garrison-squad-shields') as THREE.InstancedMesh
  const m = new THREE.Matrix4()
  const p = new THREE.Vector3()
  for (let i = 6; i < shields.count; i++) {
    shields.getMatrixAt(i, m)
    p.setFromMatrixPosition(m)
    const on = [...street.citizens, ...wall.citizens].find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.4)
    assert.ok(on && p.y > 0.95 && p.y < 1.4, `shield ${i} is worn`)
    assert.ok(on && (p.x - on.x) * Math.sin(on.yaw) + (p.z - on.z) * Math.cos(on.yaw) < -0.1, 'on the back')
  }
  yard.visible = false
  stage.update(1 / 30, true)
  assert.deepEqual([stage.info().standards, stage.info().shields], [6, 6], 'nobody is dressed in a yard that is not shown')
  yard.visible = true
  wall.dispose()
  stage.update(1 / 30, false)
  assert.equal(stage.info().dyed, 5, 'who is gone is forgotten')
  stage.dispose()
  assert.equal(stage.root.parent, null)
  for (const f of (street as unknown as CitizensInside).figures) {
    c.setHex(f.outfit.color[SLOT.trim])
    assert.ok(near(f.crew.data[(f.row * TEXELS + BONES.length * 3 + SLOT.trim) * 4], c.r), 'and the rest have their own colours back')
  }
  street.dispose()
}

// ---- on the real garrison
{
  type Men = Parameters<GarrisonVisuals['update']>[0]
  const men = new GarrisonVisuals('flame', 20)
  const roles = ['archer', 'guard', 'archer', 'guard', 'caster'] as const
  const soldiers = Array.from({ length: 20 }, (_, i) => ({ id: i, role: roles[i % 5], x: i, y: 5, z: 40, vx: 0, vz: 0, yaw: 0, hp: 60, stride: 0, since: 9, arrived: true, post: { stance: i === 1 ? 'gunner' : 'line' } }))
  const step = (dt: number): void => men.update(soldiers as unknown as Men, dt, 0)
  step(0.02)
  const stage = new SquadStage({ faction: 'flame', fine: true, shadows: true, canvas: null })
  new THREE.Scene().add(stage.root)
  stage.wear(all('flame'))
  const inside = { soldiers, body: men['body'], guards: men['arms'].guard, gunners: men['arms'].gunner, fallen: men['fallen'] } as unknown as GarrisonInside
  stage.hold(inside)
  stage.update(0.02, false)
  const trims = stage.root.children.find((o) => o.name === 'garrison-squad-trims') as THREE.InstancedMesh
  const squad = (i: number): number => trims.geometry.attributes.aSquad.getX(i)
  assert.equal(trims.instanceMatrix, men['body'].instanceMatrix, 'a trim cannot leave its soldier')
  assert.deepEqual([squad(0), squad(1), squad(4)], [1, 0, 2])
  // three bearers; a shield for every guard but the one at a cannon, and one for each other who bears nothing
  assert.deepEqual([stage.info().trims, stage.info().standards, stage.info().shields, stage.info().draws], [20, 9, 6 + 7 + 7 + 3, 3])
  // the first archer falls: drawn for six seconds, then not, and the colours stay with the right people
  soldiers[0].hp = 0
  step(0.5)
  stage.update(0.5, false)
  assert.deepEqual([stage.info().trims, stage.info().standards], [20, 9], 'another takes the standard up')
  step(6)
  stage.update(0.02, false)
  assert.equal(stage.info().trims, men['body'].count)
  assert.deepEqual([stage.info().trims, squad(0), squad(1), squad(3)], [19, 0, 1, 2])
  stage.hold(null)
  stage.update(0.02, false)
  assert.equal(stage.info().trims, 0)
  assert.ok(trims.instanceMatrix !== men['body'].instanceMatrix)
  stage.dispose()
  men.dispose()
}

// ---- victories
{
  let won = 0
  const end = { dataset: { result: 'win' } }
  Object.assign(globalThis, { document: { getElementById: () => end } })
  const game = { mode: 'siege', phase: 'play', dojo: null as string | null, raid: null as null | { raid: { over: boolean; phase: string } } }
  const ctx = {
    get mode() { return game.mode }, get phase() { return game.phase },
    hook: (name: string) => (name === 'cityRaid' ? game.raid : { setup: { duel: { dojo: game.dojo } } }),
  } as unknown as FeatureContext
  const watch = new VictoryWatch(() => void won++)
  const frames = (): number => {
    for (let i = 0; i < 5; i++) watch.update(ctx)
    return won
  }
  assert.equal(frames(), 0)
  game.phase = 'ending'
  assert.equal(frames(), 0)
  game.phase = 'ended'
  assert.equal(frames(), 1, 'a match won counts once')
  game.phase = 'play'
  frames()
  game.phase = 'ended'
  end.dataset.result = 'lose'
  assert.equal(frames(), 1, 'one lost does not')
  game.phase = 'play'
  frames()
  game.phase = 'ended'
  Object.assign(game, { mode: 'duel', dojo: 'stand' })
  end.dataset.result = 'win'
  assert.equal(frames(), 1, 'nor does practice')
  Object.assign(game, { mode: 'city', phase: 'menu', raid: { raid: { over: false, phase: 'wave' } } })
  assert.equal(frames(), 1)
  Object.assign(game.raid!.raid, { over: true, phase: 'held' })
  assert.equal(frames(), 2, 'a raid held counts once')
  game.raid = { raid: { over: true, phase: 'lost' } }
  assert.equal(frames(), 2)
  game.raid = { raid: { over: true, phase: 'held' } }
  assert.equal(frames(), 3, 'played again, it counts again')
}

console.log('garrison-squad-banner: ok')
