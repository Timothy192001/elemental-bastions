// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/realistic-ai-characters/realistic-ai-characters.test.ts
// The fighters' real files, made into soldiers: the hero's materials and measures, the bands of detail and who is in which,
// feet that stay where they stand, and that the player's foe gets the layers the player's own fighter has, and gives them
// back. What it looks like in the running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { outfitFor, SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { TEXELS } from '../../bases/city-details/living-citizens/material.ts'
import { BONE, BONES, FOOT, P, RigSolver, newCloth, newPose } from '../../bases/city-details/living-citizens/rig.ts'
import { GarrisonVisuals } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import { SecondaryRig } from '../../character/secondary-motion/index.ts'
import { partName } from '../../game/body-parts.ts'
import { CaptainAnimator, makeCaptainState, type Captain } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { reader, splitGlb } from '../../game/motion-glb.ts'
import { KIND } from '../hero-grade-npcs/bake.ts'
import { readHero, type Hero } from '../hero-grade-npcs/hero.ts'
import { KEY } from '../hero-grade-npcs/layer.ts'
import { Outfitter } from '../hero-grade-npcs/outfit.ts'
import type { FeatureContext } from '../types.ts'
import { BOARD } from './arms.ts'
import { Fighters } from './fighters.ts'
import { Muster, ROLES, type Man } from './muster.ts'
import { FALL, RUN, SHOT, poseFallen, poseSoldier, stridden, type Doing } from './poses.ts'
import plugin, { realismInfo } from './register.ts'
import { BANDS, CARE, CROWD_TRIANGLES, DETAIL, SLACK, TRADE_OF, bandOf, cared, shaded, unseen, type Band, type Quality } from './rules.ts'
import { Quartermaster } from './shapes.ts'

const fs = (await import('node:fs' as string)) as { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] }

