// The three champion plugins and the five that command or draw the siege's army share one raid. They may not do each
// other's work again, bring two champions into one fight, open a sound context each, or put another button on the page.
import { execFile } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'

const FOLDERS = [
  'siege-champion-bosses', 'siege-champions', 'siege-boss-intro', 'war-gate-army-orders', 'war-gate-tactics',
  'siege-commander-orders', 'squad-formations', 'army-march-orders-vfx',
] as const
const sources = import.meta.glob<string>('../src/features/*/*.ts', { query: '?raw', import: 'default', eager: true })
const folderOf = (path: string): string => path.split('/')[3]
const own = Object.entries(sources).filter(([p]) => (FOLDERS as readonly string[]).includes(folderOf(p)) && !p.endsWith('.test.ts'))

afterEach(() => void vi.unstubAllGlobals())

describe('what others import is still there', () => {
  const doors: Record<string, () => Promise<object>> = {
    'champion works': () => import('../src/features/siege-champion-bosses/works.ts'),
    'champion ranks': () => import('../src/features/siege-champion-bosses/rules.ts'),
    'champion register': () => import('../src/features/siege-champion-bosses/register.ts'),
    encounter: () => import('../src/features/siege-champions/encounter.ts'),
    'encounter rules': () => import('../src/features/siege-champions/rules.ts'),
    'intro register': () => import('../src/features/siege-boss-intro/register.ts'),
    'intro rules': () => import('../src/features/siege-boss-intro/rules.ts'),
    'intro horn': () => import('../src/features/siege-boss-intro/horn.ts'),
    army: () => import('../src/features/war-gate-army-orders/army.ts'),
    'army rules': () => import('../src/features/war-gate-army-orders/rules.ts'),
    'army look': () => import('../src/features/war-gate-army-orders/look.ts'),
    'army horn': () => import('../src/features/war-gate-army-orders/horn.ts'),
    'tactics raid': () => import('../src/features/war-gate-tactics/raid.ts'),
    'tactics siege': () => import('../src/features/war-gate-tactics/siege.ts'),
    commander: () => import('../src/features/siege-commander-orders/commander.ts'),
    orders: () => import('../src/features/siege-commander-orders/orders.ts'),
    'formations raid': () => import('../src/features/squad-formations/raid.ts'),
    'formations siege': () => import('../src/features/squad-formations/siege.ts'),
    'march rules': () => import('../src/features/army-march-orders-vfx/rules.ts'),
    'march show': () => import('../src/features/army-march-orders-vfx/show.ts'),
    'march horn': () => import('../src/features/army-march-orders-vfx/horn.ts'),
  }
  it.each([
    ['champion works', ['SiegeChampions', 'standIn']],
    ['champion ranks', ['CHAMPIONS', 'NAMES', 'attacksOf', 'bountyLine', 'bountyOf', 'rankOf', 'thin', 'trail']],
    ['champion register', ['default', 'running']],
    ['encounter', ['CHAMPION_ID', 'Encounter']],
    ['encounter rules', ['CHAMPIONS', 'ChampionFight', 'SIEGE_CHAMPION', 'healthOf', 'radiusOf', 'strikesOf', 'waveOf']],
    ['intro register', ['createSiegeBossIntro', 'default']],
    ['intro rules', ['INTRO', 'LateShare', 'MARKS', 'heldBack', 'lineOf', 'nameOf', 'phaseCall', 'phaseOf', 'shareOf']],
    ['intro horn', ['Horn', 'LONGEST', 'TRIM', 'blow', 'hornOf', 'lengthOf']],
    ['army', ['Army', 'WALK']],
    ['army rules', ['ARMY', 'ORDER_OF', 'bears', 'gunnerPost', 'holdPlan', 'keptCannon', 'phaseOf', 'phaseText', 'stanceOf', 'stepLine']],
    ['army look', ['PULSE', 'RallyBanner', 'muzzleBlast', 'pulseAt']],
    ['army horn', ['CALLS', 'RallyHorn']],
    ['tactics raid', ['RaidTactic', 'layWaves']],
    ['tactics siege', ['SiegeTactic']],
    ['commander', ['Commander']],
    ['orders', ['COMMANDS', 'Cooldowns', 'RATING_WORDS', 'commandOf', 'inPlace', 'isChampion', 'rate', 'squadsOf']],
    ['formations raid', ['RAIDERS', 'ROAD', 'RaidFormations']],
    ['formations siege', ['SiegeFormations']],
    ['march rules', ['DRILL', 'Drill', 'MARK', 'MARKS', 'POINT', 'STANDARDS', 'callOf', 'waveAt']],
    ['march show', ['OrderShow']],
    ['march horn', ['ANSWERS', 'AnswerHorn', 'TRIM', 'lengthOf']],
  ])('%s', async (door, names) => {
    expect(Object.keys(await doors[door]())).toEqual(expect.arrayContaining(names))
  })
})

