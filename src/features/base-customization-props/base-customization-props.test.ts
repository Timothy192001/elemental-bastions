// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/base-customization-props/base-customization-props.test.ts
// The rules, the save, the props themselves, and what the city is told of them. In the running game: lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { RampartSpace } from '../../bases/city-expansion/wall-defense/index.ts'
import { BASE_SLOTS_KEY, activeBase, changeBaseSlots, createBase, duplicateBase, exportCity, loadBaseSlots, parseCity, saveBaseCity, useBase, type BaseSlots, type SlotChange } from '../../bases/city-expansion/base-save-slots/index.ts'
import { CITY_SEED, planCityDetails } from '../../bases/integration/city-details/index.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { BaseWalker, WALKER, buildShapes, pushOut, type BaseCollider } from '../../bases/walker/index.ts'
import { EMPTY_DECOR, PADS, STYLE_NAMES, choiceName, padOf, placeProp, readDecor, seatOf, shotOf, writeDecor, type PadId, type PropChoice } from './props.ts'
import plugin from './register.ts'
import { SceneWatch, viewOf } from './scene-watch.ts'
import { PropSolids } from './solids.ts'
import { DecorStage } from './stage.ts'
import { DECOR_KEY, loadDecor, saveProp } from './store.ts'
import { PropWorkshop } from './visuals.ts'

const statue: PropChoice = { kind: 'statue', style: 'tide' }
const shield: PropChoice = { kind: 'shield', style: 'flame' }
const settled = (): Promise<void> => new Promise((go) => setTimeout(go, 0))

// ---- the pads
{
  assert.equal(plugin.id, 'base-customization-props')
  assert.ok(PADS.length >= 4 && PADS.length <= 6)
  assert.equal(new Set(PADS.map((p) => p.id)).size, PADS.length)
  assert.deepEqual([...new Set(PADS.flatMap((p) => p.kinds))].sort(), ['banner', 'brazier', 'shield', 'statue'], 'every kind has a place')
  for (const p of PADS) {
    assert.ok(PADS.some((q) => q.x === -p.x && q.z === p.z), `${p.id} has its twin over the avenue`)
    assert.equal(p.radius === 0, p.kinds.includes('shield'), 'shields hang, the rest stands')
    for (const upright of [false, true]) {
      const { from, to } = shotOf(p, upright)
      assert.ok(Math.hypot(from[0] - p.x, from[2] - p.z) > 5 && Math.hypot(to[0] - p.x, to[2] - p.z) < 2, 'the camera sees it')
    }
    if (p.radius > 0) assert.deepEqual(seatOf(p, 'defend'), seatOf(p, 'city'), 'what stands on the ground stays where it is')
  }
  assert.ok(seatOf(padOf('wall-west'), 'defend').z > seatOf(padOf('wall-west'), 'city').z, 'the ramparts lie behind the gate towers')

  // clear of the streets, the doors, the people and the building plots, whatever the faction
  for (const f of FACTION_IDS) {
    const plan = planCityDetails(f, CITY_SEED)
    // (all that is planned, but for the ring of 24 corners that only keeps the plaza open)
    const solids = plan.taken.filter((t) => t.length !== 24)
    assert.equal(solids.length, plan.taken.length - 1)
    const taken = buildShapes(solids.map((points) => ({ kind: 'poly', points: points.map((q) => [q.x, q.z] as const) })))
    for (const p of PADS.filter((q) => q.radius > 0)) {
      const at = pushOut(taken, p.x, p.z, p.radius)
      assert.ok(at.free && at.x === p.x && at.z === p.z, `${f}: ${p.id} is free`)
      for (const s of plan.layout.paths) assert.ok(distanceToSegment(s.start, s.end, p.x, p.z) > s.width / 2 + p.radius - 0.2, `${f}: ${p.id} is off the paths`)
      for (const q of [...plan.points, ...plan.layout.npcs]) assert.ok(Math.hypot(q.x - p.x, q.z - p.z) > p.radius + 1, `${f}: ${p.id} is no door`)
      for (const w of plan.waypoints) {
        for (const id of w.links ?? []) {
          const to = plan.waypoints.find((o) => o.id === id)
          if (to) assert.ok(distanceToSegment(w, to, p.x, p.z) > p.radius + 0.35, `${f}: nobody walks through ${p.id}`)
        }
      }
    }
  }
}

