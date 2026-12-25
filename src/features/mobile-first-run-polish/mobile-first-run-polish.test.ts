// The first minutes without a browser: when the thumbs show and when they go, a base that opens
// again whatever closed it, and a whole first evening from empty storage: Base, Arena, Attack, Defend and back. What only
// a real page can say is lab/first-run.cjs's.
//   node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/mobile-first-run-polish/mobile-first-run-polish.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ArenaVisit } from '../../bases/arena-gate/index.ts'
import { FACTION_IDS, makeRng, toElement } from '../../bases/core/index.ts'
import { arenaFight, endArena, endSiege, fightSetup, siegeFight } from '../../bases/integration/stage2/fights.ts'
import { loadProfile, saveProfile } from '../../bases/integration/stage2/profile.ts'
import { pickAiBase } from '../../bases/matchmaking/queue/index.ts'
import type { ShardPurse } from '../../bases/progression/cosmetics/index.ts'
import { neighbours, normalizeSetup } from '../../game/modes.ts'
import { SceneWatch as DecorWatch } from '../base-customization-props/scene-watch.ts'
import { SceneWatch as WaterWatch } from '../elemental-shaders/scene-watch.ts'
import { FactionAtmosphere } from '../faction-atmosphere/runtime.ts'
import { openPage } from '../mobile-playtest-smoke/stand-in-page.ts'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'
import { HINT, ThumbHint, fieldOf, isDue, readSeen, type Field } from './rules.ts'
import { DrawHooks, answerLost } from './way-back.ts'

interface Fs { readFileSync(p: URL, as: 'utf8'): string; readdirSync(p: URL, o: { recursive: true }): string[] }
const node = (globalThis as unknown as { process: { getBuiltinModule(n: string): unknown } }).process
const fs = node.getBuiltinModule('node:fs') as Fs

// ---- when the thumbs show ----
{
  assert.deepEqual(['menu', 'city', 'base', 'visit', 'duel', 'siege', 'stand'].map(fieldOf), [null, 'base', null, null, 'fight', 'fight', 'fight'])
  const T = HINT.look
  const up = (f: Field): ThumbHint => {
    const h = new ThumbHint(f)
    for (let i = 0; i < 20 && h.phase !== 'up'; i++) h.step(T, true, false, 0, 0)
    assert.equal(h.phase, 'up')
    return h
  }
  for (const f of ['base', 'fight'] as const) {
    // moving with the thumb: fades, goes, is learned
    const h = up(f)
    let x = 0
    let looks = 0
    while (h.phase === 'up' && looks++ < 50) h.step(T, true, true, (x += 0.6), 0)
    assert.equal(h.phase, 'fading')
    assert.ok(h.learned && x < HINT.moved[f] + 1.3, `${f}: gone after ${x} m`)
    for (let i = 0; i < 4; i++) h.step(T, true, true, x, 0)
    assert.equal(h.phase, 'gone')
    assert.ok(!h.step(T, true, true, 90, 0), 'and nothing more happens')

    // carried there, or put there: not learned
    const c = up(f)
    for (let i = 1; i < 10; i++) c.step(T, true, false, i * 0.6, 0)
    c.step(T, true, true, 80, 0)
    assert.ok(c.phase === 'up' && !c.learned)
    // nobody touches anything: it goes by itself
    for (let t = 0; t < HINT.patience; t += T) c.step(T, true, false, 80, 0)
    assert.ok(c.phase === 'gone' && !c.learned)
  }
  // something lies over the field: it waits
  const w = new ThumbHint('base')
  for (let i = 0; i < 100; i++) w.step(T, false, true, i, 0)
  assert.equal(w.phase, 'waiting')
  // somebody who runs off at once never sees it
  const q = new ThumbHint('base')
  q.step(T, true, true, 0, 0)
  assert.ok(q.step(T, true, true, 2, 0) && q.phase === 'gone' && q.learned)

  assert.deepEqual(readSeen(null), { base: 0, fight: 0 })
  assert.deepEqual(readSeen('{"base":2,"fight":99}'), { base: 2, fight: HINT.showings })
  for (const broken of ['', '{', '7', '[]', '{"base":"x","fight":-3}']) assert.deepEqual(readSeen(broken), { base: 0, fight: 0 }, broken)
  assert.ok(isDue({ base: 2, fight: 3 }, 'base') && !isDue({ base: 2, fight: 3 }, 'fight'))
}

