// Who shouts what in battle, and when (sound plan Step 4; Tim 14 Dec: "we should hear war cries here and there
// ... words that go with war commands like help me, charge ... to make it sound like you're really in battle"),
// pure. game.ts reports what happens (`BarkEvent`); `pickBark` decides whether someone shouts and which line,
// keeping it sparse: cooldowns per speaker, per line and across the field, a cap on how far from the listener
// voices are spent, and the Battle chatter setting. audio.ts (chat B) plays the line in the speaker's voice
// (`audio.bark`); when a spoken line has no recording yet it answers false and the event's wordless `fallback`
// is tried instead.

// The line ids and voice kinds are chat B's `voice-lines.ts` (not on main yet): the same unions, kept here until it
// lands, then imported from there instead.
export type VoiceLine =
  | 'charge' | 'forward' | 'withMe' | 'takeThem' | 'holdLine' | 'standFast' | 'followMe' | 'yesLord'
  | 'helpMe' | 'onMe' | 'manDown' | 'revive' | 'captainSpotted' | 'warlord' | 'archers' | 'loose'
  | 'gateBreaking' | 'gateOpen' | 'postTaken' | 'postLost' | 'fallBack' | 'regroup'
  | 'cheer' | 'kiai' | 'warCry' | 'roar'
export type VoiceKind = 'ally' | 'foe' | 'brute' | 'warlord' | 'hero'

/** Things that happen in battle that someone may shout about. */
export type BarkEvent =
  | 'push' // a squad starts towards a foe or an objective
  | 'hold' // a squad settles to hold a post or gate
  | 'hurt' // a fighter is low on health or swarmed
  | 'allyDown' // a fighter on this side falls near the speaker
  | 'revive' // the speaker gets a downed hero up
  | 'captain' // the speaker sees a foe captain or hero close
  | 'warlord' // a warlord comes into the fight
  | 'gateBreaking' // the gate the speaker's side is attacking is breaking
  | 'gateOpen' // ... and is through
  | 'postTaken' // the speaker's side takes a post
  | 'postLost' // ... loses one
  | 'volley' // archers loose (foes shout "Loose!", the side under it "Archers!")
  | 'kill' // the speaker kills a foe
  | 'strike' // the speaker lands a heavy blow
  | 'retreat' // the speaker's side falls back
  | 'order' // the player gives an order (the war band answers)
  | 'brute' // a brute or warlord charges in

/** Battle chatter (Sound tab): off, some, lots. */
export type Chatter = 'off' | 'some' | 'lots'

interface Rule {
  /** lines this side can shout (one picked at random) */
  ally: readonly VoiceLine[]
  foe: readonly VoiceLine[]
  /** a wordless line tried when the spoken one has no recording yet */
  fallback: VoiceLine | null
  /** chance someone shouts when it happens (before the chatter setting) */
  chance: number
  /** seconds before this line is heard again anywhere */
  lineGap: number
  /** heard only within this many metres of the listener */
  range: number
  /** big moments get through even when the field is busy */
  priority: boolean
}

export const BARK: { rules: Record<BarkEvent, Rule>; speakerGap: number; fieldGap: number; chatter: Record<Chatter, number> } = {
  rules: {
    push: { ally: ['charge', 'forward', 'withMe', 'takeThem'], foe: ['charge', 'takeThem'], fallback: 'warCry', chance: 0.7, lineGap: 4, range: 45, priority: false },
    hold: { ally: ['holdLine', 'standFast'], foe: ['holdLine'], fallback: null, chance: 0.45, lineGap: 8, range: 35, priority: false },
    hurt: { ally: ['helpMe', 'onMe'], foe: ['helpMe'], fallback: null, chance: 0.55, lineGap: 5, range: 30, priority: false },
    allyDown: { ally: ['manDown'], foe: ['manDown'], fallback: null, chance: 0.4, lineGap: 6, range: 30, priority: false },
    revive: { ally: ['revive'], foe: [], fallback: null, chance: 0.9, lineGap: 3, range: 30, priority: true },
    captain: { ally: ['captainSpotted'], foe: ['captainSpotted'], fallback: null, chance: 0.6, lineGap: 20, range: 40, priority: false },
    warlord: { ally: ['warlord'], foe: ['roar'], fallback: 'roar', chance: 1, lineGap: 15, range: 80, priority: true },
    gateBreaking: { ally: ['gateBreaking'], foe: ['fallBack'], fallback: 'warCry', chance: 1, lineGap: 10, range: 80, priority: true },
    gateOpen: { ally: ['gateOpen', 'charge'], foe: ['fallBack', 'regroup'], fallback: 'warCry', chance: 1, lineGap: 6, range: 80, priority: true },
    postTaken: { ally: ['postTaken', 'cheer'], foe: ['cheer'], fallback: 'cheer', chance: 1, lineGap: 6, range: 60, priority: true },
    postLost: { ally: ['postLost', 'regroup'], foe: [], fallback: null, chance: 0.9, lineGap: 8, range: 60, priority: true },
    volley: { ally: ['archers'], foe: ['loose'], fallback: null, chance: 0.5, lineGap: 7, range: 45, priority: false },
    kill: { ally: ['cheer'], foe: ['cheer'], fallback: null, chance: 0.3, lineGap: 2.5, range: 30, priority: false },
    strike: { ally: ['kiai'], foe: ['kiai'], fallback: null, chance: 0.35, lineGap: 1.2, range: 22, priority: false },
    retreat: { ally: ['fallBack', 'regroup'], foe: ['fallBack'], fallback: null, chance: 0.8, lineGap: 8, range: 45, priority: false },
    order: { ally: ['yesLord'], foe: [], fallback: 'cheer', chance: 1, lineGap: 0.8, range: 60, priority: true },
    brute: { ally: [], foe: ['roar', 'warCry'], fallback: 'roar', chance: 0.6, lineGap: 3, range: 35, priority: false },
  },
  /** one speaker shouts at most this often */
  speakerGap: 5,
  /** anyone on the field at most this often (big moments skip it) */
  fieldGap: 0.9,
  /** chatter setting: chance multiplier (gaps stretch by its inverse) */
  chatter: { off: 0, some: 0.6, lots: 1 },
}

