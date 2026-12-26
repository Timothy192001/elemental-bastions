// The playtest without a browser: the whole registry put on a page and taken off again, the way from the base through each
// of its doors and back by the rules, and the budgets a phone depends on. What only a real page can say is
// lab/playtest.cjs's. `VERBOSE=1` prints every number.
//   node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/mobile-playtest-smoke/mobile-playtest-smoke.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ARENA_MODES, ArenaVisit, arenaConfigProblem } from '../../bases/arena-gate/index.ts'
import { FACTION_IDS, makeRng, toElement } from '../../bases/core/index.ts'
import { simulate } from '../../bases/integration/stage3/simulate.ts'
import { arenaFight, endArena, endSiege, siegeFight, fightSetup, type FightEnd } from '../../bases/integration/stage2/fights.ts'
import { loadProfile, saveProfile } from '../../bases/integration/stage2/profile.ts'
import { pickAiBase } from '../../bases/matchmaking/queue/index.ts'
import type { ShardPurse } from '../../bases/progression/cosmetics/index.ts'
import { FxBus } from '../../game/fx.ts'
import { neighbours, normalizeSetup } from '../../game/modes.ts'
import { Plumes } from '../../game/plume-visuals.ts'
import { FeatureRegistry } from '../registry.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { LIMITS, TRIPS, more, passes, type Tier } from './rules.ts'
import { wordsOfPage, wordsOfSource } from './screen-words.ts'
import { openPage, type StandInPage } from './stand-in-page.ts'

interface Fs { readFileSync(p: URL, as: 'utf8'): string; readdirSync(p: URL, o: { recursive: true }): string[]; existsSync(p: URL): boolean }
interface LogFiles {
  mkdtempSync(prefix: string): string
  openSync(path: string, flags: string): number
  closeSync(fd: number): void
  readFileSync(path: string, encoding: 'utf8'): string
  rmSync(path: string, options: { recursive: true }): void
}
interface Run { spawnSync(cmd: string, args: string[], o: object): { status: number | null; error?: Error } }
const node = (globalThis as unknown as { process: { getBuiltinModule(n: string): unknown; env: Record<string, string | undefined>; execPath: string } }).process
const fs = node.getBuiltinModule('node:fs') as Fs
const { spawnSync } = node.getBuiltinModule('node:child_process') as Run
const { fileURLToPath } = node.getBuiltinModule('node:url') as { fileURLToPath(u: URL): string }
const root = new URL('../../../', import.meta.url)
const read = (path: string): string => fs.readFileSync(new URL(path, root), 'utf8')
const say = (...a: unknown[]): void => { if (node.env.VERBOSE) console.log(...a) }

// ---- the rules themselves ----
assert.deepEqual(more(['a', 'b'], ['b', 'a', 'a', 'c']), ['a', 'c'])
assert.deepEqual(more(['a', 'a'], ['a']), [])
assert.ok(passes(['menu', 'base', 'menu', 'duel', 'menu', 'base'], ['base', 'duel', 'base']))
assert.ok(!passes(['menu', 'base', 'duel', 'menu'], ['base', 'duel', 'base']), 'never came back')

// ---- the registry: every plugin on the page, through every mode, and off it without a trace ----

const page = openPage()

/** What the hooks a plugin asks for say when nothing is going on. */
const QUIET: Readonly<Record<string, unknown>> = {
  duelInfo: { active: false }, trial2Info: { on: false }, combatInfo: {}, fightInfo: {}, baseInfo: { fight: null, open: false }, loadInfo: { up: false, launching: false },
  perfInfo: { tier: 'low', mode: 'auto', pixelRatio: 1, frames: { step: 0, steps: 1, shadowEvery: 1, share: 1, capped: 0 } }, lookInfo: { tier: 'low', shadows: { drawn: false } },
  audioDebug: { muted: true }, musicInfo: { mood: { state: 'even', tension: 0 } }, fighterSpots: [],
}
const asked = new Set<string>()

function stage(p: StandInPage) {
  const ctx = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), hud: p.hud, phase: 'menu', mode: 'menu', element: 'earth', paused: false,
    renderer: { domElement: (globalThis as unknown as { document: { createElement(t: string): unknown } }).document.createElement('canvas'), info: { render: {}, memory: {}, programs: [] }, capabilities: {}, getPixelRatio: () => 1, compile() {} },
    player: () => null,
    hook(name: string) {
      asked.add(name)
      return QUIET[name] ?? null
    },
  }
  return ctx
}