// ---- the plugin: its folder's name, nothing on the page, and no name that belongs to somebody else
assert.equal(plugin.id, 'realistic-ai-characters')
assert.equal(realismInfo(), null)
const theirs = new RegExp(['ava' + 'tar', 'ben' + 'der', '\\bben' + 'd\\b'].join('|'), 'i')
for (const dir of ['./', './lab/']) for (const f of fs.readdirSync(new URL(dir, import.meta.url))) if (/\.(ts|cjs|md|html)$/.test(f)) {
  const text = new TextDecoder().decode(fs.readFileSync(new URL(dir + f, import.meta.url)))
  assert.ok(!theirs.test(text), `${f}: ${theirs.exec(text)?.[0]}`)
  if (dir === './' && f.endsWith('.ts') && !f.endsWith('.test.ts')) assert.ok(!/createElement|innerHTML|addEventListener\(/.test(text), `${f} puts nothing on the page`)
}

// ---- who is how fine
for (const q of ['low', 'medium', 'high'] as Quality[]) {
  const d = DETAIL[q]
  assert.equal(bandOf(d, 0, 2, 2), 0, `${q}: whoever is close has the hero's whole shape`)
  assert.equal(bandOf(d, 0, d.reach[0] + 3, 2), 1)
  assert.equal(bandOf(d, 0, d.reach[1] + 3, 1), 2, `${q}: far off a silhouette`)
  assert.equal(bandOf(d, d.most[0] + 2, 2, 2), 1, `${q}: a crowd round the camera does not all get it`)
  assert.equal(bandOf(d, d.most[0] + d.most[1] + 2, 2, 2), 2)
  // on the line nobody flickers
  const edge = d.reach[0] + SLACK.reach / 2
  assert.deepEqual([bandOf(d, 0, edge, 0), bandOf(d, 0, edge, 1)], [0, 1])
}
assert.ok(unseen(-20, 25) && !unseen(-3, 4) && !unseen(20, 25))
for (const mode of ['menu', 'city', 'visit', 'base']) assert.equal(cared(mode, 'high', 0, 1, true), false)
for (const tier of ['low', 'medium', 'high'] as const) {
  assert.ok(cared('duel', tier, 0, 40, false), 'a duel\'s foe has it wherever they stand')
  assert.ok(cared('siege', tier, 0, 3, false) && !cared('siege', tier, 0, CARE[tier].reach + 1, false) && cared('siege', tier, 0, CARE[tier].reach + 1, true))
  assert.ok(!cared('siege', tier, CARE[tier].most, 3, false))
}
assert.ok(shaded('duel') && !shaded('siege'), 'no shader is made in the middle of a battle')

// ---- how they move: on the ground, never through it, and the foot that is down stays down
const solver = new RigSolver(), cloth = newCloth(), bow = { pull: 0 }, pose = newPose()
const doing = (o: Partial<Doing>): Doing => ({ role: 'guard', stance: 'ease', clock: 3, manner: 0.4, since: 99, hurt: 9, speed: 0, stride: 0, along: 1, across: 0, ...o })
const solved = (o: Partial<Doing>): void => {
  poseSoldier(pose, doing(o), bow)
  assert.ok(pose.every(Number.isFinite), JSON.stringify(o))
  solver.solve(pose, cloth, 0, 1 / 60)
}
const sole = (side: 'footL' | 'footR'): number => Math.min(solver.point(side, 0, -0.085, 0.16)[1], solver.point(side, 0, -0.085, -0.06)[1])
for (const role of ROLES) {
  for (const stance of ['ease', 'ready', 'shield', 'gunner'] as const) for (let since = 0; since < 5; since += 0.05) {
    solved({ role, stance, since })
    for (const s of ['footL', 'footR'] as const) assert.ok(Math.abs(sole(s)) < 0.02, `${role} ${stance}: stands (${sole(s)})`)
    for (const [a, b, c] of [['armL', 'foreL', 'handL'], ['armR', 'foreR', 'handR'], ['thighL', 'shinL', 'footL'], ['thighR', 'shinR', 'footR']] as const) {
      const at = solver.jointAngle(a, b, c)
      assert.ok(at > 25 && at < 179.9, `${role} ${stance} ${since.toFixed(2)}: ${b} at ${at}`)
    }
  }
  for (const speed of [0.6, 1.4, 2, 3, 4.6]) for (let stride = 0; stride < 5; stride += 0.04) {
    solved({ role, speed, stride })
    assert.ok(Math.min(sole('footL'), sole('footR')) > -0.035, `${role} at ${speed}: not through the ground`)
  }
}
{
  // (at a run each foot goes back over the ground as fast as the body goes ahead)
  let slip = 0, air = 0
  const n = 400
  for (let i = 0; i < n; i++) {
    const f = i / n, a = stridden(f), b = stridden(f + 1 / n)
    if (f + 1 / n < RUN.duty * 0.45) slip = Math.max(slip, Math.abs(a[0] - b[0] - RUN.stride / n))
    if (f > RUN.duty && (f + 0.5) % 1 > RUN.duty) air++
  }
  assert.ok(slip < 1e-9, `slides ${slip}`)
  assert.ok(air / n > 0.2, 'both feet are off the ground between two steps')
}
{
  solved({ role: 'archer', stance: 'ready', since: 2.3 })
  assert.equal(bow.pull, 1)
  const l = solver.point('propL', 0, 0, 0), r = solver.point('propR', 0, 0, 0)
  assert.ok(l[2] - r[2] > 0.45 && Math.abs(l[0] - r[0]) < 0.12 && Math.abs(l[1] - r[1]) < 0.12, 'drawn to the jaw, the arrow at the mark')
  solved({ role: 'archer', stance: 'ready', since: (SHOT.loose + SHOT.quiver) / 2 })
  assert.equal(bow.pull, 0, 'the arrow has gone')
  solved({ role: 'guard', stance: 'ready', since: 0.09 })
  const out = solver.point('propR', 0, 0, 0)[2]
  solved({ role: 'guard', stance: 'ready', since: 1 })
  assert.ok(out - solver.point('propR', 0, 0, 0)[2] > 0.35, 'the spear goes out')
}
for (const manner of [0.1, 0.9]) {
  solved({})
  const was = pose.slice(), p = newPose()
  let last = 9
  for (let t = 0; t < 2; t += 1 / 30) {
    poseFallen(p, was, t, manner)
    solver.solve(p, cloth, 0, 1 / 30)
    const y = solver.point('head', 0, 0, 0)[1]
    assert.ok(y < last + 0.08 && y > -0.05, `${manner} ${t.toFixed(2)}: goes down (${y})`)
    last = y
  }
  assert.ok(last < 0.35 && solver.point('pelvis', 0, 0, 0)[1] < 0.2 && FALL.ground < 1, 'lies there')
  assert.ok(p[P.fL + FOOT.y] < 0.15)
}

// ---- the fighters' files as the game would hand them over
interface Loaded { hero: Hero; root: THREE.Group; parts: { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[] }
function load(faction: FactionId): Loaded {
  const bytes = fs.readFileSync(new URL(`../../../public/models/forge/fighters/${STARTER_OUTFITS[faction].fighter}.glb`, import.meta.url))
  const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer), read = reader(json, bin)
  const j = json as unknown as { nodes: { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; mesh?: number; skin?: number }[]; skins: { joints: number[]; inverseBindMatrices: number }[]; materials: { name: string }[]; meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[] }
  const nodes = j.nodes.map((n) => {
    const o = new THREE.Bone()
    o.name = n.name ?? ''
    if (n.translation) o.position.fromArray(n.translation)
    if (n.rotation) o.quaternion.fromArray(n.rotation)
    if (n.scale) o.scale.fromArray(n.scale)
    return o
  })
  j.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])))
  const root = new THREE.Group()
  for (const o of nodes) if (!o.parent) root.add(o)
  root.updateMatrixWorld(true)
  const skeletons = j.skins.map((s) => {
    const back = read(s.inverseBindMatrices)
    return new THREE.Skeleton(s.joints.map((i) => nodes[i]), s.joints.map((_, i) => new THREE.Matrix4().fromArray(back, i * 16)))
  })
  const parts = j.nodes.flatMap((n, i) => n.mesh === undefined ? [] : j.meshes[n.mesh].primitives.map((p) => {
    const geo = new THREE.BufferGeometry()
    for (const [to, from, size] of [['position', 'POSITION', 3], ['normal', 'NORMAL', 3], ['uv', 'TEXCOORD_0', 2], ['color', 'COLOR_0', 4], ['skinIndex', 'JOINTS_0', 4], ['skinWeight', 'WEIGHTS_0', 4]] as const) if (p.attributes[from] !== undefined) geo.setAttribute(to, new THREE.BufferAttribute(read(p.attributes[from]), size))
    geo.setIndex([...read(p.indices)])
    const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ name: j.materials[p.material].name, map: new THREE.Texture() }))
    mesh.name = j.meshes[n.mesh!].name
    // (as `body-parts.ts` keeps them)
    geo.userData.parts = { names: [partName(mesh.name)], of: new Uint8Array(geo.getAttribute('position').count) }
    nodes[i].add(mesh)
    mesh.bind(skeletons[n.skin ?? 0], new THREE.Matrix4())
    return { mesh, geo }
  }))
  const hero = readHero({ lod: { parts: () => parts } } as unknown as Captain)
  assert.ok(hero, `${faction}: the fighter can be read`)
  return { hero: hero!, root, parts }
}
const fighters = new Map(FACTION_IDS.map((f) => [f, load(f)]))

