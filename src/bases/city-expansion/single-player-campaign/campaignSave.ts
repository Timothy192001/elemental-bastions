// What the campaign keeps: stars, best times, looks that are up and rewards that still have to be paid. The rules are
// pure; loadCampaign / saveCampaign are the only I/O (localStorage `elemental-bases-campaign-v1`).
//
// Gold, essence and Shards live elsewhere (the base's profile, the shop's purse), so a reward is first written down here
// as owed and then paid out through a `CampaignVault`. What a full vault has no room for stays owed.
import type { Resources } from '../../core/index.ts'
import { LOOK_SLOTS, baseLookOf, cityPalette, type LookId, type LookSlot, type WornLooks } from './campaignLooks.ts'
import {
  MISSIONS, STAR_IDS, starsHeld, starsOf, type CampaignMission, type MissionId, type MissionResult, type StarId, type Stars,
} from './campaignMissions.ts'

export const CAMPAIGN_KEY = 'elemental-bases-campaign-v1'
export const CAMPAIGN_VERSION = 1

export interface Owed extends Resources {
  shards: number
}

export interface CampaignSave {
  readonly stars: Stars
  /** The quickest win of each mission, in seconds. */
  readonly best: Readonly<Partial<Record<MissionId, number>>>
  readonly worn: WornLooks
  readonly owed: Readonly<Owed>
}

type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})
const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1e9, Math.floor(v))) : 0)

export const hasLook = (stars: Stars, id: LookId): boolean => starsHeld(stars, id).includes('spared')

/** Whatever was stored, made safe: only missions, stars and looks that exist, and no look up that was not won. */
export function normalizeCampaign(value: unknown): CampaignSave {
  const raw = record(value)
  const stars: Partial<Record<MissionId, readonly StarId[]>> = {}
  const best: Partial<Record<MissionId, number>> = {}
  for (const { id } of MISSIONS) {
    const held = record(raw.stars)[id]
    // (without the win there are no other stars)
    if (!Array.isArray(held) || !held.includes('win')) continue
    stars[id] = STAR_IDS.filter((s) => held.includes(s))
    const seconds = whole(record(raw.best)[id])
    if (seconds) best[id] = seconds
  }
  const worn: Partial<Record<LookSlot, LookId>> = {}
  for (const slot of LOOK_SLOTS) {
    const look = baseLookOf(record(raw.worn)[slot])
    if (look?.slot === slot && hasLook(stars, look.id)) worn[slot] = look.id
  }
  const owed = record(raw.owed)
  return { stars, best, worn, owed: { gold: whole(owed.gold), essence: whole(owed.essence), shards: whole(owed.shards) } }
}

export const newCampaign = (): CampaignSave => normalizeCampaign(null)

export interface Recorded {
  save: CampaignSave
  /** Stars this run was worth, and which of them are new. */
  earned: readonly StarId[]
  fresh: readonly StarId[]
}

/** A mission is over. New stars are kept and their rewards owed; stars held already pay nothing again. */
export function recordMission(s: CampaignSave, m: CampaignMission, r: MissionResult): Recorded {
  const earned = starsOf(m, r)
  const held = starsHeld(s.stars, m.id)
  const fresh = earned.filter((x) => !held.includes(x))
  if (!earned.length) return { save: s, earned, fresh }
  const owed = { ...s.owed }
  if (fresh.includes('win')) {
    owed.gold += m.loot.gold
    owed.essence += m.loot.essence
  }
  if (fresh.includes('swift')) owed.shards += m.shards
  const seconds = Math.ceil(r.seconds)
  const best = seconds > 0 ? { ...s.best, [m.id]: Math.min(s.best[m.id] ?? Infinity, seconds) } : s.best
  return { save: { ...s, stars: { ...s.stars, [m.id]: STAR_IDS.filter((x) => held.includes(x) || fresh.includes(x)) }, best, owed }, earned, fresh }
}

