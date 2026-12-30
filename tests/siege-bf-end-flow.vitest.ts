// The end of an attack siege as one battle: its beats in order, what is said at each and on the end card (never a count of
// batches), where the watch gets a standing battle going again, what it lays over the stage and the other features and gives
// back, and what a tick of it leaves for the collector.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as YUKA from 'yuka'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Stage3, madeUp } from '../src/bases/integration/stage3/index.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import plugin, { lastStory, settle, watchOf } from '../src/features/siege-bf-end-flow/register.ts'
import { fight } from '../src/features/siege-bf-end-flow/lab/balance.ts'
import { fixFacts, sweep } from '../src/features/siege-bf-end-flow/page.ts'
import {
  BEATS, END, breachName, clean, counts, cueOf, inOrder, reachedFact, resultCue, rowsOf, storyLine, titleOf, verdictOf,
  type Beat, type Reach, type Reason, type Story,
} from '../src/features/siege-bf-end-flow/rules.ts'
import { PATHS, siblings } from '../src/features/siege-bf-end-flow/siblings.ts'
import { EndWatch, STEPPED_IN } from '../src/features/siege-bf-end-flow/watch.ts'
import * as storyModule from '../src/features/siege-pacing-summary/rules.ts'
import * as pageModule from '../src/features/siege-pacing-summary/page.ts'
import * as wordsModule from '../src/features/war-gate-tactics/words.ts'

const FOLDER = 'src/features/siege-bf-end-flow'
const DT = 1 / 20
/** The words no file may have, not even inside another (spelled out here only in pieces). */
const NEVER_SAID = new RegExp(`${'ava'}${'tar'}|${'be'}${'nd'}`, 'i')
const FOUND = { [PATHS.story]: storyModule, [PATHS.page]: pageModule, [PATHS.words]: wordsModule }
const steering = yukaSteering(YUKA as unknown as YukaLib)

function match(side: 'attacker' | 'defender' = 'attacker', o = {}): SiegeMatch {
  return new SiegeMatch({ steering, ...madeUp(side, 'flame', 'stone', o).options })
}

/** Steps the match as Stage3.update does: the match, then whoever marched with it. */
function run(m: SiegeMatch, seconds: number, followers = followersOf(m), until?: () => boolean): void {
  for (let t = 0; t < seconds && !m.result && !until?.(); t += DT) {
    m.step(DT)
    for (const f of followers) f.step(DT)
    m.events.length = 0
  }
}

const NEVER = { intro: 0, field: NaN, walls: NaN, breach: NaN, streets: NaN, keep: NaN, result: NaN } as Record<Beat, number>
const story = (o: Partial<Story>): Story => ({ won: false, reason: 'troops-lost', reach: 0, at: NEVER, where: 'the gate', heroUp: false, ...o })

let undo: (() => void) | null = null
beforeEach(() => {
  undo = settle(FOUND)
})
afterEach(() => {
  undo?.()
  undo = null
})

