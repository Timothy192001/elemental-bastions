// What the player's commander calls out in a siege, and how often. Pure. Every caption is original. It opens with the
// words that are really spoken: the game's own recorded orders (`src/game/voice-lines.ts`), always in the same voice.
import type { Speaker, VoiceLine } from '../../../game/voice-lines.ts'
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'
import type { Rank, SiegeMoment } from './moments.ts'

export type SiegeSide = 'attacker' | 'defender'

/** Orders the player gives, by the names of `../commands`. */
export type SiegeOrder =
  | 'shield-march' | 'scatter' | 'flank-left' | 'flank-right'
  | 'focus-turrets' | 'attack-wall' | 'regroup' | 'follow-hero'

export interface Bark {
  voice: VoiceLine
  /** The words of the recording ('' for a wordless one), and what the caption adds. */
  say: string
  more: readonly string[]
}

export interface CalloutRule {
  rank: Rank
  /** Seconds before the same callout again. */
  gap: number
  attacker?: Bark
  defender?: Bark
}

const bark = (voice: VoiceLine, say: string, ...more: string[]): Bark => ({ voice, say, more })

/** A speaker's seed picks the recorded voice (seed % 3) and, being even, always speaks the word "Charge!". */
export const COMMANDERS: Readonly<Record<SiegeSide, Speaker>> = {
  attacker: { kind: 'hero', seed: 900_000 },
  defender: { kind: 'hero', seed: 900_002 },
}

export const CALLOUTS: Readonly<Partial<Record<SiegeMoment, CalloutRule>>> = {
  stage1: {
    rank: 3, gap: 20,
    attacker: bark('forward', 'Forward!', 'Three roads, one wall. Pick yours and break it.', 'That wall does not see tomorrow.'),
    defender: bark('holdLine', 'Hold your ground!', 'Let them spend themselves on our walls.', 'Every turret, every soul: this is our home.'),
  },
  stage2: {
    rank: 3, gap: 20,
    attacker: bark('charge', 'Charge!', 'The Citadel is ahead. Leave no post standing.', 'Through the yard and up the steps!'),
    defender: bark('standFast', 'Stand your ground!', 'The Citadel is all we have left.', 'No further than this. Not one step.'),
  },
  march: {
    rank: 2, gap: 15,
    attacker: bark('withMe', 'With me!', 'Shields up, and walk as one.', 'Shoulder to shoulder. Match the drum.'),
    defender: bark('loose', 'Release!', 'They hide behind a shield. Wear it down!', 'One shield, one target. Everything on it!'),
  },
  shieldBroken: {
    rank: 2, gap: 12,
    attacker: bark('regroup', 'Regroup!', 'The shield is gone. Close the gaps!', 'No cover now. Keep your feet moving!'),
    defender: bark('takeThem', 'Take them down!', 'Their shield is broken!', 'They are in the open now!'),
  },
  turretFire: {
    rank: 0, gap: 40,
    attacker: bark('standFast', 'Stand fast!', 'The turrets have our range.', 'Their turrets are awake. Watch the sky.'),
  },
  turretDown: {
    rank: 1, gap: 9,
    attacker: bark('forward', 'Forward!', 'One turret less to fear.', 'That turret has fired its last. Use the gap!'),
    defender: bark('holdLine', 'Hold your ground!', 'We lost a turret. Cover that road!', 'A turret is down. The others must answer!'),
  },
  squadDown: {
    rank: 1, gap: 12,
    attacker: bark('manDown', 'Man down!', 'A whole squad is gone. Make it count.', 'We lost a squad. Spread the rest out.'),
    defender: bark('takeThem', 'Take them down!', 'One squad has fallen. Now the next.', 'They are thinning. Do not let up!'),
  },
  atWall: {
    rank: 1, gap: 15,
    attacker: bark('takeThem', 'Take them!', 'We are at the wall. Tear it open!', 'Hands on the stone! Bring it down!'),
    defender: bark('standFast', 'Stand your ground!', 'They have reached the wall!', 'They are under our feet. Throw them back!'),
  },
  wallCrack: {
    rank: 1, gap: 14,
    attacker: bark('charge', 'Charge!', 'The wall is splitting. Strike the crack!', 'It is giving. Once more, together!'),
    defender: bark('holdLine', 'Hold your ground!', 'The wall is cracking. Get behind it!', 'That section will not last. Be ready!'),
  },
  postCleared: {
    rank: 2, gap: 6,
    attacker: bark('postTaken', 'Post taken!', 'On to the next.', 'The way up is shorter now.'),
    defender: bark('postLost', 'The post is lost!', 'Back to the next one!', 'Make them pay for the next!'),
  },
  won: {
    rank: 3, gap: 20,
    attacker: bark('cheer', '', 'The Citadel is ours. Raise the banner!', 'It is done. Let them hear us at home!'),
    defender: bark('cheer', '', 'The walls held. So did you.', 'They are leaving. The Citadel stands!'),
  },
  lost: {
    rank: 3, gap: 20,
    attacker: bark('fallBack', 'Fall back!', 'We know their walls now. Next time.', 'Bring everyone home. This is not the end.'),
    defender: bark('regroup', 'Form up! Regroup!', 'Walls can be raised again.', 'We rebuild, and higher.'),
  },
}

