// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-qa-harness/city-qa.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  cityFingerprint, factionKitSource, formatCityQaReport, growingCitySource, QA_BUDGETS, runCityQaChecks,
  type CityQaMount, type CityQaRequest, type CityQaSource, type CityQaStage, type PictureStats,
} from './index.ts'
import { colorGap, percentile, readPicture } from './pixels.ts'
import { cityBounds, cityViews } from './stage.ts'

// ---------- pictures ----------
const W = 32
const H = 16
const fill = (at: (x: number, y: number) => number[]): Uint8Array => {
  const d = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set([...at(x, y), 255], (y * W + x) * 4)
  return d
}
const sky = fill(() => [100, 120, 140])
assert.equal(readPicture(sky, sky, W, H).coverage, 0)
{
  const plain = readPicture(fill((x) => (x < 16 ? [200, 60, 40] : [100, 120, 140])), sky, W, H)
  assert.equal(plain.coverage, 0.5)
  assert.equal(plain.flat, 1)
  assert.equal(plain.detail, 0)
  assert.deepEqual(plain.color, [200, 60, 40])
  const rough = readPicture(fill((x, y) => ((x + y) % 2 ? [90, 70, 50] : [60, 40, 20])), sky, W, H)
  assert.equal(rough.flat, 0)
  assert.ok(Math.abs(rough.detail - 30) < 0.01)
  const burnt = readPicture(fill((x) => (x < 8 ? [255, 255, 255] : x < 16 ? [0, 0, 0] : [30, 30, 30])), sky, W, H)
  assert.equal(burnt.white, 0.25)
  assert.equal(burnt.black, 0.25)
}
assert.equal(percentile([], 0.95), 0)
assert.equal(percentile([5, 1, 3], 0.5), 3)
assert.equal(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 0.95), 95)
assert.equal(colorGap([0, 0, 0], [3, 4, 0]), 5)

// ---------- cities of boxes ----------
const TINT = { stone: 40, flame: 80, gale: 200, tide: 140 } as const
let alive = 0
interface Faults { slow?: boolean; heavy?: boolean; plain?: boolean; same?: boolean; still?: boolean; leak?: boolean; random?: boolean; stuck?: boolean }
function boxes(faults: Faults = {}, missing: string[] = []): CityQaSource {
  let made = 0
  return {
    id: 'boxes',
    mount(q: CityQaRequest): CityQaMount | null {
      if (missing.includes(q.faction)) return null
      made++
      alive++
      const root = new THREE.Group()
      const n = faults.still ? 4 : q.tier * 4
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(4, 6, 4), new THREE.MeshBasicMaterial(), n)
      const shift = faults.stuck ? 0 : faults.random ? made : q.seed
      for (let i = 0; i < n; i++) mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 9 + shift * 0.1, 3, i * 5))
      mesh.castShadow = true
      root.add(mesh)
      root.userData.ask = { ...q, n }
      return { root, dispose: () => { mesh.dispose(); alive-- } }
    },
  }
}
function fakeStage(faults: Faults = {}, software = false): CityQaStage & { disposed: number; viewports: string[] } {
  let on: CityQaMount | null = null
  let shown = 0
  return {
    gpu: { name: software ? 'SwiftShader | test' : 'A real card', software },
    disposed: 0,
    viewports: [],
    setViewport(v) { this.viewports.push(v.id) },
    show(m) { assert.equal(on, null, 'the last city was taken down first'); on = m; shown++ },
    span: () => cityBounds((on as CityQaMount).root).getSize(new THREE.Vector3()).x,
    shoot(view) {
      const q = (on as CityQaMount).root.userData.ask as CityQaRequest & { n: number }
      const c = faults.same ? 90 : TINT[q.faction]
      const picture: PictureStats = { coverage: 0.4, detail: faults.plain ? 0.1 : 6, flat: faults.plain ? 0.9 : 0.05, white: 0, black: 0, color: [c, c, c] }
      return { view, drawCalls: faults.heavy && view === 'street' ? 5000 : 40, triangles: q.n * 1000, picture }
    },
    time: (frames) => Array.from({ length: frames }, () => (faults.slow ? 40 : 9)),
    clear() { on = null },
    memory: () => ({ geometries: faults.leak ? shown : 3, textures: 2 }),
    errors: () => [],
    dispose() { this.disposed++ },
  }
}

