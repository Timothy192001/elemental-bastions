// The campaign map by itself: ?faction=tide&stars=14 (that many stars held, easiest missions first; it overwrites this
// browser's campaign save), &vault=100 (room for that much gold), &blocked=1, &keep=1 (leaves the save as it is).
// A siege is not played here: `campaignLab.end({ won: true, seconds: 100, sent: 10, fallen: 1 })` ends the last one launched.
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import {
  MISSIONS, STAR_IDS, createCampaignMap, finishMission, loadCampaign, normalizeCampaign, saveCampaign,
  type CampaignMission, type MissionResult, type SiegePreset,
} from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? ('stone' as FactionId)
if (!q.has('keep')) {
  let n = Number(q.get('stars') ?? 0)
  // a first star everywhere before the second and third
  const stars: Record<string, string[]> = {}
  for (const tier of [0, 4, 8]) for (const s of STAR_IDS) for (const m of MISSIONS.slice(tier, tier + 4)) if (n-- > 0) (stars[m.id] ??= []).push(s)
  saveCampaign(normalizeCampaign({ stars, best: Object.fromEntries(Object.keys(stars).map((id) => [id, 171])) }))
}

const purse = { gold: 0, essence: 0, shards: 0, room: Number(q.get('vault') ?? Infinity) }
const launched: { preset: SiegePreset; mission: CampaignMission }[] = []
const vault = {
  pay(gain: { gold: number; essence: number }) {
    const gold = Math.min(gain.gold, purse.room - purse.gold)
    purse.gold += gold
    purse.essence += gain.essence
    return { gold, essence: gain.essence }
  },
  addShards(n: number) {
    purse.shards += n
    return true
  },
}
const map = createCampaignMap({ vault, onLaunch: (preset, mission) => launched.push({ preset, mission }), blocked: () => (q.has('blocked') ? 'Train fighters first' : null) })
map.open(faction)

const campaignLab = {
  map, purse, launched, faction, load: loadCampaign,
  open: (id?: CampaignMission['id']) => map.open(faction, id),
  end: (r: MissionResult) => finishMission(launched[launched.length - 1].mission, r, vault),
}
declare global {
  interface Window { campaignLab: typeof campaignLab }
}
window.campaignLab = campaignLab
