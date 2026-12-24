import assert from 'node:assert/strict'
import { FACTION_IDS, makeRng } from '../../core/index.ts'
import {
  BaseBlueprintCodec, BLUEPRINT, BLUEPRINT_KINDS, BLUEPRINT_SLOTS, BLUEPRINT_STORE_KEY,
  cloneLayoutToFaction, decodeBlueprint, encodeBlueprint, fitBlueprint, tidyBlueprintName,
  type Blueprint, type BlueprintKind, type BlueprintLayout, type BlueprintPiece, type BlueprintStorage,
} from './index.ts'

type Loose = [kind: BlueprintKind, x: number, z: number, turn?: number, level?: number]

function city(list: Loose[], more: Partial<BlueprintLayout> = {}): BlueprintLayout {
  const pieces = list.map(([kind, x, z, turn = 0, level = 1], i): BlueprintPiece => ({ id: i + 1, kind, x, z, turn: turn as 0, level }))
  return { faction: 'stone', seed: 7, plotLevel: 0, pieces, nextId: pieces.length + 1, ...more }
}

/** A walled town: rows of wall laid three sides at a time, then the rest. */
function fortress(): BlueprintLayout {
  const list: Loose[] = [['watchtower', -12, -12], ['watchtower', 10, -12], ['watchtower', -12, 10], ['watchtower', 10, 10], ['gatehouse', -4, 10]]
  for (let i = -10; i < 10; i += 2) list.push(['wall', i, -12, 2], ['wall', -12, i, 3], ['wall', 11, i, 1])
  for (const x of [-10, -8, -6, 4, 6, 8]) list.push(['wall', x, 11])
  list.push(['keep', -3, -10, 0, 3], ['workshop', 6, -2, 3], ['training-yard', -10, -3, 1, 2], ['fountain', 3, -3])
  list.push(['house', -6, 4, 1], ['house', -10, 5, 1], ['house', 7, 5, 3, 5], ['stall', 3, 2, 3], ['lantern', -2, 4], ['garden', 8, -5])
  return city(list)
}

/** The answer, which must be a good one. */
function good<R extends { ok: boolean }>(r: R): Extract<R, { ok: true }> {
  assert.ok(r.ok, JSON.stringify(r))
  return r as Extract<R, { ok: true }>
}

const decoded = (code: string): Blueprint => good(decodeBlueprint(code)).blueprint

// ---- codes ----
{
  const layout = fortress()
  const code = encodeBlueprint({ name: 'Fortress Layout', layout })
  assert.match(code, /^EBB1-[A-Za-z0-9_-]+$/)
  assert.deepEqual(decoded(code), { name: 'Fortress Layout', layout })
  assert.ok(code.length < 200, `${layout.pieces.length} pieces in ${code.length} letters`)
  assert.equal(encodeBlueprint(decoded(code)), code, 'one design, one code')

  // As people paste it.
  assert.ok(decodeBlueprint(`Try my city: ${code} have fun!`).ok)
  assert.ok(decodeBlueprint(`${code.slice(0, 40)}\n  ${code.slice(40)}\n`).ok)

  // Any one wrong letter, any cut: never a different city.
  for (let i = 5; i < code.length; i++) {
    const wrong = code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1)
    assert.deepEqual(decodeBlueprint(wrong), { ok: false, reason: 'damaged' }, `letter ${i}`)
    assert.equal(decodeBlueprint(code.slice(0, i)).ok, false, `cut at ${i}`)
  }
  assert.deepEqual(decodeBlueprint(`${code}A`), { ok: false, reason: 'damaged' })
  assert.deepEqual(decodeBlueprint(code.replace('EBB1', 'EBB2')), { ok: false, reason: 'newer' })
  for (const s of ['', 'hello', 'EBW1-abc', 'x'.repeat(100000)]) assert.deepEqual(decodeBlueprint(s), { ok: false, reason: 'not-a-code' })

  // Codes already shared must go on opening: if this fails, raise CODE_VERSION and keep reading the old ones.
  const small = city([['keep', -3, -10, 0, 4], ['house', 4, 4, 1], ['house', 8, 4, 1], ['lantern', -2, 6]], { faction: 'tide', seed: 1234 })
  const known = 'EBB1-xuOmxLpBSo5MLIykCG0ujyCIAR1ZBIySPokTRemA'
  assert.equal(encodeBlueprint({ name: 'Trade City', layout: small }), known)
  assert.deepEqual(decoded(known).layout, small)
}