describe('words', () => {
  const REASONS: Reason[] = ['citadel-captured', 'core-destroyed', 'troops-lost', 'time-up', 'retreat']
  const all = (): string[] => {
    const out: string[] = Object.values(STEPPED_IN).filter((t) => t)
    for (const b of BEATS) {
      const c = cueOf(b, 134, breachName('war-gate'), 'Stone')
      if (c) out.push(c.title, c.text)
    }
    for (const reason of REASONS) for (const reach of [0, 1, 2, 3, 4] as Reach[]) for (const heroUp of [true, false]) {
      const at = { ...NEVER, walls: 40, ...(reach >= 2 ? { breach: 90, streets: 94 } : {}), ...(reach >= 3 ? { keep: 150 } : {}), result: 200 }
      const s = story({ won: reason === 'citadel-captured' || reason === 'core-destroyed', reason, reach, heroUp, at })
      const c = resultCue(s)
      out.push(c.title, c.text, storyLine(s), verdictOf(s), titleOf(s).title, titleOf(s).kicker, reachedFact(s).label, reachedFact(s).value)
      for (const r of rowsOf(s, { stage1Time: 90, stage2Time: 60, captured: 0.4, destroyed: 0.6, lost: 9, deployed: 30 }, 7)) out.push(r.label, r.value)
    }
    return out
  }

  it('never counts batches, and never names a franchise', () => {
    const lines = all()
    expect(lines.length).toBeGreaterThan(300)
    for (const l of lines) {
      expect(counts(l), l).toBe(false)
      expect(NEVER_SAID.test(l), l).toBe(false)
      expect(l.trim().length, 'no empty line').toBeGreaterThan(0)
    }
  })

  it('tells the battle in one sentence, by how far it came', () => {
    const at = { ...NEVER, field: 0, walls: 41, breach: 95, streets: 99, keep: 160, result: 222 }
    expect(storyLine(story({ won: true, reason: 'citadel-captured', reach: 4, at }))).toBe('The front reached the walls at 0:41, the gate fell at 1:35 and the keep at 3:42.')
    expect(storyLine(story({ reach: 2, at: { ...at, keep: NaN }, where: 'the left wall' }))).toBe('The front reached the walls at 0:41, the left wall fell at 1:35, but the army was broken in the streets before the keep.')
    expect(storyLine(story({ reason: 'time-up', reach: 1, at: { ...NEVER, walls: 41, result: 240 } }))).toBe('The front reached the walls at 0:41, but the defenders held under the walls until the time ran out.')
    expect(storyLine(story({ reach: 0 }))).toBe('The army was broken on the field before the walls.')
    expect(breachName('front-right-3')).toBe('the right wall')
    expect(breachName('weak-left')).toBe('the left wall')
    expect(breachName(null)).toBe('the wall')
    expect(rowsOf(story({ reach: 3 }), { stage1Time: 75, stage2Time: 0, captured: 0.42, destroyed: 0.3, lost: 4, deployed: 30 }, 2).map((r) => r.value)).toEqual(['1:15', 'Never', '42% taken', '30%', '4 of 30', '2'])
  })

  it('says again without counting what other features still count', () => {
    expect(clean('Wave 3 · Ironhide leads the defenders')).toBe('Ironhide leads the defenders')
    expect(clean('All 3 waves won')).toBe('The base is taken')
    expect(clean('Stopped in wave 2 of 3', 2)).toBe('Stopped in the streets before the keep')
    expect(clean('Waves cleared')).toBe('Reached')
    expect(clean('Wave 2 of 3')).toBe('')
    expect(clean('The champion comes with the third wave')).toBe('The champion comes with the last push')
    const plain = 'The Citadel is open!'
    expect(clean(plain)).toBe(plain)
    for (const t of ['Wave 1 cleared', 'Lost in wave 3 of 3', 'waves held', 'the next wave is coming']) expect(counts(clean(t, 1)), t).toBe(false)
  })

  it('the beats go in order; an end may come after any of them', () => {
    expect(inOrder(['intro', 'field', 'walls', 'breach', 'streets', 'keep', 'result'])).toBe(true)
    expect(inOrder(['intro', 'field', 'walls', 'result'])).toBe(true)
    expect(inOrder(['intro', 'field', 'breach', 'result'])).toBe(false)
    expect(inOrder(['intro', 'field', 'walls', 'breach', 'streets', 'keep'])).toBe(false)
  })
})