// ---- every soldier of every city in the hero's body: his skin, eyes and hair, his height and limbs, within the budget
const BUDGET: Readonly<Record<Band, number>> = { 0: 32000, 1: 8500, 2: CROWD_TRIANGLES }
const tall = (s: { position: Float32Array; bone: Float32Array }, is: (bone: string) => boolean): [number, number] => {
  let lo = 9, hi = -9
  for (let i = 0; i < s.position.length / 3; i++) if (is(BONES[s.bone[i * 3]])) {
    lo = Math.min(lo, s.position[i * 3 + 1])
    hi = Math.max(hi, s.position[i * 3 + 1])
  }
  return [lo, hi]
}
for (const faction of FACTION_IDS) {
  const { hero } = fighters.get(faction)!, store = new Quartermaster(hero, faction), own = new Outfitter(hero, faction)
  for (const role of ROLES) {
    const model = own.dress(TRADE_OF[role], 'high')
    let last = Infinity
    for (const band of BANDS) {
      const s = store.shape(role, band, 'high'), who = `${faction} ${role} ${band}`, n = s.position.length / 3, t = s.index.length / 3
      for (const [k, a] of Object.entries(s)) assert.ok(a.every(Number.isFinite), `${who}: ${k} is all numbers`)
      assert.ok(t <= BUDGET[band] && t > 500, `${who}: ${t} triangles`)
      assert.ok(t < last / 2.2, `${who}: much lighter than the band before (${t} of ${last})`)
      last = t
      assert.ok(s.index.every((i) => i < n))
      assert.equal(store.shape(role, band, 'high'), s, 'made once')
      const kinds = new Set(Array.from({ length: n }, (_, i) => s.hero[i * 4]))
      assert.ok(kinds.has(KIND.skin), `${who}: the hero's skin`)
      if (band === 0) assert.ok(kinds.has(KIND.eyes), `${who}: his eyes`)
      // the same person whichever band: as tall, the hips and the head at the same height
      for (const part of [/^(head|neck)$/, /^(thigh|shin|foot)/, /^hand/]) {
        const a = tall(s, (b) => part.test(b)), b = tall(model, (x) => part.test(x)), off = band === 0 ? 0.01 : 0.07
        assert.ok(Math.abs(a[1] - b[1]) < off && Math.abs(a[0] - b[0]) < off, `${who}: ${part} ${a} for the hero's ${b}`)
      }
      const [low, high] = tall(s, (b) => !/^prop|chest/.test(b))
      assert.ok(Math.abs(low) < 0.03 && high > 1.62 && high < 1.95, `${who}: ${low}..${high}`)
      const held = new Set(Array.from({ length: n }, (_, i) => BONES[s.bone[i * 3]]).filter((b) => /^prop/.test(b)))
      assert.equal(held.has('propR'), true, `${who}: something in the hand`)
      if (role !== 'caster') assert.equal(held.has('propL'), true)
    }
  }
}