// ---- what may stand where, and what a save may say
{
  const one = placeProp(EMPTY_DECOR, 'plaza-west', statue)
  assert.deepEqual(one['plaza-west'], statue)
  assert.equal(EMPTY_DECOR['plaza-west'], null, 'the old one is as it was')
  assert.equal(placeProp(one, 'plaza-west', { ...statue }), one, 'the same again changes nothing')
  assert.equal(placeProp(one, 'gate-west', statue), one, 'no statue beside the road')
  assert.equal(placeProp(one, 'plaza-west', shield), one, 'no shield on the ground')
  assert.deepEqual(placeProp(one, 'plaza-west', null), EMPTY_DECOR)
  assert.deepEqual(readDecor(JSON.parse(JSON.stringify(writeDecor(one)))), one)
  for (const junk of [null, 3, 'x', [], {}, { pads: null }, { pads: [1] }, { pads: { 'plaza-west': 'statue', 'gate-west': { kind: 'statue', style: 'tide' }, 'wall-east': { kind: 'shield', style: 'mud' }, nowhere: statue } }]) {
    assert.deepEqual(readDecor(junk), EMPTY_DECOR)
  }
  assert.equal(choiceName(null), 'Empty')
  assert.equal(choiceName(statue), `Statue: ${STYLE_NAMES.statue.tide}`)
}

// ---- each save slot has its own
{
  const kept = new Map<string, string>()
  let full = false
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw new Error('quota')
        kept.set(k, v)
      },
      removeItem: (k: string) => void kept.delete(k),
    },
  })
  const change = (f: (s: BaseSlots) => SlotChange): BaseSlots => {
    const done = changeBaseSlots(f)
    if (!done.ok) throw new Error(done.error)
    return loadBaseSlots()
  }
  const first = loadDecor()
  assert.deepEqual(first.decor, EMPTY_DECOR, 'a new base is bare')
  assert.equal(saveProp(first.slot, 'plaza-west', statue), null)
  assert.equal(saveProp(first.slot, 'wall-east', shield), null)
  assert.deepEqual(loadDecor().decor, { ...EMPTY_DECOR, 'plaza-west': statue, 'wall-east': shield }, 'kept')

  // what others keep with the base stays, and so does the decor when the city is saved anew
  change((s) => saveBaseCity(s, first.slot, activeBase(s).city, { ...activeBase(s).extras, other: { n: 1 } }))
  assert.equal(saveProp(first.slot, 'gate-west', { kind: 'brazier', style: 'gale' }), null)
  assert.deepEqual(activeBase(loadBaseSlots()).extras.other, { n: 1 })
  const dressed = loadDecor().decor
  change((s) => saveBaseCity(s, first.slot, { ...activeBase(s).city, name: 'Rebuilt' }))
  assert.deepEqual(loadDecor().decor, dressed)

  const second = change((s) => createBase(s, 'gale')).bases[1].id
  change((s) => useBase(s, second))
  assert.ok(second !== first.slot && loadDecor().slot === second)
  assert.deepEqual(loadDecor().decor, EMPTY_DECOR, 'the second base is bare')
  assert.equal(saveProp(second, 'plaza-east', { kind: 'banner', style: 'stone' }), null)
  change((s) => useBase(s, first.slot))
  assert.deepEqual(loadDecor().decor, dressed, 'and the first as it was')

  const copy = change((s) => duplicateBase(s, first.slot))
  assert.deepEqual(readDecor(copy.bases[copy.bases.length - 1].extras[DECOR_KEY]), dressed, 'a copy is dressed alike')
  const base = activeBase(copy)
  const sent = parseCity(exportCity(base.city, base.extras))
  assert.ok(!('error' in sent) && JSON.stringify(readDecor(sent.extras[DECOR_KEY])) === JSON.stringify(dressed), 'and so is one sent as a code')

  assert.ok(saveProp('gone', 'plaza-west', statue), 'a base that is gone says so')
  full = true
  assert.ok(saveProp(first.slot, 'plaza-west', null), 'so does a full storage')
  full = false
  assert.deepEqual(loadDecor().decor, dressed)
  kept.set(BASE_SLOTS_KEY, '{"broken')
  assert.deepEqual(loadDecor().decor, EMPTY_DECOR)
}