describe('one attack, from the walk-up to the result', () => {
  it('joins the player’s own attack only', () => {
    const a = match('attacker')
    const d = match('defender')
    const fa = followersOf(a)
    const fd = followersOf(d)
    expect(fa.some((f) => f instanceof EndWatch)).toBe(true)
    expect(fd.some((f) => f instanceof EndWatch)).toBe(false)
    expect(watchOf(a)).toBeInstanceOf(EndWatch)
    expect(watchOf(d)).toBe(null)
  })

  it('plays field, walls, breach, streets, keep and the result in order, and tells it on the end card without a count', () => {
    const m = match('attacker')
    const followers = followersOf(m)
    const w = watchOf(m)!
    m.hero = { x: 0, z: m.ground.field.camp.maxZ + 6, yaw: 0, up: true }
    run(m, 2, followers)
    expect(w.beat).toBe('intro')
    m.begin()
    m.command({ command: 'attack-wall' })
    const seen: Beat[] = []
    const cues: string[] = []
    for (let t = 0; t < 700 && !m.result; t += DT) {
      m.step(DT)
      for (const f of followers) f.step(DT)
      m.events.length = 0
      // (the hero goes along with the army)
      let z = -Infinity
      for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > z) z = b.proxy.z
      if (m.stage === 'outer' && z > -Infinity) m.hero!.z = z - 2
      if (seen[seen.length - 1] !== w.beat) seen.push(w.beat)
      for (let c = w.take(); c; c = w.take()) cues.push(c.title, c.text)
    }
    expect(m.result, 'the siege ends').not.toBe(null)
    for (let i = 0; i < 4; i++) w.step(DT)
    for (let c = w.take(); c; c = w.take()) cues.push(c.title, c.text)
    expect(inOrder(w.order), w.order.join(' ')).toBe(true)
    expect(w.order.slice(0, 3)).toEqual(['intro', 'field', 'walls'])
    expect(w.story).not.toBe(null)
    expect(cues.length).toBeGreaterThanOrEqual(4)
    for (const c of cues) expect(counts(c), c).toBe(false)
    const reached = w.order.includes('keep')
    if (reached) expect(w.at.keep).toBeGreaterThan(w.at.breach)

    // the end card, as the game reads it from the stage
    const get = Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')!.get!
    const page = get.call({ side: 'attacker', match: m, kills: 5, baseName: 'Test' }) as Stage3['page']
    expect(page.title).toBe(titleOf(w.story!).title)
    expect(page.body).toBe(storyLine(w.story!))
    expect(page.rows).toHaveLength(6)
    for (const t of [page.kicker, page.title, page.body, ...page.rows.flatMap((r) => [r.label, r.value])]) expect(counts(t), t).toBe(false)
    expect(page.rows[5].value).toBe('5')
  })

  it('a defense keeps its own end card', () => {
    const m = match('defender')
    followersOf(m)
    m.begin()
    m.retreat()
    const get = Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')!.get!
    const page = get.call({ side: 'defender', match: m, kills: 0 }) as Stage3['page']
    expect(page.kicker).toBe('Base defense')
  })

  it('leaves the pacing summary alone when a defense follows an attack', () => {
    undo?.()
    const proto = Stage3.prototype
    const init = proto.init
    const dispose = proto.dispose
    class Page {
      facts = [{ label: 'Waves cleared', value: '2 of 3' }]
      update(): void {}
    }
    // Use the real hooks without constructing a renderer.
    proto.init = function () { followersOf(this.match) }
    proto.dispose = () => {}
    const off = settle({ [PATHS.page]: { SiegePage: Page } })
    const announce = () => {}
    const h = { announce }
    try {
      for (const side of ['attacker', 'defender'] as const) {
        const m = match(side)
        const stage = { h, match: m, side } as unknown as Stage3
        proto.init.call(stage)
        m.begin()
        m.retreat()
        const page = new Page()
        page.update()
        expect(page.facts[0].label).toBe(side === 'attacker' ? 'Reached' : 'Waves cleared')
        proto.dispose.call(stage)
        expect(h.announce).toBe(announce)
      }
    } finally {
      off()
      proto.init = init
      proto.dispose = dispose
    }
  })

  it('an army that nobody leads is taken on to the walls by its captains, once', () => {
    const m = match('attacker')
    const followers = followersOf(m)
    const w = watchOf(m)!
    const said: string[] = []
    w.say = (t) => said.push(t)
    m.begin()
    run(m, END.idle - 2, followers)
    expect(w.stepped.advance).toBe(0)
    run(m, 6, followers)
    expect(w.stepped.advance).toBe(1)
    expect(said).toEqual([STEPPED_IN.advance])
    run(m, 30, followers)
    expect(w.stepped.advance).toBe(1)
    let z = -Infinity
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length) z = Math.max(z, b.proxy.z)
    expect(z).toBeGreaterThan(m.ground.field.camp.maxZ + END.moved)
  })

  it('leaves an army alone that the player has ordered, even to stand', () => {
    const m = match('attacker')
    const followers = followersOf(m)
    const w = watchOf(m)!
    m.begin()
    expect(m.command({ command: 'regroup' }).ok).toBe(true)
    run(m, END.idle + 8, followers)
    expect(w.stepped.advance).toBe(0)
  })

  it('lets the army through a wall that never finishes falling', () => {
    const m = match('attacker')
    const followers = followersOf(m)
    const w = watchOf(m)!
    m.begin()
    run(m, 2, followers)
    // the gate comes down (as the siege's walls tell it), and the siege waits for it to finish falling
    const inside = m as unknown as { opening: unknown; go(p: string): void }
    inside.opening = { id: 'war-gate', kind: 'gate', x: 0, z: FACE, width: 6, outX: 0, outZ: -1 }
    inside.go('breach_transition')
    expect(m.phase).toBe('breach_transition')
    // (the siege's own pause would let it through at 4 s: it is held here)
    expect(typeof (m as unknown as { enter?: unknown }).enter).toBe('function')
    const pause = (m as unknown as { pause: (dt: number) => void }).pause
    ;(m as unknown as { pause: (dt: number) => void }).pause = () => {}
    try {
      run(m, 4 + END.breachLate + 1, followers, () => m.phase !== 'breach_transition')
    } finally {
      ;(m as unknown as { pause: unknown }).pause = pause
    }
    expect(w.stepped.breach).toBe(1)
    expect(m.phase).toBe('stage2_inner_citadel')
  })

  it('whole sieges, both ways of playing: every one ends, every beat in order (lab/balance.ts)', () => {
    const runs = [fight('flame', 'stone', 11, 800, 'lead'), fight('tide', 'gale', 24, 800, 'idle'), fight('stone', 'tide', 11, 1200, 'lead')]
    for (const r of runs) {
      expect(r.stuck, `${r.attacker}>${r.defender}`).toBe(false)
      expect(r.ordered, `${r.attacker}>${r.defender}`).toBe(true)
      expect(r.length).toBeGreaterThan(30)
      expect(r.length).toBeLessThan(430)
    }
    const victory = runs.find((r) => r.won)
    expect(victory, 'at least one full attack must take the keep').toBeDefined()
    for (let i = 1; i < BEATS.length; i++) {
      expect(victory!.at[BEATS[i]], BEATS[i]).toBeGreaterThan(victory!.at[BEATS[i - 1]])
    }
    expect(runs[1].stepped.advance).toBe(1)
  }, 60000)
})