/** All of `plugins` on the page, through each mode, and away again, twice over: what was wrong, in plain lines. */
function tryOut(plugins: Readonly<Record<string, FeaturePlugin>>): { wrong: string[]; buttons: string[] } {
  const wrong: string[] = []
  const ctx = stage(page)
  const { error } = console
  console.error = (...a: unknown[]) => void wrong.push(a.map((x) => (x instanceof Error ? x.stack?.split('\n').slice(0, 2).join(' ') : String(x))).join(' '))
  const reg = new FeatureRegistry(Object.fromEntries(Object.entries(plugins).map(([id, p]) => [`./${id}/register.ts`, { default: p }])))
  const was = { elements: page.elements(), listeners: page.listeners(), timers: page.timers() }
  let buttons: string[] = []
  for (let lap = 1; lap <= 2; lap++) {
    reg.mount(ctx as unknown as FeatureContext)
    for (const mode of ['menu', 'city', 'base', 'siege', 'base', 'duel', 'base', 'stand', 'visit', 'menu']) {
      ctx.mode = mode
      ctx.phase = ['menu', 'city', 'base', 'visit'].includes(mode) ? 'menu' : 'play'
      for (let i = 0; i < 3; i++) reg.update(1 / 60)
      buttons = [...buttons, ...more(buttons, page.buttons())]
    }
    const gone = Object.values(plugins).filter((p) => !reg.running.includes(p.id))
    if (gone.length) wrong.push(`switched off: ${gone.map((p) => p.id).join(', ')}`)
    reg.dispose()
    for (const [what, left] of [['elements', more(was.elements, page.elements())], ['listeners', more(was.listeners, page.listeners())]] as const)
      if (left.length) wrong.push(`lap ${lap} leaves ${what}: ${left.join(', ')}`)
    if (page.timers() !== was.timers) wrong.push(`lap ${lap} leaves ${page.timers() - was.timers} timers`)
    if (ctx.scene.children.length) wrong.push(`lap ${lap} leaves in the scene: ${ctx.scene.children.map((c) => c.name || c.type).join(', ')}`)
  }
  console.error = error
  return { wrong, buttons }
}

{
  // it does find what it looks for
  const doc = (globalThis as unknown as { document: { createElement(t: string): { remove(): void }; body: { append(e: unknown): void } } }).document
  const made: { remove(): void }[] = []
  const bad = (id: string, mount: (ctx: FeatureContext) => void | (() => void)): FeaturePlugin => ({ id, label: id, mount })
  const button = (): (() => void) => {
    const b = doc.createElement('button')
    made.push(b)
    doc.body.append(b)
    return () => b.remove()
  }
  const listen = (): void => {}
  assert.match(tryOut({ a: bad('a', () => void button()) }).wrong.join('\n'), /lap 1 leaves elements: body > button/)
  for (const b of made) b.remove()
  assert.deepEqual(tryOut({ a: bad('a', button) }), { wrong: [], buttons: ['body > button'] }, 'clean, but with a button of its own')
  assert.match(tryOut({ a: bad('a', () => window.addEventListener('keydown', listen, true)) }).wrong.join('\n'), /leaves listeners: keydown!/)
  window.removeEventListener('keydown', listen, true)
  assert.match(tryOut({ a: bad('a', (ctx) => void ctx.scene.add(new THREE.Group())) }).wrong.join('\n'), /leaves in the scene: Group/)
  assert.match(tryOut({ a: bad('a', () => { throw new Error('no') }) }).wrong.join('\n'), /switched off: a/)
}

const folders = [...new Set(fs.readdirSync(new URL('src/features/', root), { recursive: true }).filter((f) => f.endsWith('/register.ts')).map((f) => f.split('/')[0]))].sort()
{
  const plugins: Record<string, FeaturePlugin> = {}
  // (one that cannot even be read is named, and the others are still tried)
  const unread: string[] = []
  for (const f of folders) {
    const m = await import(new URL(`src/features/${f}/register.ts`, root).href).catch((e) => void unread.push(`${f}: ${e}`)) as { default: FeaturePlugin } | undefined
    if (m) plugins[f] = m.default
  }
  assert.deepEqual(unread, [])
  assert.ok(folders.length > 90 && folders.includes('mobile-playtest-smoke'), `${folders.length} plugins`)
  const { wrong, buttons } = tryOut(plugins)
  assert.deepEqual(wrong, [], wrong.join('\n'))
  assert.deepEqual(buttons, [], `a plugin puts buttons on the page by itself: ${buttons.join(', ')}`)
  say(`${folders.length} plugins, ${asked.size} hooks asked for`)
}

