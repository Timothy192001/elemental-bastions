// What the day's bounties add up to (pure: no page, no storage, no clock). The bounties themselves, their rotation, their
// progress and their pay are `daily-bounties-quests`'; here they are only counted.
import type { BountyReward, BountyView } from '../../bases/city-expansion/daily-bounties-quests/index.ts'

export interface Tally {
  /** Today's, finished (collected or not), and how many there are. */
  readonly done: number
  readonly of: number
  /** Finished and not collected yet, those of earlier days too. */
  readonly ready: number
  /** What today has paid, what lies ready (earlier days' too), and what today still has to give. */
  readonly collected: BountyReward
  readonly waiting: BountyReward
  readonly open: BountyReward
}

export function tallyOf(views: readonly BountyView[]): Tally {
  const sum = (pick: (v: BountyView) => boolean): BountyReward => {
    const all = { gold: 0, shards: 0 }
    for (const v of views) {
      if (!pick(v)) continue
      all.gold += v.def.reward.gold
      all.shards += v.def.reward.shards
    }
    return all
  }
  const today = views.filter((v) => !v.owed)
  return {
    done: today.filter((v) => v.state !== 'open').length,
    of: today.length,
    ready: views.filter((v) => v.state === 'done').length,
    collected: sum((v) => !v.owed && v.state === 'claimed'),
    waiting: sum((v) => v.state === 'done'),
    open: sum((v) => v.state === 'open'),
  }
}

/** The button's words: a reward that lies ready comes before the day's count. */
export function doorWords(t: Tally): { text: string; spoken: string } {
  const count = `${t.done} of ${t.of} done today`
  return t.ready
    ? { text: `${t.ready} ready`, spoken: `Daily bounties: ${t.ready} ${t.ready === 1 ? 'reward' : 'rewards'} to collect, ${count}` }
    : { text: `${t.done}/${t.of}`, spoken: `Daily bounties: ${count}` }
}

/** "160 gold, 2 Shards", with no line break between a number and its word; empty when there is nothing. */
export const payWords = (r: BountyReward): string =>
  [r.gold ? `${r.gold}\u00a0gold` : '', r.shards ? `${r.shards}\u00a0${r.shards === 1 ? 'Shard' : 'Shards'}` : ''].filter(Boolean).join(', ')
