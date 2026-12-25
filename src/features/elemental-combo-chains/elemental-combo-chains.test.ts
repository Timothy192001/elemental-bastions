import assert from 'node:assert/strict'
import * as THREE from 'three'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext } from '../types.ts'
import { BELLS, Chime, ring } from './chime.ts'
import { MatchFight, RaidFight, SEEN, type Told } from './fights.ts'
import { FlourishMesh } from './mesh.ts'
import { CHAIN, Chain, LOOK, STEPS, bandsOf, chimeOf, flourish, surgeAt, wordOf, type Band } from './rules.ts'
import plugin from './register.ts'

const FACTIONS = ['flame', 'tide', 'stone', 'gale'] as const

// ---- the chain ----

{
  const c = new Chain(1.5)
  assert.equal(c.hit(), 1)
  assert.equal(c.hit(), 0, 'a splash of the same blow is no link')
  for (let n = 2; n <= 7; n++) {
    c.step(0.5)
    assert.equal(c.hit(), n)
  }
  assert.ok(!c.step(1.4), 'it waits')
  c.keep()
  assert.ok(!c.step(1.3), 'something small keeps it waiting')
  assert.equal(c.links, 7, 'and adds nothing')
  assert.ok(c.step(0.2), 'it runs out once')
  assert.ok(!c.step(5) && !c.drop(), 'and only once')
  c.keep()
  assert.equal(c.hit(), 1, 'the next begins anew')
  assert.ok(c.drop())
  assert.equal(c.hit(), 1, 'a broken one too, at once')
  assert.deepEqual([1, 2, 3, 4, 5, 6, 10].map(surgeAt), ['none', 'none', 'surge', 'none', 'finisher', 'none', 'none'])
  assert.equal(wordOf('tide', 2), 'Tide chain')
  assert.equal(wordOf('tide', 3), 'Tide surge')
  assert.equal(wordOf('gale', 5), 'Gale finisher')
}

// ---- light: more with each link, and never more than there is room for ----

const bands = (link: number, share = 1): Band[] => {
  const out: Band[] = []
  flourish(link, share, (b) => out.push({ ...b }))
  return out
}
{
  assert.equal(bands(1).length, 0, 'one hit is no chain')
  const area = (n: number, rings = true): number => bands(n).filter((b) => rings || !b.ring).reduce((s, b) => s + b.radius * b.arc * b.width, 0)
  for (let n = 3; n <= 5; n++) assert.ok(area(n, false) > area(n - 1, false) * 1.2, `the ribbons of link ${n} are more than the last`)
  assert.ok(area(3) > area(2) * 2 && area(5) > area(3) * 1.5, 'and the surges stand out')
  assert.ok(area(6) < area(5) / 2, 'after the finisher it burns lower')
  assert.deepEqual([2, 3, 4, 5, 6].map((n) => bandsOf(n).rings), [0, 1, 0, 2, 0])
  for (let n = 2; n < 9; n++) {
    for (const b of bands(n)) assert.ok(b.life + b.wait <= LOOK.most && b.life > 0.3, 'all of it is brief')
    assert.ok(bands(n).length <= LOOK.slots / 2)
    assert.ok(bands(n, 0).some((b) => !b.ring), 'a slow device still sees one ribbon')
    assert.equal(bands(n, 0).filter((b) => b.ring).length, bandsOf(n).rings, 'and the rings of a surge')
  }
}

// ---- sound: it rises, in the scale of the game's music ----