// ---- thousands of random cities ----
{
  const rnd = makeRng(99)
  const int = (lo: number, hi: number): number => lo + Math.floor(rnd() * (hi - lo + 1))
  for (let n = 0; n < 1500; n++) {
    const plotLevel = int(0, 3)
    const half = BLUEPRINT.plotHalf[plotLevel]
    let id = 0
    const pieces = Array.from({ length: n === 0 ? 240 : int(0, 40) }, (): BlueprintPiece => ({
      id: (id += rnd() < 0.8 ? 1 : int(1, 100000)),
      kind: BLUEPRINT_KINDS[int(0, BLUEPRINT_KINDS.length - 1)],
      x: int(-half, half - 1), z: int(-half, half - 1), turn: int(0, 3) as 0, level: int(1, 5),
    }))
    const layout: BlueprintLayout = { faction: FACTION_IDS[int(0, 3)], seed: Math.floor(rnd() * 2 ** 32), plotLevel, pieces, nextId: id + 1 }
    const code = encodeBlueprint({ name: 'R', layout })
    assert.deepEqual(decoded(code).layout, layout)
    if (n === 0) assert.ok(code.length < 1300, `the fullest, untidiest city: ${code.length}`)
  }
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  for (let n = 0; n < 3000; n++) {
    const junk = Array.from({ length: int(1, 60) }, () => letters[int(0, 63)]).join('')
    assert.equal(decodeBlueprint(`EBB1-${junk}`).ok, false)
  }
}

// ---- what is not a blueprint ----
{
  const bad = (l: BlueprintLayout): void => { assert.throws(() => encodeBlueprint({ name: 'x', layout: l }), 'refused') }
  bad(city([['house', 12, 0]]))
  bad(city([['house', 0, 0, 4]]))
  bad(city([['house', 0, 0, 0, 6]]))
  bad(city([['house', 0.5, 0]]))
  bad(city([['toString' as BlueprintKind, 0, 0]]))
  bad(city([], { seed: -1 }))
  bad(city([], { plotLevel: 4 }))
  bad(city(Array.from({ length: 241 }, (): Loose => ['wall', 0, 0])))
  const twins = city([['house', 0, 0], ['house', 4, 0]])
  bad({ ...twins, pieces: twins.pieces.map((p) => ({ ...p, id: 1 })) })
}

// ---- names ----
{
  assert.equal(tidyBlueprintName('  Trade\n\u202e City\u0000 '), 'Trade City')
  assert.equal(tidyBlueprintName(' \n'), BLUEPRINT.defaultName)
  const long = '城'.repeat(50)
  assert.equal(decoded(encodeBlueprint({ name: long, layout: city([]) })).name, '城'.repeat(BLUEPRINT.nameLength))
}

// ---- another faction ----
{
  const stone = fortress()
  const seeds = new Set<number>()
  for (const f of FACTION_IDS) {
    const copy = cloneLayoutToFaction(stone, f)
    assert.equal(copy.faction, f)
    assert.deepEqual(copy.pieces, stone.pieces, 'nothing moves')
    assert.deepEqual(cloneLayoutToFaction(stone, f), copy, 'the same every time')
    assert.deepEqual(cloneLayoutToFaction(copy, 'stone'), stone, 'there and back')
    seeds.add(copy.seed)
  }
  assert.equal(seeds.size, 4, 'each faction varies the shapes in its own way')
  assert.equal(cloneLayoutToFaction(stone, 'stone', 42).seed, 42)
  assert.notEqual(cloneLayoutToFaction(stone, 'tide').pieces[0], stone.pieces[0], 'a copy, not the same pieces')
}

// ---- rebuilding a base after a design ----
{
  const base = city([['keep', -3, -10, 0, 3], ['house', 4, 4, 0, 5], ['house', 8, 4], ['stall', 4, 0], ['wall', 0, -12]], { plotLevel: 2, faction: 'gale' })
  const owned: BlueprintLayout = { ...base, pieces: base.pieces.map((p) => (p.kind === 'keep' ? { ...p, gift: true as const } : p)) }

  const again = fitBlueprint(owned, decoded(encodeBlueprint({ name: 'Mine', layout: owned })).layout)
  assert.deepEqual([again.added, again.upgraded, again.removed], [[], [], []], 'its own design costs nothing')
  assert.deepEqual(again.layout, owned, 'and changes nothing: what came free is still marked so')

  const design = city([['house', -8, 0, 1, 2], ['house', 4, 4, 0, 1], ['house', 8, 8], ['keep', -3, -10, 0, 4]], { faction: 'flame' })
  const fit = fitBlueprint(owned, design)
  assert.equal(fit.layout.faction, 'gale', 'a base keeps its faction')
  assert.deepEqual(fit.plot, { from: 2, to: 2 }, 'and its land')
  assert.deepEqual(fit.added, [{ kind: 'house', level: 1 }])
  assert.deepEqual(fit.upgraded, [{ kind: 'keep', from: 3, to: 4 }])
  assert.deepEqual(fit.removed.map((p) => p.kind), ['stall', 'wall'])
  assert.deepEqual(fit.layout.pieces.map((p) => p.level), [5, 1, 1, 4], 'the level 5 house is kept')
  assert.equal(fit.layout.pieces[3].gift, true)
  assert.equal(fit.layout.pieces.filter((p) => p.gift).length, 1)
}
{
  const code = encodeBlueprint({ name: 'G', layout: { ...city([]), pieces: [{ id: 1, kind: 'keep', x: 0, z: 0, turn: 0, level: 1, gift: true }] } })
  assert.equal('gift' in decoded(code).layout.pieces[0], false, 'a code gives nobody free pieces')
}

