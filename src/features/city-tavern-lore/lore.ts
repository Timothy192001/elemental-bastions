// The pages of the Chronicle (pure): sixteen short tales, four for each faction, all written for this game.
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'

/** Coins for a page that is found, and once more when a faction's last one is. */
export const REWARD = { page: 5, chapter: 10 } as const

export interface Page {
  /** what the save knows it by: never changed, never used again */
  id: string
  faction: FactionId
  title: string
  text: string
}

/** The order of the chapters. */
export const CHAPTERS: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']

const TALES: Readonly<Record<FactionId, readonly (readonly [id: string, title: string, text: string])[]>> = {
  flame: [
    ['first-coal', 'The First Coal', 'Before Flame had walls it had one coal, carried through a winter of rain in a clay pot. Oru the smith slept with his arms around it. In spring he lit the first forge from it, and every hearth in the city was lit from that forge. Ask for a light here and nobody will refuse you. It is the same fire.'],
    ['obelisk', 'Why the Obelisk Is Split', 'The masons wept when the Forge Obelisk cracked on its first night. Marshal Senna only laughed and had molten iron poured into the wound. "Now it has a heart," she said. Recruits lay a palm on the warm seam before a fight, to remember that a thing can break and burn brighter for it.'],
    ['quiet-drill', 'The Quiet Drill', 'Strangers think Flame teaches anger. The first lesson is a candle, an arm\'s length away. You strike at it until the flame leans but does not go out. Most need a year. Old Tavik needed three, and he was the one they sent to hold the gate alone.'],
    ['ember-debt', 'The Ember Debt', 'When frost took the harvest, Tide sent ice boats full of grain and asked for nothing. Flame does not like to owe. Each midwinter a rider still leaves a lit lantern on Tide\'s shore. Tide has never let one go out, and neither city will say who is in debt now.'],
  ],
  tide: [
    ['two-crests', 'Two Crests', 'Two sisters led the first boats, and they never agreed. Maren wanted the open sea, Thessa the sheltered bay. So they built where a wave breaks in both directions, and each called it a victory. That is why Tide\'s emblem has two crests, and why its councils run late.'],
    ['spire-sings', 'The Spire Sings', 'On still nights the Glacier Spire hums. The scholars say it is ice settling. The fishers say it is counting boats. One autumn it fell silent, and the whole harbour rowed out in the dark without being asked. They found the last boat in time. Nobody argues with the fishers now.'],
    ['patient-lesson', 'The Patient Lesson', 'A pupil asked how water beats stone. The teacher put a pebble under a dripping eave and went in to supper. Eleven years later the pupil, a teacher herself by then, sent the pebble back with a hole through it. She wears its twin on a cord, and she has never lost her temper in a duel.'],
    ['empty-chair', 'The Empty Chair', 'At every table in Tide one chair stays empty. It belongs to whoever the sea brings in next. It has held shipwrecked traders, a lost Gale messenger, and once a Flame captain who had come to raid the place. He stayed for the soup. His grandchildren run the ferry.'],
  ],
  stone: [
    ['keystone', 'The Split Keystone', 'The first arch of Stone fell twice. The third time the builder Brannoc cut the keystone in two and set the halves to lean on each other. It has stood ever since. When two people here cannot agree, they are walked under that arch and told to look up.'],
    ['colossi', 'Names of the Colossi', 'The two giants of the Bastion have names, but only the masons know them. A mason whispers one to each apprentice on the day they stop counting hammer blows. It is said the giants were carved from life: a baker and her brother, who held a bridge until everyone was over.'],
    ['garden', 'A Garden on the Wall', 'Behind the third merlon grows a bean plant. A bored sentry named Pell put it there, and orders came to remove it. The next watch watered it instead. That was ninety years ago. In a siege the wall\'s captain checks the gate, the stores and the beans, in that order.'],
    ['slow-word', 'The Slow Word', 'Stone keeps no written treaties. A promise is spoken once, aloud, with one hand on the ground. It is slow, and visitors find it quaint. Then they learn that in four hundred years only one was ever broken, and that the man\'s own family still sweeps the square to make up for it.'],
  ],
  gale: [
    ['bell-tower', 'The Bell Without a Rope', 'The great bell of the Wind Bell Tower has no rope. It rings when the wind likes, so no hour in Gale is ever quite sixty minutes long. Travellers complain. Gale answers that nobody was ever late here, and pours them something to drink until the bell agrees.'],
    ['kite-road', 'The Kite Road', 'The city was founded by a kite. Little Pim let go of the string, and the whole caravan ran after it, for her mother had sewn their map into the tail. It came down on this hill. They read the map, saw that they were nowhere on it, and decided to stay.'],
    ['featherfall', 'Featherfall', 'To earn the teal sash you climb the tower with a feather and drop it. Then you go down, by any way you like, and catch it before it lands. The stairs are too slow. The record belongs to a cook called Wim, who will not say how, and walks with a small limp.'],
    ['four-winds', 'Four Winds, One Table', 'This board was Gale\'s idea. After the long war each city sent one storyteller to the same tavern, sure that theirs would win. By morning they had traded every tale they had. The bill was never paid. It hangs behind the last page, signed by Flame, Tide, Stone and Gale.'],
  ],
}

export const PAGES: readonly Page[] = CHAPTERS.flatMap((faction) => TALES[faction].map(([id, title, text]) => ({ id: `${faction}-${id}`, faction, title, text })))

export const pagesOf = (faction: FactionId): readonly Page[] => PAGES.filter((p) => p.faction === faction)
export const nameOf = (faction: FactionId): string => FACTION_NAMES[faction]

/** The page the Chronicle opens at in a faction's city: the first one not found, of its own chapter if there is one. */
export function openingPage(faction: FactionId, found: ReadonlySet<string>): number {
  const at = (some: (p: Page) => boolean): number => PAGES.findIndex(some)
  const own = at((p) => p.faction === faction && !found.has(p.id))
  if (own >= 0) return own
  const any = at((p) => !found.has(p.id))
  return any >= 0 ? any : at((p) => p.faction === faction)
}

/** All the Coins there are in it. */
export const ALL_COINS = PAGES.length * REWARD.page + FACTION_IDS.length * REWARD.chapter