// ---- the props: sound geometry, solid where they stand, one kit a style, nothing left behind
for (const detail of ['low', 'high'] as const) {
  const shop = new PropWorkshop(detail, true)
  let triangles = 0
  for (const pad of PADS) {
    for (const kind of pad.kinds) {
      for (const style of FACTION_IDS) {
        const v = shop.make(pad, { kind, style })
        const what = `${detail} ${kind} ${style} on ${pad.id}`
        v.object.updateMatrixWorld(true)
        let mine = 0
        v.object.traverse((o) => {
          assert.ok(!(o instanceof THREE.Light), 'no light: a new one recompiles the city')
          if (!(o instanceof THREE.Mesh)) return
          const g = o.geometry as THREE.BufferGeometry
          mine += ((g.index?.count ?? g.attributes.position.count) / 3) * (o instanceof THREE.InstancedMesh ? o.count : 1)
          assert.ok((g.attributes.position.array as Float32Array).every(Number.isFinite), `${what}: sound corners`)
        })
        triangles = Math.max(triangles, mine)
        assert.ok(mine > 0, what)
        assert.equal(v.colliders.length > 0, pad.radius > 0, `${what}: solid on the ground only`)
        if (pad.radius > 0) {
          const shapes = buildShapes(v.colliders)
          const out = pushOut(shapes, pad.x, pad.z, WALKER.radius)
          assert.ok(out.free && Math.hypot(out.x - pad.x, out.z - pad.z) > 0.3, `${what}: nobody stands in it, or is caught in it`)
          for (let a = 0; a < 6.3; a += 0.4) {
            const [x, z] = [pad.x + Math.sin(a) * (pad.radius + 0.75), pad.z + Math.cos(a) * (pad.radius + 0.75)]
            const at = pushOut(shapes, x, z, WALKER.radius)
            assert.ok(Math.hypot(at.x - x, at.z - z) < 1e-6, `${what}: keeps to its pad`)
          }
        }
        assert.equal(shop.kitsInUse, 1)
        shop.update(1 / 60)
        v.dispose()
        v.dispose()
        assert.equal(shop.kitsInUse, 0, `${what}: its kit goes with the last prop`)
      }
    }
  }
  assert.ok(triangles < 40_000, `${detail}: ${triangles} triangles`)
  const twins = [shop.make(PADS[0], { kind: 'brazier', style: 'flame' }), shop.make(PADS[1], { kind: 'banner', style: 'flame' })]
  assert.equal(shop.kitsInUse, 1, 'one style, one kit')
  twins[0].dispose()
  assert.equal(shop.kitsInUse, 1)
  shop.dispose()
  assert.equal(shop.kitsInUse, 0)
}

// ---- the stage: swaps without a gap, late ones dropped, a broken one is an empty pad
{
  const scene = new THREE.Scene()
  let compile = (): Promise<unknown> => Promise.resolve()
  const made: string[] = []
  const gone: string[] = []
  let broken = false
  const solid = (n: number): BaseCollider => ({ kind: 'box', minX: n, maxX: n + 1, minZ: 0, maxZ: 1, height: 2 }) as BaseCollider
  const shop = {
    make(pad: { id: PadId }, c: PropChoice) {
      if (broken) throw new Error('no parts')
      const name = `${pad.id} ${c.kind} ${c.style}`
      made.push(name)
      const object = Object.assign(new THREE.Group(), { name })
      return { object, colliders: [solid(made.length)], dispose: () => { gone.push(name); object.removeFromParent() } }
    },
    update() {},
    dispose: () => void gone.push('shop'),
  }
  let told: readonly BaseCollider[] = []
  const renderer = { compileAsync: () => compile() } as unknown as THREE.WebGLRenderer
  const stage = new DecorStage({ scene, camera: new THREE.Camera(), renderer }, shop, (l) => (told = l))
  const seen = (): string[] => stage.root.children.map((o) => o.name).sort()
  const both = { ...EMPTY_DECOR, 'plaza-west': statue, 'wall-east': shield }
  await stage.show(both)
  assert.deepEqual(seen(), ['plaza-west statue tide', 'wall-east shield flame'])
  assert.equal(told.length, 2)
  await stage.show({ ...both })
  assert.equal(made.length, 2, 'what is there is not made again')

  // swapped twice while the first is still being compiled
  const waits: (() => void)[] = []
  compile = () => new Promise<void>((go) => waits.push(go))
  const a = stage.show({ ...both, 'plaza-west': { kind: 'brazier', style: 'flame' } })
  const b = stage.show({ ...both, 'plaza-west': { kind: 'banner', style: 'stone' } })
  assert.deepEqual(seen(), ['plaza-west statue tide', 'wall-east shield flame'], 'the old one stands until the new one is ready')
  waits[1]()
  await b
  waits[0]()
  await a
  assert.deepEqual(seen(), ['plaza-west banner stone', 'wall-east shield flame'], 'the last one asked for')
  assert.ok(gone.includes('plaza-west brazier flame'), 'the late one is thrown away')

  // the shields go with the walls
  const hung = stage.root.children.find((o) => o.name.startsWith('wall-east'))!
  stage.update(0.016, 'defend')
  assert.equal(hung.position.z, seatOf(padOf('wall-east'), 'defend').z)
  stage.update(0.016, 'outpost')
  assert.equal(hung.position.z, padOf('wall-east').z)

  compile = () => Promise.resolve()
  broken = true
  const { warn } = console
  let warned = 0
  console.warn = () => void warned++
  await stage.show({ ...both, 'plaza-west': statue })
  console.warn = warn
  assert.equal(warned, 1)
  assert.deepEqual(stage.standing(), ['wall-east'])
  assert.equal(told.length, 1)
  broken = false

  compile = () => new Promise<void>((go) => waits.push(go))
  const late = stage.show({ ...both, 'gate-west': { kind: 'banner', style: 'gale' } })
  stage.dispose()
  stage.dispose()
  waits.splice(0).forEach((go) => go())
  await late
  assert.equal(scene.children.length, 0)
  assert.equal(gone.filter((g) => g === 'shop').length, 1)
  assert.ok(gone.includes('gate-west banner gale'), 'one that is ready after the city has gone')
}