/** A breach is called by faction: what the attackers' element did, as each side sees it. */
export const BREACH_CALLS: Readonly<Record<SiegeSide, { voice: VoiceLine; say: string; by: Readonly<Record<FactionId, string>> }>> = {
  attacker: {
    voice: 'gateOpen', say: "It's open! Go!",
    by: {
      stone: 'Their stone answers to us now.',
      flame: 'Through the smoke, before it clears!',
      tide: 'The ice did its work. Pour in!',
      gale: 'The wind has made our door.',
    },
  },
  defender: {
    voice: 'fallBack', say: 'Back! Fall back!',
    by: {
      stone: 'They shook the wall apart!',
      flame: 'They burned a way through!',
      tide: 'They froze the wall and broke it!',
      gale: 'The storm tore the wall open!',
    },
  },
}

export const BREACH_RULE = { rank: 3, gap: 8 } as const

/** The answer to an order. Only an attacker gives them. */
export const ORDER_CALLS: Readonly<Record<SiegeOrder, Bark>> = {
  'shield-march': CALLOUTS.march!.attacker!,
  scatter: bark('forward', 'Forward!', 'Spread out. Give them no crowd to aim at.'),
  'flank-left': bark('forward', 'Forward!', 'Take the left road.'),
  'flank-right': bark('forward', 'Forward!', 'Take the right road.'),
  'focus-turrets': bark('takeThem', 'Take them!', 'Turrets first. All eyes on one.'),
  'attack-wall': bark('charge', 'Charge!', 'To the nearest wall!'),
  regroup: bark('regroup', 'Regroup!', 'Break off and gather here.'),
  'follow-hero': bark('followMe', 'Follow me!', 'Stay close.'),
}

export const CALL_RULES = {
  /** Seconds a caption stays, and the quiet kept after a callout; a more important one waits only `cut`. */
  show: 3.2,
  quiet: 3,
  cut: 0.9,
  /** One callout may wait this long for its turn; after that it is old news. */
  wait: 2.5,
} as const

/** A callout as it is made: for the screen, and the recording to play. */
export interface Callout {
  speaker: string
  text: string
  voice: VoiceLine
  who: Speaker
  /** Seconds to show it. */
  seconds: number
  rank: Rank
}

/** Decides what is called out. `ask` with what happened, `next` once a tick for what is to be said now. */
export class Calls {
  private readonly said = new Map<string, number>()
  private readonly turn = new Map<string, number>()
  private pending: Callout | null = null
  private pendingKey = ''
  private pendingAt = 0
  private lastAt = -99
  private lastRank: Rank = 0
  readonly side: SiegeSide
  readonly own: FactionId
  readonly attackers: FactionId

  constructor(side: SiegeSide, own: FactionId, attackers: FactionId) {
    this.side = side
    this.own = own
    this.attackers = attackers
  }

  moment(m: SiegeMoment, now: number): void {
    if (m === 'breach' || m === 'gateBreach') {
      const b = BREACH_CALLS[this.side]
      this.ask('breach', BREACH_RULE.rank, BREACH_RULE.gap, b.voice, b.say, b.by[this.attackers], now)
      return
    }
    const r = CALLOUTS[m]
    const b = r?.[this.side]
    if (r && b) this.pick(m, r.rank, r.gap, b, now)
  }

  order(o: SiegeOrder, now: number): void {
    // a march is called once, whether the order or its setting off comes first
    this.pick(o === 'shield-march' ? 'march' : o, 2, o === 'shield-march' ? CALLOUTS.march!.gap : 2, ORDER_CALLS[o], now)
  }

  next(now: number): Callout | null {
    const c = this.pending
    if (!c) return null
    if (now - this.pendingAt > CALL_RULES.wait) {
      this.pending = null
      return null
    }
    if (now - this.lastAt < (c.rank > this.lastRank ? CALL_RULES.cut : CALL_RULES.quiet)) return null
    this.pending = null
    this.lastAt = now
    this.lastRank = c.rank
    this.said.set(this.pendingKey, now)
    return c
  }

  private pick(key: string, rank: Rank, gap: number, b: Bark, now: number): void {
    const n = this.turn.get(key) ?? 0
    if (this.ask(key, rank, gap, b.voice, b.say, b.more[n % b.more.length], now)) this.turn.set(key, n + 1)
  }

  private ask(key: string, rank: Rank, gap: number, voice: VoiceLine, say: string, more: string, now: number): boolean {
    if (now - (this.said.get(key) ?? -99) < gap) return false
    // the one that waits is kept unless this one matters more, or it is too old to be said
    if (this.pending && now - this.pendingAt <= CALL_RULES.wait && this.pending.rank >= rank) return false
    this.pending = {
      speaker: `${FACTION_NAMES[this.own]} Commander`,
      text: say ? `${say} ${more}` : more,
      voice, rank, who: COMMANDERS[this.side], seconds: CALL_RULES.show,
    }
    this.pendingKey = key
    this.pendingAt = now
    return true
  }
}
