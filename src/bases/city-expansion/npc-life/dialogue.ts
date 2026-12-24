// What the people say (pure). Every faction has its own way of talking and every trade its own worries; {words} are
// filled in from the base. The same `pick` always gives the same line.
import { FACTION_NAMES, makeRng, type FactionId } from '../../core/index.ts'
import { BASE_THEMES } from '../../layout/index.ts'
import type { CityNews, NpcRole } from './types.ts'

type Lines = readonly string[]
type PerRole = Readonly<Record<NpcRole, Lines>>

/** What somebody calls out when the player comes up. */
const GREETINGS: Readonly<Record<FactionId, PerRole>> = {
  stone: {
    blacksmith: ['Mind the anvil, Commander. It was here first.', 'Slow heat, heavy hammer. What do you need?'],
    sergeant: ['Feet flat, back straight. That goes for you too, Commander.', 'Stand like the hill stands. Good. Now talk.'],
    market: ['Fair weight, fair price. Quarry rules.', 'Come in off the slabs, Commander. The scales are level.'],
    scout: ['Nothing on the road but dust. I like dust.', 'The wall is quiet. I have my hand on it.'],
    citizen: ['Steady days, Commander.', 'My grandmother laid the slab you are standing on.', 'Good ground under us today.'],
  },
  flame: {
    blacksmith: ['Stand closer, the forge does not bite. Much.', 'Hot iron waits for nobody. Speak while I work!'],
    sergeant: ['You are late! No, you are early. Either way, stand up straight!', 'I want sparks from these recruits, and I get smoke.'],
    market: ['Prices are like coals, Commander: pick them up quickly.', 'You have the look of somebody about to buy something.'],
    scout: ['I saw a glow on the ridge. It was sunrise. I watched it anyway.', 'Braziers lit, eyes open. Let them try us.'],
    citizen: ['Warm hearth to you, Commander!', 'The ash is light today. Good washing weather.', 'My boy wants to join your front rank. He is six.'],
  },
  gale: {
    blacksmith: ['Light steel, Commander. If you feel the weight, I did it wrong.', 'Hear that ring? That is a blade with no lies in it.'],
    sergeant: ['Quiet feet! I could hear you from the terrace.', 'A squad should turn like a flock. Mine turns like furniture.'],
    market: ['The wind brings the traders, and I bring the bargains.', 'Silk, reed and rope today, Commander. Touch, do not tug.'],
    scout: ['Wind from the west. It would carry a drum three miles, and I hear none.', 'You can see tomorrow from up there, on a clear day.'],
    citizen: ['Fair winds, Commander.', 'Hold on to your hood, it is brisk by the gate.', 'The chimes knew you were coming.'],
  },
  tide: {
    blacksmith: ['Quench it slowly and it lasts a lifetime. Same with tempers.', 'Mind the trough, Commander. It is colder than it looks.'],
    sergeant: ['A line should come in like the sea. Together, and again.', 'Calm first, then speed. We are still working on calm.'],
    market: ['Everything that floats in ends up on my scales.', 'Low water, low prices. You chose your hour well.'],
    scout: ['Clear to the horizon. The gulls would tell me first.', 'Fog at dawn, gone by the second bell. All quiet.'],
    citizen: ['Smooth waters, Commander.', 'The canals are clear enough to drink from this week.', 'We saved you a place by the landing.'],
  },
}

/** How the base is coming along: small, grown, great. */
const GROWTH: Readonly<Record<NpcRole, readonly [Lines, Lines, Lines]>> = {
  blacksmith: [
    ['Level {level}, and one bellows between us. We start small and we hit hard.'],
    ['Level {level} already. I have had to hang a second row of tools.'],
    ['Level {level}. Smiths in other cities ask me what it is like. I tell them: loud.'],
  ],
  sergeant: [
    ['{base} is level {level}. Small yard, small squad, no excuses.'],
    ['Level {level}. I can finally shout at a whole company at once.'],
    ['Level {level}! When this garrison marches, the cups rattle in {citadel}.'],
  ],
  market: [
    ['A level {level} base, three stalls and a dream. I have started with less.'],
    ['Level {level}, and the carts come without being asked. That is how you know.'],
    ['Level {level}. Merchants fight over a place on this square now. Politely.'],
  ],
  scout: [
    ['At level {level} I can walk the whole wall before my tea goes cold.'],
    ['Level {level}. The wall is long enough now that I pack lunch.'],
    ['Level {level}. From out there {base} looks like a mountain with windows.'],
  ],
  citizen: [
    ['Only level {level}, but it is ours. You can feel it filling up.'],
    ['Level {level}! There were three houses here when we came.'],
    ['Level {level}. My cousin did not believe me until they saw {citadel}.'],
  ],
}

