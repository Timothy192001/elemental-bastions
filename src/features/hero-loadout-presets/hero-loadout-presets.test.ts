// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-loadout-presets/hero-loadout-presets.test.ts
// What is stored and read, what putting one on changes, and whose aura is shown when. The screens are lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { PLAIN_OUTFIT, PRESETS, loadOutfit, saveOutfit } from '../../bases/city-expansion/hero-outfit-wardrobe/index.ts'
import { activeBase, changeBaseSlots, createBase, duplicateBase, exportCity, importBase, loadBaseSlots, useBase } from '../../bases/city-expansion/base-save-slots/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { PROFILE_KEY } from '../../bases/integration/stage2/profile.ts'
import { heroEdge, loadoutOf } from '../../bases/integration/stage2/rules.ts'
import { BaseHero, heroLook } from '../../bases/hero/index.ts'
import type { FeatureContext } from '../types.ts'
import { HeroAura } from './aura.ts'
import { HeroAuras, PAUSE } from './hero-auras.ts'
import plugin, { createLoadoutFeature } from './register.ts'
import { AURA_IDS, AURA_NAMES, PLACES, isWeapon, isWorn, nameOf, putPlace, readFaction, withFaction, type AuraId, type Loadout } from './rules.ts'
import { LOADOUT_KEY, changeLoadouts, loadLoadouts } from './store.ts'
import { gauntletsOf, weaponOf, wear, wornNow } from './wear.ts'

const kept = new Map<string, string>()
let full = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('full')
      kept.set(k, v)
    },
  },
})
const settled = (): Promise<void> => new Promise((go) => setTimeout(go, 0))

// ---- rules ----
const maul = 'stone-hero-weapon'
const pike = 'stone-hero-weapon-2'
const watch: Loadout = { outfit: { ...PRESETS.stone[2].outfit }, aura: 'ring', weapon: pike }
assert.ok(isWeapon('stone', maul) && isWeapon('stone', pike))
for (const id of ['tide-hero-weapon', 'stone-gadget-ward', 'x', null, 3]) assert.ok(!isWeapon('stone', id), String(id))
for (const junk of [null, 7, 'x', [], { stone: 3 }, { stone: { places: 'all', aura: 'gold' } }]) {
  assert.deepEqual(readFaction('stone', junk), { aura: 'none', places: [null, null, null] })
}
const forged = readFaction('stone', { stone: { aura: 'mantle', extra: 1, places: [{ outfit: { fabric: 'gold', sash: 'fern' }, aura: 'huge', weapon: 'tide-hero-weapon', power: 9 }, 5, watch, watch, watch] } })
assert.equal(forged.places.length, PLACES)
assert.deepEqual(forged.places[0], { outfit: { ...PLAIN_OUTFIT, sash: 'fern' }, aura: 'none', weapon: null }, 'only what the game knows')
assert.equal(forged.places[1], null)
assert.deepEqual(forged.places[2], watch)
const both = withFaction(withFaction(null, 'stone', (s) => putPlace(s, 1, watch)), 'tide', (s) => ({ ...s, aura: 'drift' }))
assert.deepEqual(both.stone?.places, [null, watch, null])
assert.equal(both.tide?.aura, 'drift', 'each faction has its own')
assert.ok(isWorn(watch, { ...watch }))
assert.ok(isWorn({ ...watch, weapon: null }, watch), 'no weapon was carried: any will do')
for (const other of [{ aura: 'none' as const }, { weapon: maul }, { outfit: { ...PLAIN_OUTFIT } }]) assert.ok(!isWorn(watch, { ...watch, ...other }))
assert.equal(nameOf('stone', watch), PRESETS.stone[2].name)
assert.equal(nameOf('stone', { ...watch, outfit: { ...watch.outfit, sash: 'dusk' } }), 'Own mix')
const names = FACTION_IDS.flatMap((f) => AURA_IDS.slice(1).map((a) => AURA_NAMES[f][a]))
assert.equal(new Set(names).size, 12, 'every aura has a name of its own')

