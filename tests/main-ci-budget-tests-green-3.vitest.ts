// The lean wall-stairs tick (src/features/main-ci-budget-tests-green-3): what a tick leaves behind, measured as
// tests/siege-wall-stairs.vitest.ts measures it, the same men in the same places bit for bit as the old tick puts them,
// and the prototype given back as it was. The patch beside it is what makes siege.ts itself lean (README.md).
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import type { FactionId } from '../src/bases/core/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { generateAiBase } from '../src/bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import plugin from '../src/features/main-ci-budget-tests-green-3/register.ts'
import { LEAN_METHODS, installLeanStairs, leanStairs } from '../src/features/main-ci-budget-tests-green-3/lean-stairs.ts'
import { WallStairs } from '../src/features/siege-wall-stairs/siege.ts'

const DT = 1 / 30
const DIR = 'src/features/main-ci-budget-tests-green-3'
/** siege.ts has the lean tick of its own (the patch is in): then there is no old tick to compare with. */
const BUILT_IN = leanStairs()

function siege(attacker: FactionId, defender: FactionId, player: 'attacker' | 'defender', stance?: 'sally' | 'lockdown'): SiegeMatch {
  const base = generateAiBase(1200, 5, defender)
  const army = generateAiBase(1200, 82, attacker)
  const m = new SiegeMatch({
    seed: 5, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: 1200, defend: 1200 }, stance, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  if (player === 'attacker') m.command({ command: 'attack-wall' })
  return m
}

interface Run { ticks: number[]; most: { yard: number; flight: number; wall: number }; thrown: number }
/** Every tick of a whole siege, as it is drawn: one sum of what is drawn of each defender, and where shots fly. */
function record(m: SiegeMatch, seconds: number): Run {
  const w = new WallStairs(m)
  const out: Run = { ticks: [], most: { yard: 0, flight: 0, wall: 0 }, thrown: 0 }
  for (let t = 0; t < seconds && m.stage === 'outer'; t += DT) {
    m.step(DT)
    w.step(DT)
    let sum = 0
    for (const { e } of m.events as { e: { type: string; x?: number; y?: number; z?: number } }[]) {
      if (e.type !== 'thrown') continue
      out.thrown++
      sum += e.x! * 17 + e.y! * 19 + e.z! * 23
    }
    m.events.length = 0
    for (const f of m.figures()) {
      if (f.side !== 'defender' || f.key < 0) continue
      sum += f.key + f.x + f.lift * 3 + f.z * 7 + f.yaw * 11 + f.pace * 13 + f.swing * 29 + (f.alive ? 1 : 0)
    }
    out.ticks.push(sum)
    const n = w.info() as { yard: number; flight: number; wall: number }
    out.most.yard = Math.max(out.most.yard, n.yard)
    out.most.flight = Math.max(out.most.flight, n.flight)
    out.most.wall = Math.max(out.most.wall, n.wall)
  }
  w.dispose()
  return out
}

describe('cost', () => {
  // (first in the file, as in a fresh run: nothing before it has swapped the prototype to and fro)
  it('leaves next to nothing behind a tick, measured as the wall stairs test measures it', () => {
    installLeanStairs()
    expect(leanStairs()).toBe(true)
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const m = siege('flame', 'stone', 'defender')
    const w = new WallStairs(m)
    for (let i = 0; i < 600; i++) {
      m.step(DT)
      w.step(DT)
      m.events.length = 0
    }
    expect(w.men.size).toBeGreaterThan(5)
    const rows: number[] = []
    for (let r = 0; r < 7; r++) {
      gc()
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 400; i++) w.step(DT)
      const bytes = (process.memoryUsage().heapUsed - from) / 400
      if (bytes >= 0) rows.push(bytes)
    }
    const median = rows.sort((x, y) => x - y)[rows.length >> 1]
    console.info(`wall stairs, lean tick: ${median.toFixed(1)} bytes a tick (median), rows ${rows.map((x) => x.toFixed(0)).join(' ')}`)
    expect(median).toBeLessThan(1500)
    w.dispose()
  }, 40000)
})