// ---- a side of a raid: one material and program, nine draw calls at most, near ones fine and far ones light
{
  const men = (n: number): Man[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, role: ROLES[i % 3], x: (i % 6) * 1.2, y: 0, z: -Math.floor(i / 6) * 4, yaw: 0.3, vx: 0, vz: i % 2 ? 3 : 0, hp: 100, stride: i, since: i % 4, arrived: i % 2 === 0, post: null }))
  const old = new GarrisonVisuals('tide', 60), figures = { body: old['body'], legs: old['legs'], arms: old['arms'] }
  const muster = new Muster({ faction: 'tide', most: 60, quality: 'high', shadows: true, figures, lie: 6 })
  const { hero } = fighters.get('stone')!, store = new Quartermaster(hero, 'tide')
  const meshes = muster.group.children as THREE.InstancedMesh[]
  assert.equal(meshes.length, 9)
  assert.equal(new Set(meshes.map((m) => m.material)).size, 1, 'one material for the whole side')
  const material = meshes[0].material as THREE.MeshStandardMaterial, key = material.customProgramCacheKey()
  assert.ok(key.endsWith(KEY) && material.name === 'eb-citizen', 'the townsfolk\'s own, with the hero\'s skin, eyes and hair')
  assert.ok(figures.body.visible, 'the old soldiers stand there until the hero has come')
  assert.equal(muster.clothe(hero, 'stone', store, ROLES, 1), false, 'one shape a frame when it has to be made in play')
  assert.equal(muster.clothe(hero, 'stone', store, ROLES), true)
  assert.equal(material.customProgramCacheKey(), key, 'no other program with his pictures')
  assert.equal(muster['pictures'].uHeroSkin.value, hero.pictures.skin)
  assert.ok(!figures.body.visible && !figures.legs.visible && !figures.arms.guard.visible)

  const all = men(48), eye = { x: 3, y: 2, z: 6, dx: 0, dy: 0, dz: -1 }
  const run = (frames: number): void => {
    for (let i = 0; i < frames; i++) {
      old.update(all as Parameters<GarrisonVisuals['update']>[0], 1 / 60, i / 60)
      muster.update(all, 1 / 60, i / 60, eye)
    }
  }
  run(8)
  const near = muster.info()
  assert.deepEqual(near.bands.reduce((a, b) => a + b), 48)
  assert.ok(near.bands[0] > 0 && near.bands[0] <= DETAIL.high.most[0] + SLACK.places && near.bands[1] <= DETAIL.high.most[1] + SLACK.places && near.bands[2] > 0, `${near.bands}`)
  assert.ok(near.draws <= 9)
  // the camera goes back: everybody becomes a silhouette, for a tenth of the triangles
  eye.z = 70
  run(3)
  const far = muster.info()
  assert.deepEqual(far.bands, [0, 0, 48])
  assert.ok(far.draws === 3 && far.triangles < 48 * CROWD_TRIANGLES && far.triangles < near.triangles / 2)
  // ... and in among them again
  eye.z = 1
  run(3)
  assert.ok(muster.info().bands[0] > 0)
  // looking away: nobody is drawn
  eye.dz = 1
  eye.z = 30
  run(2)
  assert.equal(muster.info().draws, 0)
  assert.ok(meshes.every((m) => !m.visible))
  eye.dz = -1

  // the shields other features hang on the old arms lie on the board of the new ones
  run(8)
  const guard = all[0], m = new THREE.Matrix4().fromArray(figures.arms.guard.instanceMatrix.array, 0), front = new THREE.Vector3(0.1, -0.24, 0.265 + 0.144).applyMatrix4(m)
  const { data } = muster as unknown as { data: Float32Array }, soldier = muster['men'].get(guard.id)!
  const o = (soldier.row * TEXELS + BONE.propL * 3) * 4, hand = new THREE.Matrix4().set(...([0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => data[o + r * 4 + c])).concat([0, 0, 0, 1]) as Parameters<THREE.Matrix4['set']>))
  const board = new THREE.Vector3(0, BOARD.y, BOARD.z).applyMatrix4(hand).multiplyScalar(outfitFor('tide', 41, 'guard', guard.id).height)
  assert.ok(Math.abs(board.y + guard.y - front.y) < 0.03, `${board.y} ${front.y}`)
  const chest = new THREE.Matrix4().fromArray(figures.body.instanceMatrix.array, 0), back = new THREE.Vector3(0, 1.2, 0).applyMatrix4(chest)
  assert.ok(Math.hypot(back.x - guard.x, back.z - guard.z) < 0.4 && back.y > 0.9, 'and what is on their backs goes with them')

  // struck down they fall and lie there, then the ground takes them; rows are given to whoever comes next
  ;(all[1] as { hp: number }).hp = 0
  run(60)
  assert.equal(muster['men'].get(2)!.drawn, true)
  run(60 * 5 + 10)
  assert.equal(muster['men'].get(2)!.drawn, false)
  all.splice(0, 40)
  run(1)
  assert.equal(muster.info().men, 8)
  all.push(...men(90).slice(48, 88))
  run(1)
  assert.equal(muster.info().men, 48)
  assert.equal(new Set([...muster['men'].values()].map((s) => s.row)).size, 48, 'a row each')
  assert.equal(data[(muster['men'].values().next().value!.row * TEXELS + BONES.length * 3 + SLOT.basket) * 4 + 3], 0, 'nobody goes to war with a basket')

  muster.dispose()
  assert.ok(figures.body.visible && figures.arms.archer.visible, 'the old soldiers are drawn again')
}