// ---- the base opens again, whatever closed it ----
{
  const proto = THREE.Scene.prototype as Partial<Pick<THREE.Scene, 'onBeforeRender' | 'onAfterRender'>>
  const home = { before: Object.getOwnPropertyDescriptor(proto, 'onBeforeRender'), after: Object.getOwnPropertyDescriptor(proto, 'onAfterRender') }
  const scene = new THREE.Scene()
  for (const name of ['outpost', 'city']) {
    const g = new THREE.Group()
    g.name = name
    scene.add(g)
  }
  const elsewhere = new THREE.Scene()
  const inBase = { domElement: { closest: () => ({}) }, shadowMap: { enabled: false } } as unknown as THREE.WebGLRenderer
  const outside = { domElement: { closest: () => null } } as unknown as THREE.WebGLRenderer
  type Args = Parameters<THREE.Scene['onBeforeRender']>
  const draw = (s: THREE.Scene, r: THREE.WebGLRenderer): void => {
    s.onBeforeRender(...([r, s, new THREE.Camera()] as unknown as Args))
    s.onAfterRender(...([r, s, new THREE.Camera()] as unknown as Args))
  }
  // How a visit ends: walked out; off the page under a building's screen (the owner of the first hook hears of it before
  // the others do); before its first picture. In every order, three visits long, with the cure and without.
  const ENDS = ['left', 'lost', 'unseen', 'unseen-lost'] as const
  type End = (typeof ENDS)[number]
  const evening = (ends: readonly End[], cured: boolean, calls: { n: number }): string | null => {
    const usual = (): void => void calls.n++
    proto.onBeforeRender = usual
    delete proto.onAfterRender
    const air = new FactionAtmosphere({ scene: elsewhere, renderer: inBase }, { owns: () => false, label: () => null, hour: () => null }, () => null)
    const decor = new DecorWatch()
    const water = new WaterWatch()
    const cure = new DrawHooks(proto)
    const frame = (inside: boolean): void => { if (cured && !inside) cure.outside() }
    try {
      frame(false)
      for (const end of ends) {
        // (the features hear of it in the order of their names)
        decor.reset()
        water.reset()
        air.enter(true)
        if (cured) cure.opened()
        for (let i = 0; i < 3; i++) {
          if (!decor.found) decor.start()
          if (!water.found) water.start()
          frame(true)
          draw(elsewhere, outside)
          if (!end.startsWith('unseen')) draw(scene, inBase)
        }
        if (!end.startsWith('unseen') && !(decor.found && water.found)) return 'the base was not found'
        if (end.endsWith('lost')) {
          air.enter(false)
          decor.reset()
          water.reset()
        } else {
          decor.reset()
          water.reset()
          air.enter(false)
        }
        frame(false)
        const n = calls.n
        draw(elsewhere, outside)
        if (cured && calls.n !== n + 1) return `outside, what was there before is called ${calls.n - n} times`
      }
      return null
    } catch (e) {
      return (e as Error).message
    } finally {
      air.dispose()
    }
  }
  let broke = 0
  for (const a of ENDS) for (const b of ENDS) for (const c of ENDS) {
    // (a last visit that goes well is what the player wants)
    const ends = [a, b, c, 'left'] as const
    assert.equal(evening(ends, true, { n: 0 }), null, ends.join(' > '))
    if (evening(ends, false, { n: 0 }) !== null) broke++
  }
  assert.ok(broke > 0, 'without it a second visit fails: if this no longer holds, way-back.ts can go')
  assert.equal(evening(['left', 'left', 'left'], false, { n: 0 }), null)

  // what somebody else puts up between two visits is theirs, and stays
  const cure = new DrawHooks(proto)
  const theirs = (): void => {}
  proto.onBeforeRender = theirs
  cure.outside()
  cure.opened()
  cure.outside()
  assert.equal(proto.onBeforeRender, theirs)
  for (const [k, d] of [['onBeforeRender', home.before], ['onAfterRender', home.after]] as const) {
    if (d) Object.defineProperty(proto, k, d)
    else delete proto[k]
  }

  // the gate's question, gone off the page with its base, is answered once; one that is still there is the player's
  let answered = 0
  const base = (isConnected: boolean, asks: boolean) => ({ isConnected, querySelector: () => (asks ? { click: () => void answered++ } : null) }) as unknown as HTMLElement
  assert.ok(!answerLost(null) && !answerLost(base(true, true)) && !answerLost(base(false, false)) && answered === 0)
  assert.ok(answerLost(base(false, true)) && answered === 1)
}