{
  assert.equal(chimeOf(1).length, 0)
  const top = (n: number): number => Math.max(...chimeOf(n).map((o) => o.hz))
  const first = [2, 3, 4].map((n) => chimeOf(n)[0].hz)
  assert.ok(first[0] < first[1] && first[1] < first[2] && first[2] < STEPS[3] && top(5) > top(4), 'each link is higher')
  assert.equal(top(6), STEPS[3])
  assert.equal(top(40), STEPS[3], 'and it stays there')
  assert.ok(chimeOf(3).length > 1 && chimeOf(5).length > chimeOf(3).length, 'the surges ring fuller')
  for (const hz of STEPS) {
    const semis = ((Math.round(12 * Math.log2(hz / 440)) + 69) % 12 + 12) % 12
    assert.ok([2, 7, 9].includes(semis), `${hz} is a D, a G or an A`)
  }

  // every note ends, and none is loud: a stand-in for the browser's sound
  for (const f of FACTIONS) {
    let peak = 0
    let [began, ended] = [0, 0]
    const param = { value: 0, setValueAtTime() {}, linearRampToValueAtTime(v: number) { peak = Math.max(peak, v) }, exponentialRampToValueAtTime() {} }
    const node = { gain: param, frequency: { value: 0 }, connect: (o: unknown) => o, disconnect() {}, start: () => void began++, stop: () => void ended++ }
    const ctx = { createOscillator: () => ({ ...node }), createGain: () => ({ ...node }) }
    ring(ctx as unknown as BaseAudioContext, node as unknown as AudioNode, f, 5, 1)
    assert.equal(began, chimeOf(5).length * BELLS[f].length)
    assert.equal(ended, began)
    assert.ok(peak <= 1)
  }
  const heard = new Set<string>()
  const c = new Chime({ addEventListener: (t) => void heard.add(t), removeEventListener: (t) => void heard.delete(t) })
  assert.ok(heard.size > 0)
  assert.equal(c.sound('flame', 3, {} as never, false), false, 'silent before the first tap')
  c.dispose()
  assert.equal(heard.size, 0, 'nothing listens any more')
}

// ---- the mesh: one draw, none when nothing burns ----

