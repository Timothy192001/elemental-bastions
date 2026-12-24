// A campaign siege from its start to the way home, as plain data (pure): what was in the purse and on the campaign map
// before, what it is after, and when it is over. The paying itself is city-stations' (siege-watch.ts); this only looks.
import { STAR_IDS, starText, type CampaignMission, type StarId } from '../../bases/city-expansion/single-player-campaign/index.ts'
import type { SiegeEndReason } from '../../bases/siege/core/index.ts'

export interface Holdings {
  gold: number
  essence: number
  shards: number
  /** Stars held of the mission. */
  stars: readonly StarId[]
}

/** As much of a siege's result as is told. */
export interface Outcome {
  winner: 'attacker' | 'defender'
  reason: SiegeEndReason | 'core-destroyed'
  stage1Time: number
  stage2Time: number
  survivors: { attacker: number }
  deployed: { attacker: number }
  destroyed: number
}

/** 'on': being fought. 'over': the end screen is up. 'gone': given up from the pause menu, or left for something else. */
export type RunState = 'on' | 'over' | 'gone'

/**
 * Where a siege stands. `here`: its match is still the game's. A restart from the pause menu says 'ended' too, but nobody
 * has won then: `result` tells them apart.
 */
export function runState(o: { phase: string; here: boolean; result: boolean }): RunState {
  if (!o.here) return 'gone'
  return o.phase === 'ended' && o.result ? 'over' : 'on'
}

export interface Star {
  id: StarId
  /** What it is given for. */
  text: string
  held: boolean
  fresh: boolean
}

export interface Summary {
  won: boolean
  title: string
  line: string
  stars: Star[]
  /** What came in, or went out, one short piece each. */
  rewards: { text: string; loss: boolean }[]
  facts: { label: string; value: string }[]
}

const WHY: Readonly<Record<Outcome['reason'], string>> = {
  'citadel-captured': 'The Citadel is yours.',
  'core-destroyed': 'The Citadel\u2019s core is broken.',
  'troops-lost': 'Your army is spent.',
  'time-up': 'The defenders held until the time ran out.',
  retreat: 'You called the retreat.',
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function summarize(m: CampaignMission, r: Outcome, was: Holdings, now: Holdings, engines: readonly { label: string; value: string }[]): Summary {
  const won = r.winner === 'attacker'
  const rewards: Summary['rewards'] = []
  for (const [key, one, many] of [['gold', 'gold', 'gold'], ['essence', 'essence', 'essence'], ['shards', 'Shard', 'Shards']] as const) {
    const by = Math.round(now[key] - was[key])
    if (by) rewards.push({ text: `${by < 0 ? '\u2212' : '+'}${Math.abs(by).toLocaleString('en-US')} ${Math.abs(by) === 1 ? one : many}`, loss: by < 0 })
  }
  const facts = [
    { label: 'Time', value: clock(r.stage1Time + r.stage2Time) },
    { label: 'Soldiers standing', value: `${r.survivors.attacker} of ${r.deployed.attacker}` },
    { label: 'Destruction', value: `${Math.round(r.destroyed * 100)}%` },
    ...engines,
  ]
  return {
    won, title: won ? `${m.name} taken` : `${m.name} holds`, line: WHY[r.reason] ?? '',
    stars: STAR_IDS.map((id) => ({ id, text: starText(m, id), held: now.stars.includes(id), fresh: now.stars.includes(id) && !was.stars.includes(id) })),
    rewards, facts,
  }
}

/** The catapults of a plan that are built as towers: the last of them first, so that Catapult 1 stays what it is longest. */
export const towersOf = (catapults: readonly string[], count: number): string[] =>
  [...catapults].sort().slice(Math.max(0, catapults.length - Math.max(0, count)))

/** One more tower; after the last catapult, none again. */
export const moreTowers = (count: number, catapults: number): number => (count >= catapults ? 0 : count + 1)