// ---- the foe of a duel wears what the player's fighter wears, and gives it back
{
  // (the bodies' own steps need a page: only what is laid over them is looked at)
  const protos = [[CaptainAnimator.prototype, 'update'], [MotionDrive.prototype, 'update'], [CharacterFlair.prototype, 'body'], [SecondaryRig.prototype, 'update']] as const
  const real = protos.map(([p, k]) => (p as unknown as Record<string, unknown>)[k])
  const nothing = protos.map(([p, k]) => ((p as unknown as Record<string, unknown>)[k] = () => undefined))
  const scene = new THREE.Scene(), at = { x: 0, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1 }
  const stage = { mode: 'duel', phase: 'play', tier: 'medium' }
  const ctx = { scene, element: 'earth', paused: false, get mode() { return stage.mode }, get phase() { return stage.phase }, player: () => ({ ...at }), hook: () => ({ tier: stage.tier }) } as unknown as FeatureContext
  const body = (f: FactionId, x: number): Loaded & { figure: THREE.Group } => {
    const l = load(f), figure = new THREE.Group()
    figure.position.set(x, 0, 0)
    figure.add(l.root)
    scene.add(figure)
    return { ...l, figure }
  }
  const mine = body('stone', 0), foe = body('tide', 6), extra = body('flame', 9), third = body('gale', 12)
  const skins = (b: Loaded): THREE.Material[] => b.parts.map((p) => p.mesh.material as THREE.Material).filter((m) => m.name === 'skin')
  const keys = (b: Loaded): string[] => skins(b).map((m) => m.customProgramCacheKey())
  const shapes = (b: Loaded): THREE.BufferGeometry[] => b.parts.map((p) => p.mesh.geometry)
  const was = [mine, foe].map((b) => [keys(b), shapes(b)] as const)
  const live = new Fighters(ctx), s = makeCaptainState()
  const frame = (): void => {
    for (const b of [mine, foe, extra, third]) CaptainAnimator.prototype.update.call({ root: b.root, hands: [] } as unknown as CaptainAnimator, 1 / 60, s)
    live.update(1 / 60)
  }
  scene.updateMatrixWorld(true)
  for (let i = 0; i < 30; i++) frame()
  const told = live.info().sort((a, b) => a.away - b.away)
  assert.deepEqual(told.map((p) => p.away), [6, 9, 12], 'everybody but the player')
  assert.deepEqual(told.map((p) => p.cared), [true, true, false], 'the two nearest on a phone\'s Medium')
  assert.ok(told[0].skin && told[0].face && !told[0].failed.length, JSON.stringify(told[0]))
  assert.ok(keys(foe).every((k, i) => k !== was[1][0][i]), 'the foe\'s skin is shaded as the hero\'s is')
  assert.deepEqual([keys(mine), shapes(mine)], [...was[0]], 'the player\'s own body is left to those who dress it')

  // whoever comes nearer has it instead; in a battle no shader is touched
  stage.mode = 'siege'
  live.leave()
  assert.deepEqual([keys(foe), shapes(foe)], [...was[1]], 'a body goes back to the pool as it was')
  third.figure.position.x = 3
  extra.figure.position.x = 60
  for (let i = 0; i < 30; i++) frame()
  const now = new Map(live.info().map((p) => [p.away, p]))
  assert.deepEqual([now.get(3)!.cared, now.get(6)!.cared, now.get(60)!.cared], [true, true, false])
  assert.ok(now.get(3)!.face && !now.get(3)!.skin)
  assert.deepEqual(keys(foe), was[1][0])
  // a body lent to the player is theirs at once
  third.figure.position.x = 0
  mine.figure.position.x = 40
  frame()
  assert.ok(!live.info().some((p) => p.away < 1))
  stage.mode = 'city'
  frame()
  assert.equal(live.info().length, 0)
  live.dispose()
  protos.forEach(([p, k], i) => {
    assert.equal((p as unknown as Record<string, unknown>)[k], nothing[i], `${k} is given back`)
    ;(p as unknown as Record<string, unknown>)[k] = real[i]
  })
}

// ---- without a page nothing can be loaded, and nothing breaks
const off = plugin.mount!({} as FeatureContext)
if (typeof off === 'function') off()
assert.equal(realismInfo(), null)
console.log('realistic-ai-characters: ok')