/** Puts a won look up, or takes it down again when it is up. The same save when it cannot be. */
export function toggleLook(s: CampaignSave, id: LookId): CampaignSave {
  const look = baseLookOf(id)
  if (!look || !hasLook(s.stars, id)) return s
  const { [look.slot]: now, ...rest } = s.worn
  return { ...s, worn: now === id ? rest : { ...rest, [look.slot]: id } }
}

// ---- storage ----------------------------------------------------------------------------------------------------------

/** The last save the device would not take: kept until the page closes. */
let unsaved: CampaignSave | null = null

/** Never throws, never writes. */
export function loadCampaign(): CampaignSave {
  if (unsaved) return unsaved
  try {
    return normalizeCampaign(JSON.parse(localStorage.getItem(CAMPAIGN_KEY) ?? 'null'))
  } catch {
    return newCampaign() // no storage, or damaged
  }
}

/** False if the device would not take it; it then lasts until the page closes. */
export function saveCampaign(s: CampaignSave): boolean {
  try {
    localStorage.setItem(CAMPAIGN_KEY, JSON.stringify({ version: CAMPAIGN_VERSION, ...s }))
    unsaved = null
  } catch {
    unsaved = s
  }
  return unsaved === null
}

/** The city's colours with the campaign's looks up, for `createCityLandmarksSystem({ palette })`. */
export const campaignPalette = (): ReturnType<typeof cityPalette> => cityPalette(loadCampaign().worn)

// ---- paying out ---------------------------------------------------------------------------------------------------------

/** Where the rewards go. */
export interface CampaignVault {
  /** Puts in what there is room for, and says how much that was. */
  pay(gain: Readonly<Resources>): Readonly<Resources>
  /** False, and nothing changed, if they could not be stored. */
  addShards(n: number): boolean
}

export const isOwed = (o: Readonly<Owed>): boolean => o.gold + o.essence + o.shards > 0

/** Pays what is owed, as far as it fits; what was paid. The debt is struck off before anything is paid, so closing the
 *  page in between can never pay twice. */
export function collectOwed(vault: CampaignVault): Owed {
  const s = loadCampaign()
  const paid: Owed = { gold: 0, essence: 0, shards: 0 }
  if (!isOwed(s.owed)) return paid
  saveCampaign({ ...s, owed: { ...paid } })
  const { gold, essence, shards } = s.owed
  if (gold || essence) {
    const took = vault.pay({ gold, essence })
    paid.gold = Math.min(gold, whole(took.gold))
    paid.essence = Math.min(essence, whole(took.essence))
  }
  if (shards && vault.addShards(shards)) paid.shards = shards
  const left = { gold: gold - paid.gold, essence: essence - paid.essence, shards: shards - paid.shards }
  if (isOwed(left)) saveCampaign({ ...loadCampaign(), owed: left })
  return paid
}

/** "240 gold, 40 essence, 2 Shards"; empty when there is nothing. */
export const owedText = (o: Readonly<Owed>): string =>
  ([['gold', 'gold'], ['essence', 'essence'], ['shards', o.shards === 1 ? 'Shard' : 'Shards']] as const)
    .flatMap(([k, name]) => (o[k] ? [`${o[k].toLocaleString('en-US')} ${name}`] : [])).join(', ')

/** A mission's siege has ended: store it, pay it, and say so, one short piece each. Call it once a siege. */
export function finishMission(m: CampaignMission, r: MissionResult, vault: CampaignVault): string[] {
  const { save, fresh } = recordMission(loadCampaign(), m, r)
  const kept = saveCampaign(save)
  const paid = collectOwed(vault)
  const lines: string[] = []
  if (r.won) lines.push(`${m.name}: ${starsHeld(save.stars, m.id).length} of ${STAR_IDS.length} stars${fresh.length ? '' : ', none new'}`)
  if (isOwed(paid)) lines.push(`campaign reward ${owedText(paid)}`)
  if (fresh.includes('spared')) lines.push(`new base look: ${baseLookOf(m.look)!.name}`)
  const left = loadCampaign().owed
  if (isOwed(left)) lines.push(`${owedText(left)} kept until there is room`)
  if (!kept) lines.push('this device does not keep saves')
  return lines
}