const VICTORY: Readonly<Record<NpcRole, Lines>> = {
  blacksmith: ['I heard about the siege. You are bringing the blades back blunt, so it must have gone well.', 'We won, and the steel held. I slept like a stone for once.'],
  sergeant: ['That siege was nearly tidy, Commander. From me that is a song.', 'We won! I allowed cheering. Briefly.'],
  market: ['A siege won, and the whole square is in a buying mood. Win more of them.', 'They toasted you at every stall last night. I sold the cups.'],
  scout: ['I watched them run from the siege. I counted. It took a while.', 'After that victory the road has been very polite.'],
  citizen: ['You won! We heard the horns from {citadel}.', 'The children play at your siege now. Nobody wants to be the other side.'],
}
const STREAK: Lines = ['{wins} sieges won in a row! They will be telling this one for years.', '{wins} in a row, Commander. Even {citadel} looks taller.']
const DEFEAT: Readonly<Record<NpcRole, Lines>> = {
  blacksmith: ['We lost that siege. Good. Now I know which rivets to double.'],
  sergeant: ['We lost one. We drill, we eat, we go again. In that order.'],
  market: ['A siege lost is dear, but it is not the shop. We are still open.'],
  scout: ['They got the better of us in that siege. They will not find the same wall twice.'],
  citizen: ['We heard about the siege. We are still here, and so are you.'],
}

const OFFER: Readonly<Record<NpcRole, Lines>> = {
  blacksmith: ['I have a job, if your hands are free: {task}.', 'The fire is hot and I am short of help. {task}, would you?'],
  sergeant: ['Orders for today, Commander: {task}. Do it properly.', 'I need one thing from you before sundown. {task}.'],
  market: ['A small matter of business: {task}. I pay on the nail.', 'Do the square a kindness: {task}. There is coin in it.'],
  scout: ['There is something I would sleep better for: {task}.', 'If you have an hour: {task}. The wall will thank you.'],
  citizen: ['We put a little together between us. {task}, and it is yours.', 'It would mean a lot to the street: {task}.'],
}
const WAITING: Readonly<Record<NpcRole, Lines>> = {
  blacksmith: ['Not done yet: {progress} of {goal}. Iron is patient. I am not.'],
  sergeant: ['{progress} of {goal}. I can count, Commander. Carry on.'],
  market: ['{progress} of {goal} on my ledger. The purse is ready when you are.'],
  scout: ['{progress} of {goal} so far. I will keep watch meanwhile.'],
  citizen: ['{progress} of {goal}! We are all keeping count.'],
}
const READY: Readonly<Record<NpcRole, Lines>> = {
  blacksmith: ['Done, and done well. Take your pay before I find a flaw.'],
  sergeant: ['Finished? Ha! Paid in full, and not one word of praise. Good work.'],
  market: ['The scales say we owe you. I never argue with the scales.'],
  scout: ['I saw it all from up there. You have earned this.'],
  citizen: ['You did it! Here, we all chipped in.'],
}
const THANKS: Readonly<Record<FactionId, Lines>> = {
  stone: ['Set in stone, then. We are square.', 'Solid work. The hill remembers.'],
  flame: ['Ha! Spend it while it is warm.', 'That is how you keep a fire going!'],
  gale: ['Light work, light heart. Go well.', 'Off you go, then. The wind is with you.'],
  tide: ['What goes out comes back. Thank you.', 'Smoothly done. Come by with the next tide.'],
}
const FINISHED: Readonly<Record<NpcRole, Lines>> = {
  blacksmith: ['No more work from me today. Come back tomorrow, the fire keeps.'],
  sergeant: ['You are dismissed until morning. That was a compliment.'],
  market: ['Our books are closed for today. New business in the morning.'],
  scout: ['Nothing more from me. Get some rest, I have the watch.'],
  citizen: ['You have done plenty for us today, Commander.'],
}

export type Topic = 'greeting' | 'growth' | 'siege' | 'offer' | 'waiting' | 'ready' | 'thanks' | 'finished'

