// What the loading screen teaches while it is up: walking the city, and holding its upper walls. Pure.
import type { FactionId } from '../../core/index.ts'

export type TipTopic = 'city' | 'walls'

export interface CinematicTip {
  topic: TipTopic
  text: string
  /** only for a player with a keyboard, or only for one on a touch screen */
  hands?: 'keys' | 'touch'
}

export const TOPIC_NAMES: Readonly<Record<TipTopic, string>> = { city: 'Walk your city', walls: 'Hold the walls' }

export const CITY_TIPS: readonly CinematicTip[] = [
  { topic: 'city', hands: 'keys', text: 'Walk with W A S D, hold Shift to run, and drag to look around.' },
  { topic: 'city', hands: 'keys', text: 'Walk up to a building and press E to go in.' },
  { topic: 'city', hands: 'touch', text: 'Your left thumb walks, your right thumb looks around.' },
  { topic: 'city', hands: 'touch', text: 'Walk up to a building and tap its prompt to go in.' },
  { topic: 'city', text: 'The War Gate asks one question: attack a rival city, or defend your own?' },
  { topic: 'city', text: 'Stop at the Training Ground before a siege and train new soldiers for your army.' },
  { topic: 'city', text: 'The Blacksmith forges the weapons and armour your hero carries into battle.' },
]

export const WALL_TIPS: readonly CinematicTip[] = [
  { topic: 'walls', text: 'Take the stairs to the upper wall. Throws from up there reach further.' },
  { topic: 'walls', text: 'Step behind a merlon when shots come in. Masonry stops them.' },
  { topic: 'walls', text: 'Give the order Man Cannons and your soldiers will serve the guns for you.' },
  { topic: 'walls', text: 'Forward Sally opens the gate. Lockdown Gate shuts it, once your own people are through.' },
  { topic: 'walls', text: 'Rams first: Focus Breachers has your soldiers shoot them, and strike the back line.' },
]

export const FACTION_TIPS: Readonly<Record<FactionId, readonly CinematicTip[]>> = {
  flame: [
    { topic: 'walls', text: 'Flame’s cannon leaves burning slag where it lands. Aim for the ground they must cross.' },
    { topic: 'city', text: 'Flame strikes hardest of all, but is slow to recover. Spend gold on your walls.' },
  ],
  tide: [
    { topic: 'walls', text: 'Tide’s frost cannon freezes a crowd, then slows it. Fire it first, and throw second.' },
    { topic: 'city', text: 'Tide outlasts its foes with high Health and Recovery. A long siege suits you.' },
  ],
  stone: [
    { topic: 'walls', text: 'Stone’s cannon splits its boulder into shards. It is at its best against tight ranks.' },
    { topic: 'city', text: 'Stone holds the line with high Defense, but gives up Agility. Let them come to you.' },
  ],
  gale: [
    { topic: 'walls', text: 'Gale’s cannon throws a crowd back. Save it for the moment they reach the gate.' },
    { topic: 'city', text: 'Gale is the quickest on its feet. Do not let it be pinned down.' },
  ],
}

/** The tips for one visit: city and walls by turns, the faction's own among the first, a new order for each `roll` (0..1). */
export function tipsFor(faction: FactionId, touch: boolean, roll: number): CinematicTip[] {
  const hands = touch ? 'touch' : 'keys'
  const fits = (t: CinematicTip) => !t.hands || t.hands === hands
  const row = (topic: TipTopic, common: readonly CinematicTip[]): CinematicTip[] => {
    const list = common.filter(fits)
    const from = Math.min(list.length - 1, Math.floor(roll * list.length))
    const turned = [...list.slice(from), ...list.slice(0, from)]
    return [turned[0], ...FACTION_TIPS[faction].filter((t) => t.topic === topic), ...turned.slice(1)]
  }
  const rows = [row('city', CITY_TIPS), row('walls', WALL_TIPS)]
  if (roll >= 0.5) rows.reverse()
  const out: CinematicTip[] = []
  for (let i = 0; i < Math.max(rows[0].length, rows[1].length); i++) for (const r of rows) if (r[i]) out.push(r[i])
  return out
}
