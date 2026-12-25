// The quest book on this device, and the pay: Mastery Coins into the one wallet of src/progression, looks into the shop.
// Nothing here throws.
import { PROFILE_KEY } from '../../bases/integration/stage2/profile.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { readProgression, saveProgression } from '../../progression/store.ts'
import { itemOf, type ShopItem } from '../../shop/catalog.ts'
import { dayOf, isWorn } from '../../shop/economy.ts'
import { buy, getShop, readShop, unwear, wear } from '../../shop/store.ts'
import { finish, forgedOn, normalizeBook, turnTo, type Book, type QuestId, type Reward } from './rules.ts'

export const BOOK_KEY = 'eb_daily_quests_v1'

/** What the device would not store: kept until the page closes, so that nothing pays twice. */
let unsaved: Book | null = null

/** Today's page. Read anew each time: another tab may have played. */
export function loadBook(now = new Date()): Book {
  let b = unsaved
  if (!b) {
    try {
      b = normalizeBook(JSON.parse(localStorage.getItem(BOOK_KEY) ?? 'null'))
    } catch {
      b = normalizeBook(null)
    }
  }
  return turnTo(b, dayOf(now))
}

function saveBook(b: Book): void {
  try {
    localStorage.setItem(BOOK_KEY, JSON.stringify(b))
    unsaved = null
  } catch {
    unsaved = b
  }
}

const addCoins = (n: number): void => {
  const p = readProgression()
  saveProgression({ ...p, coins: p.coins + n })
}

/** Gives a look. The shop only knows buying, so its price is put into the purse first; what was worn stays on. */
function give(look: ShopItem): void {
  const was = readShop().worn[look.el][look.slot]
  addCoins(look.price)
  if (!buy(look.id)) return // (owned since: its price is the present)
  if (was) wear(was)
  else unwear(look.el, look.slot)
}

/** Enters a quest and pays it: kept first and paid second. Null if it was done already. */
export function complete(id: QuestId, faction: FactionId, now = new Date()): Reward | null {
  const done = finish(loadBook(now), id, faction, readShop().owned)
  if (!done) return null
  saveBook(done.book)
  addCoins(done.reward.coins)
  if (done.reward.look) give(done.reward.look)
  return done.reward
}

/** The look earned last, while it is not worn. */
export function unworn(b: Book): ShopItem | null {
  const i = itemOf(b.look)
  return i && getShop().owned.includes(i.id) && !isWorn(getShop(), i) ? i : null
}

export { wear }
export const ownedLooks = (): readonly string[] => getShop().owned

let forgeRaw: string | null | undefined
let forge = 0
/** All tiers forged. Cheap to ask: read through only when the profile has changed. */
export function forged(): number {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(PROFILE_KEY)
  } catch {
    /* no storage */
  }
  if (raw !== forgeRaw) {
    forgeRaw = raw
    forge = forgedOn(raw)
  }
  return forge
}