export interface LineRequest {
  faction: FactionId
  role: NpcRole
  topic: Topic
  news: CityNews
  /** ms, for what counts as recent */
  now: number
  /** Any whole number; the same one gives the same line. */
  pick: number
  bounty?: { detail: string; progress: number; goal: number }
}

/** A siege is talked about for this long (ms). */
export const SIEGE_TALK_MS = 48 * 3_600_000

/** The last siege still talked about, and how many were won in a row up to it. */
export function siegeTalk(news: CityNews, now: number): { won: boolean; wins: number } | null {
  const all = (news.sieges ?? []).filter((s) => Number.isFinite(s.at) && s.at <= now).sort((a, b) => b.at - a.at)
  if (!all.length || now - all[0].at > SIEGE_TALK_MS) return null
  const lost = all.findIndex((s) => !s.won)
  return { won: all[0].won, wins: lost < 0 ? all.length : lost }
}

function linesFor(q: LineRequest): Lines {
  switch (q.topic) {
    case 'greeting': return GREETINGS[q.faction][q.role]
    case 'growth': return GROWTH[q.role][q.news.baseLevel >= 7 ? 2 : q.news.baseLevel >= 4 ? 1 : 0]
    case 'siege': {
      const s = siegeTalk(q.news, q.now)
      return !s ? GREETINGS[q.faction][q.role] : !s.won ? DEFEAT[q.role] : s.wins >= 3 ? STREAK : VICTORY[q.role]
    }
    case 'offer': return OFFER[q.role]
    case 'waiting': return WAITING[q.role]
    case 'ready': return READY[q.role]
    case 'thanks': return THANKS[q.faction]
    case 'finished': return FINISHED[q.role]
  }
}

const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)

export function lineFor(q: LineRequest): string {
  const lines = linesFor(q)
  const theme = BASE_THEMES[q.faction]
  const words: Record<string, string> = {
    level: String(q.news.baseLevel),
    base: theme.baseName,
    citadel: theme.citadelName.replace(/^The /, 'the '),
    faction: FACTION_NAMES[q.faction],
    wins: String(siegeTalk(q.news, q.now)?.wins ?? 0),
    task: q.bounty ? lower(q.bounty.detail) : '',
    progress: String(q.bounty?.progress ?? 0),
    goal: String(q.bounty?.goal ?? 0),
  }
  const line = lines[Math.abs(Math.floor(q.pick)) % lines.length].replace(/\{(\w+)\}/g, (_, w: string) => words[w] ?? '')
  // a sentence begins with a capital, also when a filled-in word begins it
  return line.replace(/(^|[.!?] )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
}

/** What somebody says as the player walks up: mostly hello, now and then the news. */
export function greetingTopic(news: CityNews, now: number, pick: number): Topic {
  const k = Math.abs(Math.floor(pick)) % 3
  if (k === 1 && siegeTalk(news, now)) return 'siege'
  return k === 2 ? 'growth' : 'greeting'
}

const NAMES: Readonly<Record<FactionId, Lines>> = {
  stone: ['Brannoc', 'Odrun', 'Hesk', 'Marrel', 'Tolvar', 'Gritta', 'Dunmar', 'Pell', 'Corrin', 'Ashlar', 'Vess', 'Torbin', 'Quern', 'Haldis'],
  flame: ['Cindra', 'Varek', 'Ember', 'Tarn', 'Rhosk', 'Ilka', 'Sorrel', 'Brand', 'Kessa', 'Dorrun', 'Pyra', 'Garrick', 'Tinder', 'Maro'],
  gale: ['Wrenna', 'Alto', 'Sefi', 'Liss', 'Corvane', 'Pipit', 'Halden', 'Merle', 'Tavi', 'Isolde', 'Fenn', 'Swift', 'Ariel', 'Brisa'],
  tide: ['Maren', 'Osk', 'Nerys', 'Calder', 'Brine', 'Lorne', 'Seela', 'Wade', 'Isla', 'Tarrin', 'Morwen', 'Finch', 'Pelle', 'Rill'],
}

/** `n` different names, the same for the same seed. */
export function namesFor(faction: FactionId, seed: number, n: number): string[] {
  const rng = makeRng(Math.imul(seed | 0, 2654435) ^ 77)
  const left = [...NAMES[faction]]
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    if (!left.length) left.push(...NAMES[faction].map((s) => `${s} ${'the Younger'}`))
    out.push(left.splice(Math.floor(rng() * left.length), 1)[0])
  }
  return out
}