describe('what it lays over others, and gives back', () => {
  it('finds the other features by path, and goes without them', () => {
    const kin = siblings(FOUND)
    expect(Object.keys(kin).sort()).toEqual(['page', 'story', 'words'])
    expect(siblings({})).toEqual({})
    expect(siblings({ [PATHS.story]: { WaveStory: 3 } })).toEqual({})
    // (without the others it still joins every attack)
    undo?.()
    undo = settle({})
    const m = match('attacker')
    followersOf(m)
    expect(watchOf(m)).toBeInstanceOf(EndWatch)
  })

  it('keeps the siege’s own lines that count batches for a defense only', () => {
    const a = match('attacker')
    followersOf(a)
    const d = match('defender')
    followersOf(d)
    a.begin()
    d.begin()
    const attack = new storyModule.WaveStory('attack')
    const defend = new storyModule.WaveStory('defend')
    expect(attack.look(a, DT)).toBe(null)
    expect(defend.look(d, DT)?.title).toMatch(/^Wave 1/)
    // (its count goes on underneath, for the card)
    expect(attack.wave).toBe(1)
  })

  it('words the end card’s three numbers', () => {
    const p = { facts: [{ label: 'Damage dealt', value: '1,204' }, { label: 'Waves cleared', value: '2 of 3' }, { label: 'Time', value: '3:10' }] }
    expect(fixFacts(p, story({ reach: 2 }))).toBe(true)
    expect(p.facts[1]).toEqual({ label: 'Reached', value: 'Streets' })
    expect(fixFacts(p, story({ won: true, reason: 'citadel-captured', reach: 4 }))).toBe(false)
    const q = { facts: [{ label: 'Waves cleared', value: '3 of 3' }] }
    fixFacts(q, story({ won: true, reason: 'citadel-captured', reach: 4 }))
    expect(q.facts[0]).toEqual({ label: 'Taken', value: 'Keep' })
  })

  it('sweeps every text of the end for a count', () => {
    const nodes = [{ nodeValue: 'Waves cleared' }, { nodeValue: 'Time' }, { nodeValue: 'Stopped in wave 2 of 3' }]
    let i = 0
    const root = { ownerDocument: { createTreeWalker: () => ({ nextNode: () => nodes[i++] ?? null }) } }
    expect(sweep(root as never, 1)).toBe(2)
    expect(nodes.map((n) => n.nodeValue)).toEqual(['Reached', 'Time', 'Stopped under the walls'])
  })

  it('gives back everything it laid over, unless somebody has laid theirs over it since', () => {
    undo?.()
    undo = null
    const proto = Stage3.prototype as unknown as Record<string, unknown>
    const before = {
      init: proto.init, dispose: proto.dispose, page: Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')!.get,
      look: storyModule.WaveStory.prototype.look, update: pageModule.SiegePage.prototype.update, wave: wordsModule.Words.prototype.wave, over: wordsModule.Words.prototype.over,
    }
    const off = settle(FOUND)
    expect(proto.init).not.toBe(before.init)
    expect(storyModule.WaveStory.prototype.look).not.toBe(before.look)
    expect(pageModule.SiegePage.prototype.update).not.toBe(before.update)
    expect(wordsModule.Words.prototype.over).not.toBe(before.over)
    // somebody lays theirs over our dispose
    const ours = proto.dispose
    const theirs = function (this: Stage3) { (ours as () => void).call(this) }
    proto.dispose = theirs
    off()
    expect(proto.init).toBe(before.init)
    expect(Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')!.get).toBe(before.page)
    expect(storyModule.WaveStory.prototype.look).toBe(before.look)
    expect(pageModule.SiegePage.prototype.update).toBe(before.update)
    expect(wordsModule.Words.prototype.wave).toBe(before.wave)
    expect(wordsModule.Words.prototype.over).toBe(before.over)
    expect(proto.dispose).toBe(theirs)
    proto.dispose = before.dispose
    const m = match('attacker')
    expect(followersOf(m).some((f) => f instanceof EndWatch)).toBe(false)
    expect(lastStory()).toBe(null)
  })

  it('is a plugin of the siege only, with no button and an id of its folder', () => {
    expect(plugin.id).toBe('siege-bf-end-flow')
    expect(plugin.label.length).toBeGreaterThan(0)
    expect(plugin.modes).toEqual(['siege'])
    expect(typeof plugin.mount).toBe('function')
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))
    const own = [...files(FOLDER), 'tests/siege-bf-end-flow.vitest.ts']
    for (const f of own) {
      expect(NEVER_SAID.test(f), f).toBe(false)
      if (!/\.(ts|cjs|md)$/.test(f)) continue
      const text = readFileSync(f, 'utf8')
      expect(NEVER_SAID.test(text), f).toBe(false)
      if (!f.endsWith('.ts') || f.includes('/lab/') || f.endsWith('.vitest.ts')) continue
      // (in the code that runs in the game: no button, no new light, no chance)
      expect(/createElement\(['"]button|<button|Math\.random\(|new THREE\.\w*Light/.test(text), f).toBe(false)
    }
  })
})

describe('cost', () => {
  it('a tick of the watch leaves almost nothing behind', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const m = match('attacker')
    const followers = followersOf(m)
    const w = watchOf(m)!
    m.begin()
    m.command({ command: 'attack-wall' })
    run(m, 12, followers)
    const tick = (n: number): void => {
      for (let i = 0; i < n; i++) w.step(DT)
    }
    const measure = (): number => {
      tick(400)
      let least = Infinity
      for (let i = 0; i < 4; i++) {
        gc()
        const start = process.memoryUsage().heapUsed
        tick(400)
        const bytes = (process.memoryUsage().heapUsed - start) / 400
        if (bytes >= 0) least = Math.min(least, bytes)
      }
      return least
    }
    const field = measure()
    // Enter with a live army even if this seed would otherwise lose outside.
    const breach = m as unknown as { opening: unknown; go(p: string): void }
    breach.opening = { id: 'war-gate', kind: 'gate', x: 0, z: FACE, width: 6, outX: 0, outZ: -1 }
    breach.go('breach_transition')
    run(m, 6, followers)
    expect(m.stage).toBe('inner')
    expect(w.beat).toBe('streets')
    const inside = measure()
    console.info('siege-bf-end-flow:', field.toFixed(1), 'bytes a tick on the field,', inside.toFixed(1), 'inside the walls')
    expect(field).toBeLessThan(600)
    expect(inside).toBeLessThan(600)
  })
})