export interface BarkState {
  /** line -> last time heard */
  line: Map<VoiceLine, number>
  /** speaker seed -> last time they shouted */
  speaker: Map<number, number>
  /** last time anyone shouted */
  field: number
}

export function newBarks(): BarkState {
  return { line: new Map(), speaker: new Map(), field: -99 }
}

export interface BarkAsk {
  event: BarkEvent
  /** the speaker's side: 'ally' = the player's side */
  side: 'ally' | 'foe'
  seed: number
  now: number
  /** metres from the listener */
  dist: number
  chatter: Chatter
  /** 0..1 random rolls (passed in so the rule is testable): whether to shout, which line */
  roll: number
  pick: number
}

/**
 * Should someone shout about this, and what? Returns the line (and the fallback to try if it has no recording),
 * or null to stay quiet. Marks the state when it says yes: call `cancelBark` if nothing could be played.
 */
export function pickBark(st: BarkState, a: BarkAsk): { line: VoiceLine; fallback: VoiceLine | null } | null {
  const r = BARK.rules[a.event]
  const k = BARK.chatter[a.chatter]
  if (k <= 0 || a.dist > r.range) return null
  const lines = a.side === 'ally' ? r.ally : r.foe
  if (!lines.length) return null
  if (a.roll >= r.chance * (r.priority ? 1 : k)) return null
  const stretch = r.priority ? 1 : 1 / Math.max(0.2, k)
  if (!r.priority && a.now - st.field < BARK.fieldGap * stretch) return null
  if (a.now - (st.speaker.get(a.seed) ?? -99) < BARK.speakerGap * (r.priority ? 0.3 : stretch)) return null
  const line = lines[Math.min(lines.length - 1, Math.floor(a.pick * lines.length))]
  if (a.now - (st.line.get(line) ?? -99) < r.lineGap * stretch) return null
  st.line.set(line, a.now)
  st.speaker.set(a.seed, a.now)
  st.field = a.now
  return { line, fallback: r.fallback && r.fallback !== line ? r.fallback : null }
}

/** Nothing could be played: let the speaker and the line be used again at once (the field gap stays). */
export function cancelBark(st: BarkState, seed: number, line: VoiceLine): void {
  st.speaker.delete(seed)
  st.line.delete(line)
}

/** Whose voice a fighter has. */
export function voiceKind(o: { hero: boolean; legion: string | null; playerSide: boolean }): VoiceKind {
  if (o.legion === 'warlord') return 'warlord'
  if (o.legion === 'brute') return 'brute'
  if (o.hero) return 'hero'
  return o.playerSide ? 'ally' : 'foe'
}

/** The battle bed's count (audio.battleBed): fighters in a fight within `nearR` of the listener, and beyond. */
export function bedCount(fighting: readonly { d: number }[], nearR = 20): { near: number; far: number } {
  let near = 0
  let far = 0
  for (const f of fighting) {
    if (f.d <= nearR) near++
    else if (f.d <= 120) far++
  }
  return { near, far }
}

/** Old chatter values (missing, wrong) become 'lots'. */
export function normalizeChatter(v: unknown): Chatter {
  return v === 'off' || v === 'some' || v === 'lots' ? v : 'lots'
}