// ---- solid in the walk and on the ramparts, in the player's own city only
{
  const was = [BaseWalker.prototype.setColliders, RampartSpace.prototype.setColliders]
  let active = true
  const props = new PropSolids(() => active)
  const box = (x: number): BaseCollider => ({ kind: 'box', minX: x, maxX: x + 1, minZ: 0, maxZ: 1, height: 3 }) as BaseCollider
  const walker = new BaseWalker({ spawn: { x: 0, z: 20, yaw: 0 }, points: [], colliders: [], onPrompt() {}, onInteract() {} })
  const blocked = (w: BaseWalker, x: number): boolean => {
    const { shapes } = w as unknown as { shapes: ReturnType<typeof buildShapes> }
    const at = pushOut(shapes, x + 0.5, 0.5, 0.3)
    return at.x !== x + 0.5 || at.z !== 0.5
  }
  assert.ok(!props.heard)
  walker.setColliders([box(0)])
  assert.ok(props.heard)
  props.set([box(10)])
  assert.ok(blocked(walker, 0) && blocked(walker, 10), 'told as soon as there is a prop')
  walker.setColliders([box(5)])
  assert.ok(!blocked(walker, 0) && blocked(walker, 5) && blocked(walker, 10), 'and with every new list of the city')
  props.set([])
  assert.ok(blocked(walker, 5) && !blocked(walker, 10), 'cleared')

  props.set([box(10)])
  active = false
  const visitor = new BaseWalker({ spawn: { x: 0, z: 20, yaw: 0 }, points: [], colliders: [], onPrompt() {}, onInteract() {} })
  visitor.setColliders([box(0)])
  assert.ok(blocked(visitor, 0) && !blocked(visitor, 10), 'not in somebody else\'s city')

  props.dispose()
  assert.ok(!blocked(walker, 10))
  assert.ok(BaseWalker.prototype.setColliders === was[0] && RampartSpace.prototype.setColliders === was[1], 'as it was')
}

// ---- finding the city
{
  const city = new THREE.Scene()
  const [outpost, giant] = ['outpost', 'city'].map((name) => Object.assign(new THREE.Group(), { name }))
  city.add(outpost, giant)
  giant.visible = false
  assert.equal(viewOf(city), 'outpost')
  giant.visible = true
  assert.equal(viewOf(city), 'city')
  giant.visible = false
  city.add(Object.assign(new THREE.Group(), { name: 'defend' }))
  assert.equal(viewOf(city), 'defend')
  assert.equal(viewOf(new THREE.Scene()), null)

  const proto = THREE.Scene.prototype as THREE.Scene
  const before = proto.onBeforeRender
  const page = (inside: boolean) => ({ domElement: { closest: () => (inside ? {} : null) } }) as unknown as THREE.WebGLRenderer
  const camera = new THREE.Camera()
  const draw = (s: THREE.Scene, r: THREE.WebGLRenderer): void => (s.onBeforeRender as (...a: unknown[]) => void)(r, s, camera)
  const watch = new SceneWatch()
  for (let visit = 0; visit < 3; visit++) {
    watch.start()
    watch.start()
    draw(new THREE.Scene(), page(true))
    draw(city, page(false))
    assert.equal(watch.found, null, 'another scene, or another page')
    draw(city, page(true))
    assert.equal(watch.found?.scene, city)
    assert.equal(proto.onBeforeRender, before, 'and it listens no longer')
    watch.reset()
  }

  // somebody else listens there too, and is still there when this one has stopped
  watch.start()
  const mine = proto.onBeforeRender
  let theirs = 0
  proto.onBeforeRender = function (...a) {
    theirs++
    mine.apply(this, a)
  }
  draw(city, page(true))
  assert.ok(watch.found)
  watch.reset()
  watch.start()
  draw(city, page(true))
  assert.ok(watch.found && theirs === 2, 'found again through the other one, once each')
  watch.reset()
  if (before === THREE.Object3D.prototype.onBeforeRender) delete (proto as Partial<THREE.Scene>).onBeforeRender
  else proto.onBeforeRender = before
}

await settled()
console.log('base-customization-props: ok')