{
  const scene = new THREE.Scene()
  const m = new FlourishMesh('tide', scene)
  assert.equal(m.mesh.count, 0)
  for (let k = 0; k < 9; k++) flourish(5, 1, (b) => m.put(b, 1, 2, 3, 1))
  assert.equal(m.mesh.count, LOOK.slots, 'never more than its slots')
  for (let t = 0; t < LOOK.most + 0.1; t += 0.05) m.update(0.05)
  assert.equal(m.mesh.count, 0, 'and nothing is drawn afterwards')
  assert.equal(m.mesh.material.uniforms.uTime.value > 0, true)
  m.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- which blows count ----

const log = (): Told & { said: string[] } => {
  const said: string[] = []
  return { said, link: (x, _y, z, size) => void said.push(`link ${x} ${z} ${size}`), keep: () => void said.push('keep'), broken: () => void said.push('broken') }
}
{
  const duel = { active: true, round: 1, player: { id: 1, x: 0, z: 0, hp: 100 }, foe: { id: 2, x: 3, z: 4, hp: 100 } }
  const count = { since: 0 }
  const game = { mode: 'duel', phase: 'play', paused: false }
  let measured = 0
  const others = [{ id: 5, f: 'earth', x: 0, y: 0, z: 2, hp: 90 }, { id: 6, f: 'earth', x: 0, y: 0, z: 9, hp: 90 }, { id: 7, f: 'air', x: 1, y: 0, z: 1, hp: 90 }]
  const hooks: Record<string, (id?: number) => unknown> = { duelInfo: () => duel, fighterSpots: () => others, unit: (id) => (id === duel.foe.id ? { ...duel.foe, y: 0 } : others.find((o) => o.id === id) ?? null), punchInfo: () => { measured++; return { count } } }
  const ctx = {
    get mode() { return game.mode }, get phase() { return game.phase }, get paused() { return game.paused }, element: 'air',
    player: () => ({ maxHp: 100 }), hook: (n: string, id?: number) => hooks[n](id),
  } as unknown as FeatureContext
  for (const mode of ['siege', 'menu', 'stand']) {
    game.mode = mode
    assert.equal(MatchFight.find(ctx), null, `not in ${mode}`)
  }
  game.mode = 'duel'
  const f = MatchFight.find(ctx)!
  assert.equal(f.faction, 'gale')
  const t = log()
  const look = (): string[] => { assert.ok(f.update(0.05, t)); return t.said.splice(0) }
  assert.deepEqual(look(), [])
  duel.foe.hp -= 1
  assert.deepEqual(look(), [], 'a burn')
  assert.equal(measured, 0, 'the page is not measured for nothing')
  duel.foe.hp -= 9
  assert.deepEqual(look(), ['link 3 4 1'])
  count.since = 1
  duel.foe.hp -= 9
  assert.deepEqual(look(), [], 'what the game did not count (a guard took it) is no link')
  count.since = 0
  others[0].hp -= 9
  others[1].hp -= 9
  assert.deepEqual(look(), ['link 0 2 1'], 'the Arena\'s other rivals too: one blow on two is one link')
  others[2].hp -= 9
  assert.deepEqual(look(), [], 'an ally who is struck is none')
  others.splice(1, 1)
  assert.deepEqual(look(), [], 'nor is a rival who left the field')
  duel.player.hp -= 5
  assert.deepEqual(look(), [], 'a scratch')
  duel.player.hp -= 100 * CHAIN.breaks
  assert.deepEqual(look(), ['broken'])
  game.paused = true
  duel.foe.hp -= 20
  assert.deepEqual(look(), [])
  game.paused = false
  duel.round = 2
  duel.foe.hp = 100
  assert.deepEqual(look(), ['broken'], 'a new round, a new chain')
  duel.foe.id = 9
  assert.equal(f.update(0.05, t), false, 'another foe is another fight')
}
{
  const blade = (id: number, x: number, z: number) => ({ id, x, y: 0, z, hp: 180 })
  const raiders = [blade(1, 0, 58), blade(2, 1, 58), blade(3, 0, 80)]
  const impacts: { x: number; z: number; hits: number; spec: { source: string; damage: number } }[] = []
  const walls = { manning: null as null | { x: number; z: number; out: number; yaw: number }, shots: { impacts }, space: { isUp: (y: number) => y > 3, floorAt: () => 0 } }
  const raid = { health: 100, group: { parent: {} as unknown }, raid: { raiders, phase: 'wave' }, walls }
  const hero = { x: 0, y: 0, z: 56 }
  const ctx = { mode: 'city', hook: (n: string) => (n === 'cityRaid' ? raid : { faction: 'stone', defense: { on: hero } }) } as unknown as FeatureContext
  const f = RaidFight.find(ctx)!
  assert.equal(f.faction, 'stone')
  assert.equal(f.raid, raid as unknown as CityDefense)
  const t = log()
  const look = (): string[] => { assert.ok(f.update(0.02, t)); return t.said.splice(0) }
  assert.deepEqual(look(), [])
  raiders[0].hp -= 24
  assert.deepEqual(look(), [], 'an arrow of the garrison')
  raiders[0].hp -= 40
  raiders[1].hp -= 81
  assert.deepEqual(look(), ['link 1 58 1'], 'one blow on two is one link, where it was hardest')
  raiders[2].hp -= 90
  assert.deepEqual(look(), [], 'a shell far from the hero')
  hero.y = 5
  raiders[0].hp -= 40
  assert.deepEqual(look(), [], 'the hero is up on the wall')
  const big = String(SEEN.raid.size)
  impacts.push({ x: 2, z: 70, hits: 2, spec: { source: 'player', damage: 42 } }, { x: 9, z: 70, hits: 3, spec: { source: 'troop', damage: 24 } }, { x: 5, z: 70, hits: 0, spec: { source: 'player', damage: 42 } })
  assert.deepEqual(look(), [`link 2 70 ${big}`], 'a throw that struck somebody')
  assert.deepEqual(look(), [], 'told once, though it is still there')
  impacts.splice(0, 9, { x: 2, z: 70, hits: 1, spec: { source: 'player', damage: 6 } })
  assert.deepEqual(look(), ['keep'], 'a stream keeps it going')
  impacts.splice(0, 9, { x: 0, z: 80, hits: 4, spec: { source: 'cannon', damage: 95 } })
  assert.deepEqual(look(), [], 'a soldier\'s cannon')
  walls.manning = { x: 0, z: 40, out: 0, yaw: 0 }
  impacts.push({ x: 40, z: 60, hits: 4, spec: { source: 'cannon', damage: 95 } })
  assert.deepEqual(look(), [`link 0 80 ${big}`], 'the player\'s own shell, and not the next tower\'s')
  raid.health -= 14
  assert.deepEqual(look(), ['broken'])
  raid.group.parent = null
  assert.equal(f.update(0.02, t), false, 'the raid is over')
}

// ---- the plugin ----

assert.equal(plugin.id, 'elemental-combo-chains')
{
  // on a screen without a fight it does nothing at all
  const asked: string[] = []
  const ctx = { mode: 'menu', phase: 'menu', hook: (n: string) => void asked.push(n) } as unknown as FeatureContext
  const stop = plugin.mount!(ctx) as () => void
  plugin.onModeChange!(ctx, 'menu')
  plugin.update!(ctx, 0.016)
  assert.deepEqual(asked, [])
  stop()
  plugin.update!({ ...ctx, mode: 'duel', phase: 'play' } as FeatureContext, 0.016)
  assert.deepEqual(asked, [], 'and nothing once it is taken away')
}
console.log('elemental-combo-chains: all good')