{
  const stage = fakeStage()
  const seen: string[] = []
  const r = await runCityQaChecks({ sources: [boxes()], stage, onCell: (c) => seen.push(`${c.faction}${c.tier}@${c.viewport}`) })
  assert.equal(r.verdict, 'pass', formatCityQaReport(r))
  assert.ok(r.passed && r.timingJudged)
  // Four factions, tier 1 and 5, both pictures: every one once.
  assert.equal(r.cells.length, 16)
  assert.equal(new Set(seen).size, 16)
  for (const f of ['tide', 'stone', 'flame', 'gale']) for (const t of [1, 5]) for (const v of ['1280x800', '844x390']) assert.ok(seen.includes(`${f}${t}@${v}`))
  assert.deepEqual(stage.viewports, ['1280x800', '844x390'])
  assert.equal(r.cells[0].frame.frames, 60)
  // 8 growth, 4 factions apart, 3 for each faction.
  assert.equal(r.cross.length, 24)
  assert.equal(alive, 0, 'every city was disposed of')
  assert.equal(stage.disposed, 0, 'a stage that was handed in stays its owner\'s')
  assert.match(formatCityQaReport(r), /^# City QA: PASS/)
}

/** Which checks fail when a city, or what is seen of it, has one fault. */
async function failing(cityFault: Faults, stageFault: Faults = {}): Promise<string[]> {
  const r = await runCityQaChecks({ sources: [boxes(cityFault)], stage: fakeStage(stageFault) })
  assert.equal(r.verdict, 'fail')
  assert.ok(!r.passed)
  assert.match(formatCityQaReport(r), /## Failed/)
  assert.equal(alive, 0)
  return [...new Set([...r.cells.flatMap((c) => c.checks), ...r.cross].filter((c) => c.verdict === 'fail').map((c) => c.id))]
}
assert.deepEqual(await failing({}, { slow: true }), ['frame time'])
assert.deepEqual(await failing({}, { heavy: true }), ['draw calls'], 'the dearest view counts')
assert.deepEqual(await failing({}, { plain: true }), ['look: aerial', 'look: gate', 'look: street'])
assert.deepEqual(await failing({}, { same: true }), ['factions apart'])
assert.deepEqual(await failing({}, { leak: true }), ['dispose'])
assert.deepEqual(await failing({ still: true }), ['growth'])
assert.deepEqual(await failing({ random: true }), ['same seed'])
assert.deepEqual(await failing({ stuck: true }), ['next seed'])

{
  // A software renderer: slow frames are shown, never judged, and the report says so.
  const r = await runCityQaChecks({ sources: [boxes()], stage: fakeStage({ slow: true }, true) })
  assert.equal(r.verdict, 'pass')
  assert.equal(r.timingJudged, false)
  assert.ok(r.cells.every((c) => c.checks.find((k) => k.id === 'frame time')?.verdict === 'skip'))
  assert.match(formatCityQaReport(r), /not judged/)
}
{
  // A missing city is never a pass.
  const r = await runCityQaChecks({ sources: [boxes({}, ['gale'])], stage: fakeStage() })
  assert.equal(r.verdict, 'incomplete')
  assert.deepEqual(r.totals, { pass: 12, fail: 0, missing: 4 })
  assert.ok(!r.passed)
}
{
  // One that cannot be built fails by itself, and the run goes on.
  const good = boxes()
  const r = await runCityQaChecks({
    sources: [{ id: 'broken', mount: (q) => { if (q.faction === 'tide') throw new Error('no | ice\nleft'); return good.mount(q) } }],
    stage: fakeStage(),
  })
  assert.deepEqual(r.totals, { pass: 12, fail: 4, missing: 0 })
  assert.match(formatCityQaReport(r), /no \/ ice left/)
}
{
  let threw = false
  await runCityQaChecks({ sources: [], stage: fakeStage() }).catch(() => { threw = true })
  assert.ok(threw, 'nothing to check is an error, not a pass')
  const tight = await runCityQaChecks({ sources: [boxes()], stage: fakeStage(), factions: ['stone'], tiers: [1], budgets: { mobile: { triangles: 10 } } })
  assert.deepEqual(tight.cells.map((c) => c.status), ['pass', 'fail'], 'a budget for phones leaves the desktop alone')
}

// ---------- adapters ----------
{
  const asked: Record<string, unknown>[] = []
  const made = { group: new THREE.Group(), update: () => {}, dispose: () => {}, floorAt: (_x: number, z: number) => (z < 0 ? 4 : null) }
  const kit = (c: Record<string, unknown>) => { asked.push(c); return made }
  const kits = factionKitSource({ gale: { buildGaleCitySkin: kit }, tide: { buildTideCitySkin: kit }, stone: {} })
  const ask = { tier: 5, seed: 9, profile: 'mobile' } as const
  const gale = (await kits.mount({ ...ask, faction: 'gale' })) as CityQaMount
  assert.equal(gale.root, made.group)
  assert.equal(gale.floorAt?.(0, -1), 4)
  assert.equal(gale.floorAt?.(0, 1), null)
  await kits.mount({ ...ask, faction: 'tide', profile: 'desktop' })
  assert.deepEqual(asked, [
    { seed: 9, tier: 5, faction: 'gale', variations: { detail: 'low' } },
    { seed: 9, tier: 5, faction: 'tide', quality: 'desktop' },
  ])
  assert.equal(await kits.mount({ ...ask, faction: 'stone' }), null, 'a kit that lost its builder is missing')
  assert.equal(await kits.mount({ ...ask, faction: 'flame' }), null)
  assert.equal(await growingCitySource(undefined).mount({ ...ask, faction: 'flame' }), null)
}

// ---------- views and fingerprints ----------
{
  const root = (await boxes().mount({ faction: 'stone', tier: 5, seed: 1, profile: 'mobile' }))?.root as THREE.Group
  const mist = new THREE.Mesh(new THREE.BoxGeometry(900, 1, 900))
  root.add(mist)
  const box = cityBounds(root)
  assert.ok(box.max.x < 200, 'mist past the walls does not make a city wide')
  for (const aspect of [1280 / 800, 844 / 390]) {
    const v = cityViews(box, aspect, () => 11)
    assert.ok(v.aerial.from[1] > box.max.y && v.gate.from[2] > box.max.z)
    assert.ok(v.street.from[2] < box.max.z && Math.abs(v.street.from[1] - 12.7) < 1e-9, 'the eye stands on the city\'s own floor')
  }
  const print = cityFingerprint(root)
  root.position.set(50, 0, 3)
  assert.equal(cityFingerprint(root), print, 'where the city stands does not matter')
  mist.position.y = 1
  assert.notEqual(cityFingerprint(root), print)
}
assert.ok(QA_BUDGETS.mobile.frameMs < 16.7 && QA_BUDGETS.mobile.drawCalls <= QA_BUDGETS.desktop.drawCalls)
console.log('city-qa-harness ok')