describe('one champion a fight', () => {
  it('no wave of a raid has two', async () => {
    const { rankOf } = await import('../src/features/siege-champion-bosses/rules.ts')
    const { isBossWave } = await import('../src/bases/city-expansion/faction-siege-bosses/index.ts')
    const { RAID_WAVES } = await import('../src/features/war-gate-tactics/rules.ts')
    // the raid's own five, the three that war-gate-tactics lays over them, and whatever else somebody may lay
    for (const waves of [RAID_WAVES.waves, 5, 1, 2, 9]) {
      for (let wave = 1; wave <= waves; wave++) {
        // combat-siege leads its own into the last wave; siege-boss-intro only announces that one
        expect(Number(rankOf(wave, waves) !== null) + Number(isBossWave(wave, waves)), `wave ${wave} of ${waves}`).toBeLessThanOrEqual(1)
      }
    }
  })

  it('the raid\u2019s and the base siege\u2019s keep to their own battlefield', () => {
    const asks = (folder: string, hook: string): boolean => own.some(([p, code]) => folderOf(p) === folder && code.includes(`'${hook}'`))
    expect([asks('siege-champion-bosses', 'cityRaid'), asks('siege-champion-bosses', 'siegeMatch')]).toEqual([true, false])
    expect([asks('siege-champions', 'cityRaid'), asks('siege-champions', 'siegeMatch')]).toEqual([false, true])
    expect(own.some(([p, code]) => folderOf(p) === 'siege-boss-intro' && /raiders\.push|new SiegeBoss\(/.test(code)), 'it shows, it brings nobody').toBe(false)
  })

  it('the siege counts its men only until its champion has come', async () => {
    const { Encounter } = await import('../src/features/siege-champions/encounter.ts')
    let counts = 0
    const m = {
      o: { attacker: 'flame', defender: 'stone', wallLevel: 1, turretLevel: 1, seed: 1 }, phase: 'stage1_outer_siege', stage: 'outer', stage1Time: 0,
      result: null, hero: null, bands: new Map(), events: [], heroTargets: () => [], strikeAt: () => false, collide: () => undefined,
      own: () => (counts++, { left: 20, total: 20 }),
    }
    const e = new Encounter(m as unknown as ConstructorParameters<typeof Encounter>[0], 'attacker', () => null)
    for (let i = 0; i < 600; i++) e.step(1 / 60)
    expect(counts).toBeGreaterThan(60)
    expect(counts, 'ten times a second, not sixty').toBeLessThan(110)
    e.felled = true
    counts = 0
    for (let i = 0; i < 600; i++) e.step(1 / 60)
    expect(counts, 'it does not come twice').toBe(0)
  })
})

describe('one look at the raid', () => {
  it('its clock runs with it, over a shot too', async () => {
    const { RaidClock } = await import('../src/features/war-gate-army-orders/raid-watch.ts')
    const gun = { since: 99 }
    const walls = { cannons: { list: [gun] } } as unknown as Parameters<InstanceType<typeof RaidClock>['tick']>[0]
    const clock = new RaidClock()
    expect([clock.tick(walls), clock.ran]).toEqual([0, true])
    expect([clock.tick(walls), clock.ran]).toEqual([0, false])
    gun.since += 0.5
    expect([clock.tick(walls), clock.ran]).toEqual([0.5, true])
    gun.since = 0.25
    expect([clock.tick(walls), clock.ran]).toEqual([0.25, true])
    // (a raid without a cannon stands still)
    walls.cannons.list.length = 0
    clock.tick(walls)
    expect([clock.tick(walls), clock.ran]).toEqual([0, false])
  })

  it('the page is not searched for a screen that lies over it', async () => {
    const screens: { hidden: boolean }[] = []
    let asked = 0
    vi.stubGlobal('document', { getElementsByClassName: () => (asked++, screens), querySelector: () => { throw new Error('searched') } })
    vi.resetModules()
    const { raidShown } = await import('../src/features/war-gate-army-orders/raid-watch.ts')
    const page = { isConnected: true, off: false, hasAttribute() { return this.off } }
    const shown = (): boolean => raidShown(page as unknown as HTMLElement)
    expect(shown()).toBe(true)
    screens.push({ hidden: true })
    expect(shown()).toBe(true)
    screens.push({ hidden: false })
    expect(shown(), 'a base screen is open').toBe(false)
    screens.length = 0
    page.off = true
    expect(shown(), 'the raid is over').toBe(false)
    page.off = false
    for (let i = 0; i < 100; i++) shown()
    expect(asked).toBe(1)
  })

  it('nobody works it out for themselves again', () => {
    for (const [p, code] of own) {
      if (p.endsWith('/raid-watch.ts') || p.endsWith('/horn-air.ts')) continue
      expect(code, `${p}: the raid\u2019s clock`).not.toMatch(/cannons\.list\[0\]/)
      expect(code, `${p}: the screen over it`).not.toMatch(/querySelector\('\.ebst-root/)
      expect(code, `${p}: the wait at the gate`).not.toMatch(/doorsFree && .*portcullis/)
      expect(code, `${p}: a sound context of its own`).not.toMatch(/audioContextClass|unlockOnGesture/)
    }
  })

  it('a siege\u2019s men are not laid out a second time for the pennants', async () => {
    const { followersOf } = await import('../src/bases/integration/stage3/followers.ts')
    const { default: plugin } = await import('../src/features/squad-formations/register.ts')
    const man = (key: number, squad: string, side: string, alive = true) => ({ key, squad, side, alive, x: key, z: 0, lift: 0, yaw: 0 })
    let laid = 0
    const men = [man(1, 'a1', 'attacker', false), man(2, 'a1', 'attacker'), man(3, 'a1', 'attacker'), man(4, 'd1', 'defender'), man(-1, 'hero', 'attacker')]
    const m = {
      o: { attacker: 'flame', defender: 'stone', player: 'attacker' }, phase: 'stage1_outer_siege', stage: 'outer', bands: new Map(),
      figures: () => (laid++, men),
    }
    const meshes: THREE.InstancedMesh[] = []
    const ctx = { mode: 'siege', paused: false, scene: { add: (o: THREE.InstancedMesh) => void meshes.push(o) }, hook: () => m } as unknown as FeatureContext
    const off = (plugin as FeaturePlugin).mount!(ctx) as () => void
    followersOf(m as unknown as Parameters<typeof followersOf>[0])
    const frame = (): void => plugin.update!(ctx, 1 / 60)
    const at = (i: number): number => {
      const pose = new THREE.Matrix4()
      meshes[0].getMatrixAt(i, pose)
      return pose.elements[12]
    }
    for (let i = 0; i < 120; i++) frame()
    expect(laid).toBe(1)
    expect(meshes[0].count, 'the first of each squad who stands').toBe(2)
    expect([at(0), at(1)]).toEqual([2, 4])
    // (the match writes the same list anew)
    men[1].alive = false
    men[2].x = 30
    frame()
    expect(at(0), 'the next one carries it').toBe(30)
    off()
  })
})

describe('one sound context for the raid\u2019s three horns', () => {
  const loud = { masterVolume: 1, sfxVolume: 1, musicVolume: 1, ambienceVolume: 1, voiceVolume: 1 }
  let made = 0
  let closed = 0
  let cut = 0
  let started = 0

  beforeEach(() => {
    made = closed = cut = started = 0
    const param = (): unknown => new Proxy({ value: 0 }, { get: (o, k) => (k === 'value' ? o.value : () => undefined), set: (o, _k, v) => ((o.value = v as number), true) })
    const node = (): unknown => {
      const kept: Record<string, unknown> = {}
      return new Proxy(kept, {
        get: (o, k: string) => (k === 'connect' ? (n: unknown) => n : k === 'disconnect' ? () => void cut++ : k === 'start' ? () => void started++ : k === 'stop' ? () => undefined : (o[k] ??= param())),
      })
    }
    class Fake {
      state = 'running'
      currentTime = 0
      sampleRate = 8000
      destination = {}
      constructor() { made++ }
      createBuffer = (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) })
      createGain = node
      createDelay = node
      createOscillator = node
      createBiquadFilter = node
      createBufferSource = node
      createDynamicsCompressor = node
      close = async (): Promise<void> => { this.state = 'closed'; closed++ }
    }
    vi.stubGlobal('window', { AudioContext: Fake })
  })

  it('made at the first tap, closed when the last horn has gone', async () => {
    const { RallyHorn } = await import('../src/features/war-gate-army-orders/horn.ts')
    const { AnswerHorn } = await import('../src/features/army-march-orders-vfx/horn.ts')
    const { Horn } = await import('../src/features/siege-boss-intro/horn.ts')
    const taps = new Set<() => void>()
    let listening = 0
    const page = { addEventListener: (_t: string, fn: () => void) => { listening++; taps.add(fn) }, removeEventListener: (_t: string, fn: () => void) => { listening--; taps.delete(fn) } }
    const captain = new RallyHorn(page)
    const once = listening
    const army = new AnswerHorn(page)
    const boss = new Horn(page)
    expect(listening, 'one set of ears').toBe(once)
    boss.setLevel(loud, false)
    const all = (): boolean[] => [captain.sound('stone', 'charge', loud, false), army.sound('stone', 'charge', loud, false), boss.sound('flame')]
    expect(all(), 'silent before a tap').toEqual([false, false, false])
    expect(made).toBe(0)
    for (const tap of taps) tap()
    expect(all()).toEqual([true, true, true])
    expect(made).toBe(1)
    expect(started).toBeGreaterThan(20)
    expect([captain.sound('stone', 'hold', loud, true), army.sound('stone', 'hold', loud, true)], 'mute').toEqual([false, false])

    // one that goes is cut off, and the others sound on
    cut = 0
    boss.dispose()
    boss.dispose()
    expect(cut).toBeGreaterThan(0)
    expect(boss.sound('flame')).toBe(false)
    captain.dispose()
    expect([closed, army.sound('stone', 'hold', loud, false)]).toEqual([0, true])
    army.dispose()
    expect([closed, listening]).toEqual([1, 0])
    // and the next raid begins anew
    const next = new RallyHorn(page)
    for (const tap of taps) tap()
    expect(next.sound('tide', 'charge', loud, false)).toBe(true)
    expect(made).toBe(2)
    next.dispose()
  })
})

describe('nothing more on the page', () => {
  it('no draw call for a banner that no order has raised', async () => {
    const { RallyBanner } = await import('../src/features/war-gate-army-orders/look.ts')
    const banner = new RallyBanner('stone', () => false)
    banner.update(0.016, null)
    expect(banner.group.visible, 'drawn once first, so that an order does not wait for its shaders').toBe(true)
    banner.group.traverse((o) => (o.onAfterRender as () => void)())
    banner.update(0.016, null)
    expect(banner.group.visible).toBe(false)
    banner.beat()
    banner.update(0.016, { x: 1, y: 2, z: 3 })
    expect([banner.group.visible, banner.group.position.toArray()]).toEqual([true, [1, 2, 3]])
    banner.dispose()
  })

  it('and no button that was not there', () => {
    // army-orders: Attack, Defend and close at the gate, one for the full gate, the switch's half (used twice) and the own cannon;
    // tactics: its card; commander: the opener and the five in its drawer. None of the other five has any.
    const buttons = Object.fromEntries(FOLDERS.map((f) => [f, own.filter(([p]) => folderOf(p) === f).reduce((n, [, code]) => n + (code.match(/<button|createElement\('button'\)/g)?.length ?? 0), 0)]))
    expect(buttons).toEqual({
      'siege-champion-bosses': 0, 'siege-champions': 0, 'siege-boss-intro': 0, 'war-gate-army-orders': 5, 'war-gate-tactics': 2,
      'siege-commander-orders': 2, 'squad-formations': 0, 'army-march-orders-vfx': 0,
    })
  })
})

it('all of them on one raid: one champion, one wait at the gate, and a frame that leaves next to nothing behind', async () => {
  const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/war-gate-army-orders/one-raid.test.ts']
  const said = await new Promise<string>((done) => {
    execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(said).toContain('one raid: ok')
}, 120_000)
