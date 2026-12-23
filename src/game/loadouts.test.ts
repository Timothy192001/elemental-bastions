import assert from 'node:assert/strict'
import { BEND_KITS, type BendMoveId } from './bending-moves.ts'
import { KIT_IDS, LOADOUT, addPage, defaultPages, getPages, loadoutVersion, normalizeLoadouts, normalizePages, pageMoves, placeMove, removePage, resetPages, setPages, shiftPage, turnPage, unplaced, type MovePages } from './loadouts.ts'

let passed = 0
function test(name: string, fn: () => void): void {
  fn()
  passed++
  console.log(`ok ${name}`)
}
const sound = (kit: (typeof KIT_IDS)[number], pages: MovePages): void => {
  assert.ok(pages.length >= 1 && pages.length <= LOADOUT.maxPages)
  for (const p of pages) {
    assert.equal(p.length, LOADOUT.size)
    assert.equal(new Set(p).size, LOADOUT.size, `${kit}: ${p.join()} has a move twice`)
    for (const id of p) assert.ok(pageMoves(kit).includes(id), `${kit}: ${id}`)
  }
}

test('the pages a new player gets: five different moves each, of their own element, every move somewhere, the favourites first', () => {
  for (const kit of KIT_IDS) {
    const pages = defaultPages(kit)
    sound(kit, pages)
    assert.deepEqual(unplaced(kit, pages), [], kit)
    assert.ok(pages[0].includes(BEND_KITS[kit].shot), `${kit}: the plain shot is on the first page`)
    assert.ok(!pageMoves(kit).includes('dodge'), 'the Dodge has its own button')
    assert.deepEqual(normalizePages(kit, pages), pages)
  }
  defaultPages('earth')[0][0] = 'stone-kick'
  assert.equal(defaultPages('earth')[0][0], 'slab-shot', 'a copy each time')
})

test('whatever is in storage, the pages come out sound', () => {
  for (const raw of [null, 7, 'x', [], {}, { earth: 3 }, { earth: [[]] }, { earth: [null, 'a'] }]) for (const kit of KIT_IDS) assert.deepEqual(normalizeLoadouts(raw)[kit], defaultPages(kit))
  const mixed = normalizePages('fire', [['fire-ball', 'fire-ball', 'slab-shot', 'dodge', 4, 'fire-axe'], ['nothing'], ['fire-whip', 'fire-spin', 'fire-arc', 'fire-chain', 'fire-dash', 'fire-axe']])
  sound('fire', mixed)
  assert.equal(mixed.length, 2)
  assert.deepEqual(mixed[0].slice(0, 2), ['fire-ball', 'fire-axe'])
  assert.deepEqual(mixed[1], ['fire-whip', 'fire-spin', 'fire-arc', 'fire-chain', 'fire-dash'])
  const many = Array.from({ length: 20 }, () => defaultPages('air')[0])
  assert.equal(normalizePages('air', many).length, LOADOUT.maxPages)
})

test('a move put on a button that the page already has elsewhere changes places with it', () => {
  const start = defaultPages('earth')
  const swapped = placeMove(start, 0, 0, 'seismic-slam')
  assert.deepEqual(swapped[0], ['seismic-slam', 'stone-wall', 'splitstone', 'mountain-spikes', 'slab-shot'])
  assert.deepEqual(start, defaultPages('earth'), 'the old pages stay as they were')
  const put = placeMove(start, 0, 2, 'stone-kick')
  assert.equal(put[0][2], 'stone-kick')
  assert.ok(!put[0].includes('splitstone'))
  sound('earth', swapped)
  sound('earth', put)
  assert.deepEqual(placeMove(start, 9, 0, 'stone-kick'), start)
  assert.deepEqual(placeMove(start, 0, 5, 'stone-kick'), start)
})

test('pages come, go and change places; one always stays', () => {
  for (const kit of KIT_IDS) {
    let p = [defaultPages(kit)[0]]
    const left = unplaced(kit, p)
    p = addPage(kit, p)
    sound(kit, p)
    assert.deepEqual(p[1].slice(0, Math.min(5, left.length)), left.slice(0, 5), 'a new page takes what is on none')
    while (p.length < LOADOUT.maxPages) p = addPage(kit, p)
    assert.equal(addPage(kit, p), p)
    sound(kit, p)
    while (p.length > 1) p = removePage(p, 0)
    assert.equal(removePage(p, 0), p)
  }
  const [a, b] = defaultPages('water')
  assert.deepEqual(shiftPage([a, b], 1, -1), [b, a])
  assert.deepEqual(shiftPage([a, b], 1, 1), [a, b])
  assert.deepEqual(shiftPage([a, b], 0, -1), [a, b])
})

test('Switch Set goes round, both ways', () => {
  const seen: number[] = []
  let at = 0
  for (let i = 0; i < 4; i++) seen.push((at = turnPage(at, 3)))
  assert.deepEqual(seen, [1, 2, 0, 1])
  assert.equal(turnPage(0, 3, -1), 2)
  assert.equal(turnPage(0, 1), 0)
})

test('set, get and Reset to Default (no storage here: they hold until the page is closed)', () => {
  const v = loadoutVersion()
  const mine: MovePages = [['stone-kick', 'slab-shot', 'splitstone', 'stone-wall', 'earth-block'] as BendMoveId[]]
  setPages('earth', mine)
  assert.deepEqual(getPages('earth'), mine)
  assert.deepEqual(getPages('air'), defaultPages('air'))
  assert.ok(loadoutVersion() > v)
  resetPages('earth')
  assert.deepEqual(getPages('earth'), defaultPages('earth'))
})

console.log(`loadouts: ${passed} passed`)