// ---- on the page and off it ----
{
  const page = openPage()
  const was = { elements: page.elements(), listeners: page.listeners(), timers: page.timers() }
  const coarse = globalThis as unknown as { matchMedia: (q: string) => { matches: boolean } }
  const { matchMedia } = coarse
  for (const phone of [true, false]) {
    coarse.matchMedia = (q) => ({ ...matchMedia?.(q), matches: phone && q.includes('coarse') })
    globalThis.localStorage?.removeItem(HINT.key)
    const at = { x: 0, z: 0 }
    const ctx = { mode: 'menu', phase: 'menu', paused: false, hud: page.hud, player: () => at, hook: () => null } as unknown as { mode: string; phase: string }
    const f = ctx as unknown as FeatureContext
    const off = plugin.mount!(f) as () => void
    const go = (mode: string): void => {
      ctx.mode = mode
      ctx.phase = mode === 'duel' ? 'play' : 'menu'
      plugin.onModeChange?.(f, mode)
      for (let i = 0; i < 90; i++) plugin.update?.(f, 1 / 60)
    }
    const quiet = page.listeners().length
    go('duel')
    assert.equal(page.elements().length > was.elements.length, phone, 'the thumbs are for a touch screen only')
    assert.equal(page.listeners().length > quiet, phone)
    assert.deepEqual(page.buttons(), [], 'not a button')
    go('menu')
    assert.deepEqual([page.elements(), page.listeners().length], [was.elements, quiet], 'gone with the match')
    go('city')
    off()
    assert.deepEqual([page.elements(), page.listeners(), page.timers()], [was.elements, was.listeners, was.timers])
  }
  coarse.matchMedia = matchMedia
  page.close()
}

// ---- a first evening, from an empty phone ----
{
  const T0 = 1_800_000_000_000
  for (const faction of FACTION_IDS) for (const luck of ['win', 'loss'] as const) {
    const shards: ShardPurse & { n: number } = { n: 0, shards() { return this.n }, change(by) { this.n += by; return this.n >= 0 } }
    const el = toElement(faction)
    let profile = loadProfile(T0)
    const kept = (step: string): void => {
      assert.ok(profile.wallet.gold >= 0 && Number.isFinite(profile.wallet.gold), `${faction} ${step}: ${profile.wallet.gold} gold`)
      saveProfile(profile)
    }
    const end = { outcome: luck, damage: 200, destroyed: luck === 'win' ? 1 : 0.2 }
    // the Arena, won or lost
    const visit = new ArenaVisit()
    visit.faction = faction
    assert.ok(visit.open())
    visit.mode = '1v1'
    const config = visit.launch()
    assert.ok(config, 'the Arena asks nothing of a new player')
    visit.finish(luck)
    assert.equal(visit.place, 'base')
    profile = endArena(profile, arenaFight(config!, makeRng(1)), end, T0 + 1, shards).profile
    kept('arena')
    // both ways through the War Gate, and once more
    for (const [i, side] of (['attacker', 'defender', 'attacker'] as const).entries()) {
      const f = siegeFight(profile, faction, side, pickAiBase(profile.rating.rating, i, faction))
      assert.ok(normalizeSetup(fightSetup(f, neighbours(el)), el), side)
      profile = endSiege(profile, f, end, T0 + 2 + i, shards, makeRng(i)).profile
      kept(side)
    }
    assert.ok(visit.open(), 'and the doors open again')
  }
}

// ---- nobody else's words in this folder ----
{
  const { BANNED } = (await import(new URL('../../../docs/elemental-bases/ip-audit/safe.mjs', import.meta.url).href)) as { BANNED: RegExp }
  const here = new URL('./', import.meta.url)
  for (const f of fs.readdirSync(here, { recursive: true })) if (/\.\w+$/.test(f)) {
    const m = BANNED.exec(`${f}\n${fs.readFileSync(new URL(f, here), 'utf8')}`)
    assert.ok(!m, `${f}: ${m?.[0]}`)
  }
}

console.log('first minutes ok: thumbs, way back, a first evening for four factions, won and lost')