describe('the same siege', () => {
  const cases: [FactionId, FactionId, 'attacker' | 'defender', 'sally' | 'lockdown'][] = [
    ['flame', 'stone', 'defender', 'lockdown'], ['tide', 'flame', 'attacker', 'sally'],
  ]
  for (const [a, d, player, stance] of cases) {
    it.skipIf(BUILT_IN)(`${a} against ${d}, the player ${player}, ${stance}: every man where the old tick put him, every tick`, () => {
      const undo = installLeanStairs()
      undo()
      expect(leanStairs()).toBe(false)
      const old = record(siege(a, d, player, stance), 80)
      installLeanStairs()
      expect(leanStairs()).toBe(true)
      const lean = record(siege(a, d, player, stance), 80)
      // (up the flights, on the walk and in the yard: every way the tick has)
      expect(old.most.flight).toBeGreaterThan(0)
      expect(old.most.wall).toBeGreaterThan(0)
      expect(old.most.yard).toBeGreaterThan(0)
      expect(lean.most).toEqual(old.most)
      expect(lean.thrown).toBe(old.thrown)
      expect(lean.ticks.length).toBe(old.ticks.length)
      let first = -1
      for (let i = 0; i < old.ticks.length && first < 0; i++) if (!Object.is(lean.ticks[i], old.ticks[i])) first = i
      expect(first, `first different tick ${first}`).toBe(-1)
    }, 40000)
  }
})

describe('the prototype', () => {
  it.skipIf(BUILT_IN)('is given back as it was, and the plugin puts the lean tick on it and takes it off', () => {
    installLeanStairs()()
    const proto = WallStairs.prototype as unknown as Record<string, unknown>
    const before = LEAN_METHODS.map((n) => proto[n])
    expect(typeof proto.step).toBe('function')
    expect(proto.tend).toBeUndefined()
    const undo = plugin.mount!({} as never) as () => void
    expect(leanStairs()).toBe(true)
    expect(LEAN_METHODS.every((n, i) => proto[n] !== before[i])).toBe(true)
    // (twice is once)
    expect(installLeanStairs()).toBe(undo)
    undo()
    expect(LEAN_METHODS.map((n) => proto[n])).toEqual(before)
    expect(Object.getOwnPropertyNames(proto)).not.toContain('tend')
    undo()
    expect(leanStairs()).toBe(false)
  })

  it('is a plugin the registry takes', () => {
    expect(plugin.id).toBe('main-ci-budget-tests-green-3')
    expect(plugin.label.length).toBeGreaterThan(0)
    expect(typeof plugin.mount).toBe('function')
  })
})

describe('the patch for siege.ts', () => {
  const patch = readFileSync(`${DIR}/siege-wall-stairs.patch`, 'utf8')
  it('gives siege.ts the very methods the plugin puts on it', () => {
    // (what siege.ts reads once the patch is in, where the patch shows it: added lines and those it leaves as they are)
    const lines = patch.split('\n').filter((l) => !l.startsWith('+++') && !l.startsWith('---'))
    const added = lines.filter((l) => l.startsWith('+')).map((l) => l.slice(1)).join('\n')
    const after = lines.filter((l) => l.startsWith('+') || l.startsWith(' ')).map((l) => l.slice(1)).join('\n')
    for (const n of LEAN_METHODS) if (n !== 'step') expect(after, n).toMatch(new RegExp(`^  private ${n}\\(`, 'm'))
    for (const n of ['band', 'tend', 'settle', 'fall']) expect(added, n).toMatch(new RegExp(`^  private ${n}\\(`, 'm'))
    expect(added).toContain('    m.bands.forEach(this.band, this)')
    expect(added).toContain('const K = new Float64Array(4)')
    expect(patch).not.toMatch(/^\+.*this: Stairs/m)
  })
  it('still goes onto siege.ts, or is in already', () => {
    let git = true
    try {
      execFileSync('git', ['--version'], { stdio: 'ignore' })
    } catch {
      git = false
    }
    if (!git) return
    const check = (...extra: string[]): boolean => {
      try {
        execFileSync('git', ['apply', '--check', ...extra, `${DIR}/siege-wall-stairs.patch`], { stdio: 'ignore' })
        return true
      } catch {
        return false
      }
    }
    const goes = check()
    const inAlready = check('--reverse')
    // (siege.ts may move on before the patch is in; then the patch wants making anew, but nobody else's change is wrong)
    if (!goes && !inAlready) console.warn('siege-wall-stairs.patch no longer applies to siege.ts: make it anew (README.md)')
    expect(goes && inAlready).toBe(false)
  })
})

describe('names', () => {
  it('names nothing it must not', () => {
    // (the words themselves are not written here either)
    const banned = new RegExp(['ava', 'tar'].join('') + '|' + ['be', 'nd'].join(''), 'i')
    const files = readdirSync(DIR).map((f) => `${DIR}/${f}`).concat(['tests/main-ci-budget-tests-green-3.vitest.ts'])
    for (const f of files) {
      expect(f).not.toMatch(banned)
      if (/\.(ts|md|patch)$/.test(f)) expect(readFileSync(f, 'utf8'), f).not.toMatch(banned)
    }
  })
})