// Every hook a plugin names is one the game has: `ctx.hook` throws for any other, and the plugin is switched off for good.
{
  const game = read('src/game/game.ts')
  const names = new Set(asked)
  for (const f of folders.flatMap((d) => fs.readdirSync(new URL(`src/features/${d}/`, root), { recursive: true }).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts')).map((n) => `src/features/${d}/${n}`)))
    for (const [, name] of read(f).matchAll(/\bctx\.hook(?:<.*?>)?\('(\w+)'/g)) names.add(name)
  const none = [...names].filter((n) => !new RegExp(`^ {8}(?:async )?${n}(?:[(:,]|<)`, 'm').test(game))
  assert.ok(names.size > 25)
  assert.deepEqual(none, [], `hooks the game does not have: ${none.join(', ')}`)
}

// ---- from the base through each door and back, by the rules ----
{
  const T0 = 1_800_000_000_000
  const shards: ShardPurse & { n: number } = { n: 0, shards() { return this.n }, change(by) { this.n += by; return this.n >= 0 } }
  const end = (outcome: FightEnd['outcome']): FightEnd => ({ outcome, damage: 300, destroyed: outcome === 'win' ? 1 : 0.3 })
  for (const faction of FACTION_IDS) {
    const el = toElement(faction)
    let profile = loadProfile(T0)
    for (const [i, trip] of TRIPS.entries()) {
      const before = profile.wallet.gold
      if (trip.pick === 'attacker' || trip.pick === 'defender') {
        const f = siegeFight(profile, faction, trip.pick, pickAiBase(900, i, faction))
        assert.ok(normalizeSetup(fightSetup(f, neighbours(el)), el), trip.id)
        profile = endSiege(profile, f, end('win'), T0 + i, shards, makeRng(i)).profile
      } else {
        const visit = new ArenaVisit()
        visit.faction = faction
        assert.equal(visit.launch(), null, 'no match before the doors')
        assert.ok(visit.open())
        visit.mode = trip.pick
        const config = visit.launch()
        assert.ok(config && !arenaConfigProblem(config) && visit.place === 'match')
        assert.equal(config!.foes, ARENA_MODES[trip.pick].perSide)
        assert.ok(!visit.open(), 'the doors stay shut during a match')
        const back = visit.finish('win')
        assert.ok(back && back.points > 0 && visit.place === 'base', `${trip.id} leads back to the base`)
        assert.equal(visit.finish('win'), null, 'and pays once')
        profile = endArena(profile, arenaFight(config!, makeRng(i)), end('win'), T0 + i, shards).profile
      }
      assert.ok(profile.wallet.gold >= before && Number.isFinite(profile.wallet.gold), `${faction} ${trip.id}: ${before} -> ${profile.wallet.gold} gold`)
      assert.ok(saveProfile(profile))
      // (time in the base goes on when it is read again: only the purse and the rating are compared)
      const kept = loadProfile(T0 + i)
      assert.deepEqual([kept.wallet.gold, kept.rating.rating], [profile.wallet.gold, profile.rating.rating], `${trip.id} is kept`)
    }
  }
  // a siege comes to an end by itself, whoever plays it
  const { r } = simulate('flame', 'tide', 11, 800)
  assert.ok(r.winner === 'attacker' || r.winner === 'defender')
}

// ---- what a phone can carry ----

// A file also works on runners where Node cannot create a child-process output pipe.
function graphReport(clips: string): string {
  const files = node.getBuiltinModule('node:fs') as LogFiles
  const { tmpdir } = node.getBuiltinModule('node:os') as { tmpdir(): string }
  const dir = files.mkdtempSync(tmpdir() + '/graph-')
  const log = dir + '/report'
  try {
    const fd = files.openSync(log, 'w')
    try {
      const args = ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/game/motion-graph.test.ts']
      if (clips) args.push(clips)
      const result = spawnSync(node.execPath, args, {
        cwd: fileURLToPath(root), stdio: ['ignore', fd, 'inherit'], env: { ...node.env, VERBOSE: '1' },
      })
      if (result.error) throw result.error
      assert.equal(result.status, 0, 'motion graph benchmark failed')
    } finally {
      files.closeSync(fd)
    }
    return files.readFileSync(log, 'utf8')
  } finally {
    files.rmSync(dir, { recursive: true })
  }
}

// The graph's own test measures it over a whole run of scenes; its number is held here too, on both sets of clips.
for (const clips of ['', 'public/models/forge']) {
  let least = Infinity
  // (the garbage man may come round while it counts: the best of three)
  for (let i = 0; i < 3 && least >= LIMITS.graphBytes; i++) {
    const stdout = graphReport(clips)
    const told = /and (\d+) bytes a tick/.exec(stdout)
    assert.ok(told, `Missing graph memory measurement: ${stdout.slice(-400)}`)
    least = Math.min(least, Number(told![1]))
  }
  say(`motion graph (${clips || 'the game\'s own clips'}): ${least} of ${LIMITS.graphBytes} bytes a tick`)
  assert.ok(least < LIMITS.graphBytes, `the motion graph leaves ${least} bytes a tick`)
}

// Whatever is thrown at the particle pools, no more than so many live, in one draw call each.
{
  const scene = new THREE.Scene()
  const cards = new Plumes(scene)
  for (const tier of ['low', 'medium', 'high'] as readonly Tier[]) {
    cards.setTier(tier)
    cards.clear()
    for (let i = 0; i < 3000; i++) cards.smoke(0, 1, 0, 0, 1, 0, 3, 1, 0)
    cards.update(1 / 60)
    say(`${tier}: ${cards.live()} cards`)
    assert.ok(cards.live() > 0 && cards.live() <= LIMITS.cards[tier], `${cards.live()} cards on ${tier}`)
  }
  for (const blend of ['add', 'normal'] as const) {
    const bus = new FxBus(scene, blend === 'add' ? {} : { blend })
    for (let i = 0; i < 3000; i++) bus.spark(0, 1, 0, 1, 2, 1, 0)
    bus.update(1 / 60)
    assert.ok(bus.live > 0 && bus.live <= LIMITS.sprites, `${bus.live} sprites`)
  }
  assert.equal(scene.children.length, 3, 'one thing to draw a pool')
}

// ---- nobody else's words on the screen ----
{
  const { BANNED } = (await import(new URL('docs/elemental-bases/ip-audit/safe.mjs', root).href)) as { BANNED: RegExp }
  const found: string[] = []
  let files = 0
  for (const f of fs.readdirSync(new URL('src/', root), { recursive: true })) {
    if (!f.endsWith('.ts') || f.endsWith('.test.ts') || /(?:^|\/)lab\//.test(f)) continue
    // (names of the clip library's roles, which no player sees: `place` in safe.mjs says the same)
    if (f === 'game/motion-roles.ts') continue
    const code = read(`src/${f}`)
    // (most files have no such word anywhere, and are not taken apart)
    if (!BANNED.test(code)) continue
    files++
    for (const { line, text } of wordsOfSource(f, code)) if (BANNED.test(text)) found.push(`src/${f}:${line} ${text.trim().slice(0, 120)}`)
  }
  for (const text of [...wordsOfPage(read('index.html')), ...wordsOfPage(read('public/manifest.webmanifest').replace(/"(\w+)":\s*"/g, '" title="'))]) if (BANNED.test(text)) found.push(`page: ${text.slice(0, 120)}`)
  // nor anywhere in this folder
  for (const f of fs.readdirSync(new URL('src/features/mobile-playtest-smoke/', root), { recursive: true })) if (/\.\w+$/.test(f) && BANNED.test(`${f}\n${read(`src/features/mobile-playtest-smoke/${f}`)}`)) found.push(`mobile-playtest-smoke/${f}`)
  say(`${files} files looked through`)
  assert.deepEqual(found, [], `words a player must not read:\n${found.join('\n')}`)
  // it does see one
  const word = ['ava', 'tar'].join('')
  assert.equal(wordsOfSource('x.ts', `const a = 'the ${word} is here', id = '${word}_id'`).filter((w) => BANNED.test(w.text)).length, 1)
  assert.ok(wordsOfPage(`<b title="An ${word}">x</b>`).some((t) => BANNED.test(t)))
}

page.close()
console.log(`mobile playtest ok: ${folders.length} plugins on and off, ${TRIPS.length} ways out of the base and back`)