// ---- kept with the save slot ----
const first = loadLoadouts('stone')
assert.deepEqual(first.places, [null, null, null])
assert.equal(kept.size, 0, 'reading writes nothing')
assert.equal(changeLoadouts(first.slot, 'stone', (s) => putPlace({ ...s, aura: 'drift' }, 0, watch)), null)
assert.deepEqual(loadLoadouts('stone').places[0], watch)
assert.ok(changeBaseSlots((s) => createBase(s, 'gale')).ok)
const second = loadBaseSlots().bases[1].id
assert.ok(changeBaseSlots((s) => useBase(s, second)).ok)
assert.deepEqual(loadLoadouts('stone').places, [null, null, null], 'another slot has its own')
assert.equal(loadLoadouts('stone').aura, 'none')
assert.equal(changeLoadouts(first.slot, 'stone', (s) => putPlace(s, 2, watch)), null, 'the slot that was meant, not the one in use')
assert.deepEqual(loadLoadouts('stone').places, [null, null, null])
assert.ok(changeBaseSlots((s) => useBase(s, first.slot)).ok)
assert.deepEqual(loadLoadouts('stone').places, [watch, null, watch])
assert.ok(changeBaseSlots((s) => duplicateBase(s, first.slot)).ok)
assert.ok(changeBaseSlots((s) => importBase(s, exportCity(activeBase(s).city, activeBase(s).extras))).ok, 'and through a shared code')
for (const b of loadBaseSlots().bases.slice(2)) assert.deepEqual(readFaction('stone', b.extras[LOADOUT_KEY]).places, [watch, null, watch])
assert.ok(changeLoadouts('base-99', 'stone', (s) => s), 'a base that is gone')
full = true
assert.ok(changeLoadouts(first.slot, 'stone', (s) => putPlace(s, 0, null)), 'a full device says so')
full = false
assert.deepEqual(loadLoadouts('stone').places[0], watch)

// ---- put on ----
const own = (weapon2: number): void => void kept.set(PROFILE_KEY, JSON.stringify({
  version: 1, wallet: { gold: 77, essence: 7 }, items: { [maul]: { tier: 3, design: 'even' }, 'stone-hero-bracers': { tier: 2, design: 'even' } },
  gear: weapon2 ? { [pike]: weapon2 } : {}, loadouts: { stone: { weapon: maul, gadget1: null, gadget2: null, armor: null } },
}))
own(4)
const before = stage2.load()
assert.equal(weaponOf(before, 'stone', pike)?.tier, 4)
assert.equal(gauntletsOf(before, 'stone').tier, 2)
assert.equal(gauntletsOf(before, 'tide').tier, 0)
assert.equal(wear(first.slot, 'stone', watch, null), null)
assert.deepEqual(wornNow('stone', loadLoadouts('stone').aura), watch, 'all of it is on')
const after = stage2.load()
assert.equal(loadoutOf(after, 'stone').weapon, pike)
assert.deepEqual([after.items, after.gear, after.wallet.gold], [before.items, before.gear, before.wallet.gold], 'no tier and no gold moved')
assert.notEqual(JSON.stringify(heroEdge(after, 'stone')), JSON.stringify(heroEdge(before, 'stone')), 'the next fight from the base has the other weapon')
assert.deepEqual(loadOutfit('tide'), PLAIN_OUTFIT, 'the other factions as they were')
own(0)
saveOutfit('stone', { ...PLAIN_OUTFIT })
assert.match(wear(first.slot, 'stone', watch, null) ?? '', /not made yet/)
assert.equal(loadoutOf(stage2.load(), 'stone').weapon, maul, 'and the one that is made stays')
assert.deepEqual(loadOutfit('stone'), watch.outfit)
assert.equal(wear(first.slot, 'stone', { ...watch, weapon: null }, null), null)
assert.equal(loadoutOf(stage2.load(), 'stone').weapon, maul, 'none saved: what is carried stays')

// ---- the look ----
const look = new HeroAura('flame')
const [ring, motes] = look.group.children
const run = (s: number, seen = true): void => { for (let t = 0; t < s; t += 0.05) look.update(0.05, seen) }
run(1)
assert.equal(look.group.visible, false, 'none: nothing is drawn')
look.wear('ring', false, false)
run(1)
assert.deepEqual([look.group.visible, ring.visible, motes.visible], [true, true, false])
look.wear('mantle', true, true)
run(1.5)
assert.deepEqual([look.group.visible, ring.visible, motes.visible], [true, true, true])
assert.ok((motes as THREE.Points).geometry.drawRange.count < 40, 'fewer on a slow phone')
run(0.1, false)
assert.equal(look.group.visible, false, 'nobody to be seen, no aura')
look.wear('none', false, false)
run(1)
assert.equal(look.group.visible, false)
look.dispose()