// ---- the shelf ----
function device(): BlueprintStorage & { held: Map<string, string>; full: boolean } {
  const held = new Map<string, string>()
  return {
    held, full: false,
    getItem: (k) => held.get(k) ?? null,
    setItem(k, v) {
      if (this.full) throw new Error('quota')
      held.set(k, v)
    },
  }
}
{
  const storage = device()
  const codec = new BaseBlueprintCodec({ storage })
  assert.deepEqual(codec.list(), [])
  const a = good(codec.save('Fortress Layout', fortress()))
  const b = good(codec.save('Trade City', city([['stall', 2, 2]])))
  const names = (): string[] => codec.list().map((s) => s.name)
  assert.deepEqual(names(), ['Fortress Layout', 'Trade City'])
  assert.deepEqual(new BaseBlueprintCodec({ storage }).get(a.saved.id)?.layout, fortress(), 'still there next time')

  const tide = good(codec.duplicate(a.saved.id, { faction: 'tide' }))
  assert.equal(tide.saved.name, 'Fortress Layout (Tide)')
  assert.equal(tide.saved.layout.faction, 'tide')
  const next = (id: number, faction?: 'gale' | 'tide'): string => good(codec.duplicate(id, { faction })).saved.name
  assert.equal(next(a.saved.id, 'tide'), 'Fortress Layout (Tide) 2')
  assert.equal(next(tide.saved.id, 'gale'), 'Fortress Layout (Gale)')
  assert.equal(next(tide.saved.id), 'Fortress Layout (Tide) 3')
  assert.equal(next(b.saved.id), 'Trade City 2')
  const nine = good(codec.save('District 9', city([])))
  assert.equal(next(nine.saved.id), 'District 10')
  assert.equal(next(nine.saved.id, 'gale'), 'District 9 (Gale)')

  // Another player.
  const code = codec.exportCode(b.saved.id) ?? ''
  const other = new BaseBlueprintCodec({ storage: null, problems: (l) => l.pieces.filter((p) => p.kind === 'wall') })
  const got = good(other.importCode(code, 'flame'))
  assert.equal(got.saved.name, 'Trade City')
  assert.equal(got.saved.layout.faction, 'flame')
  assert.equal(got.dropped, 0)
  const walled = good(other.importCode(encodeBlueprint({ name: 'W', layout: fortress() })))
  assert.equal(walled.dropped, 36, 'pieces the rules refuse are left out and counted')
  assert.equal(walled.saved.layout.pieces.some((p) => p.kind === 'wall'), false)
  assert.deepEqual(other.importCode('nonsense'), { ok: false, reason: 'not-a-code' })

  // Changing, renaming, removing.
  assert.ok(codec.rename(b.saved.id, 'Harbour').ok)
  assert.equal(codec.get(b.saved.id)?.name, 'Harbour')
  assert.ok(codec.save('Harbour', city([['hall', 2, 2]]), b.saved.id).ok)
  assert.equal(codec.get(b.saved.id)?.layout.pieces[0].kind, 'hall')
  assert.equal(codec.remove(b.saved.id), true)
  assert.equal(codec.remove(b.saved.id), false)
  assert.equal(codec.exportCode(b.saved.id), null)
  assert.deepEqual(codec.duplicate(b.saved.id), { ok: false, reason: 'missing' })

  while (codec.list().length < BLUEPRINT_SLOTS) assert.ok(codec.save('Fill', city([])).ok)
  assert.deepEqual(codec.save('One more', city([])), { ok: false, reason: 'full' })
  assert.ok(codec.rename(a.saved.id, 'Old Fort').ok, 'a full shelf can still be changed')

  // A device that will not store: said so, and nothing is lost.
  const before = storage.held.get(BLUEPRINT_STORE_KEY)
  storage.full = true
  assert.deepEqual(codec.rename(a.saved.id, 'Lost'), { ok: false, reason: 'storage' })
  assert.equal(storage.held.get(BLUEPRINT_STORE_KEY), before)
  assert.equal(codec.get(a.saved.id)?.name, 'Old Fort')
  codec.dispose()
  assert.equal(codec.get(a.saved.id)?.name, 'Old Fort')
}
{
  // Written by a later version, whole or in part: never overwritten.
  const storage = device()
  storage.held.set(BLUEPRINT_STORE_KEY, '{"v":2,"designs":[]}')
  const codec = new BaseBlueprintCodec({ storage })
  assert.deepEqual(codec.save('x', city([])), { ok: false, reason: 'storage' })
  assert.equal(storage.held.get(BLUEPRINT_STORE_KEY), '{"v":2,"designs":[]}')
  storage.held.set(BLUEPRINT_STORE_KEY, '{"v":1,"next":1,"slots":[{"id":4,"code":"EBB9-later"},null,{"id":"x"}]}')
  const kept = good(codec.save('x', city([])))
  assert.equal(kept.saved.id, 5)
  assert.deepEqual(codec.list().map((s) => s.id), [5])
  assert.ok(storage.held.get(BLUEPRINT_STORE_KEY)?.includes('EBB9-later'))
}

console.log('base blueprints: ok')