// ---- whose, and when ----
const city = new THREE.Scene()
city.add(Object.assign(new THREE.Group(), { name: 'outpost' }))
const room = new THREE.Scene()
let worn: AuraId = 'ring'
let reads = 0
let open = false
const auras = new HeroAuras({ aura: () => (reads++, worn), low: () => false, calm: () => false, room: () => open })
const figure = (scene: THREE.Scene): { root: THREE.Group; look: { faction: FactionId } } => {
  const root = new THREE.Group()
  scene.add(root)
  return { root, look: { faction: 'gale' } }
}
const walker = figure(city)
const other = figure(room)
auras.meet(other, 0.016)
assert.equal(auras.count, 0, 'some other room')
for (let i = 0; i < 60; i++) {
  auras.tick(0.016)
  walker.root.position.x = i
  auras.meet(walker, 0.016)
}
assert.equal(reads, 1, 'the save is not read each frame')
const shown = city.getObjectByName('hero_aura')!
assert.ok(shown.visible)
assert.equal(shown.position.x, 59, 'goes where the hero goes')
auras.changed()
auras.meet(walker, 0.016)
auras.tick(PAUSE * 2)
auras.meet(walker, 0.016)
assert.equal(reads, 3, 'after a change, and after a pause')
open = true
auras.meet(other, 0.016)
assert.equal(auras.count, 2, 'the Wardrobe\'s own room')
auras.leave(walker)
assert.equal(city.getObjectByName('hero_aura'), undefined)
auras.dispose()
assert.equal(auras.count, 0)

// ---- the plugin ----
assert.equal(plugin.id, 'hero-loadout-presets')
const listening = new Set<unknown>()
Object.assign(globalThis, { addEventListener: (_: string, l: unknown) => listening.add(l), removeEventListener: (_: string, l: unknown) => listening.delete(l) })
const calls: string[] = []
const ownUpdate = (BaseHero.prototype.update = () => void calls.push('posed'))
const ownDispose = (BaseHero.prototype.dispose = () => void calls.push('gone'))
let mode = 'menu'
const ctx = { get mode() { return mode } } as FeatureContext
let loads = 0
let broken = false
class Fake {
  auras = { meet: () => { if (broken) throw new Error('no picture'); calls.push('aura') }, leave: () => calls.push('leave') }
  frame(): void { calls.push('frame') }
  key(): void {}
  dispose(): void { calls.push('off') }
}
const feature = createLoadoutFeature(async () => {
  if (++loads === 1) throw new Error('offline')
  return { Loadouts: Fake } as never
})
const did = (): string => calls.splice(0).join()
const off = feature.mount!(ctx) as () => void
const hero = Object.assign(Object.create(BaseHero.prototype), { root: new THREE.Group(), look: heroLook('stone') }) as BaseHero
feature.onModeChange!(ctx, 'menu')
assert.equal(loads, 0, 'nothing is fetched for the menu')
const warn = console.warn
console.warn = () => {}
feature.onModeChange!(ctx, 'city')
await settled()
assert.equal(feature.live, null)
feature.onModeChange!(ctx, 'base')
await settled()
assert.ok(feature.live && loads === 2, 'asked for again')
hero.update(0.016)
assert.equal(did(), 'posed', 'only in the city')
mode = 'city'
hero.update(0.016)
assert.equal(did(), 'aura,posed')
broken = true
hero.update(0.016)
broken = false
hero.update(0.016)
assert.equal(did(), 'posed,posed', 'a hero whose aura fails walks on without')
console.warn = warn
feature.update!(ctx, 0.016)
hero.dispose()
assert.equal(did(), 'frame,leave,gone')
off()
assert.equal(did(), 'off')
assert.ok(BaseHero.prototype.update === ownUpdate && BaseHero.prototype.dispose === ownDispose && !listening.size, 'as it was')

console.log('hero-loadout-presets: all checks passed')
