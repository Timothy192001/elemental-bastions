// The debrief card by itself, with made-up sieges: npm run dev, then /src/bases/city-expansion/siege-debrief/lab/?show=held
// (held, lost, taken, beaten; el=stone|tide|flame|gale). Not in the build.
import type { FactionId } from '../../../core/index.ts'
import { createSiegeDebrief, type OpenSiegeDebrief, type SiegeStats } from '../index.ts'

const held: SiegeStats = {
  side: 'defender', won: true, reason: 'troops-lost', seconds: 194, wall: 0.72,
  sections: [{ id: 'left', share: 0.95 }, { id: 'gate', share: 0.31 }, { id: 'right', share: 0.9 }],
  cannons: { kills: 9, destroyed: 1, total: 5 }, hero: { ability: 12, blows: 4 }, others: 5, orders: { done: 5, failed: 1 }, soldiers: { lost: 6, deployed: 22 },
}
const SHOWS: Record<string, Omit<OpenSiegeDebrief, 'faction'>> = {
  held: { stats: held, rewards: { gold: 640, skillPoints: 2, trophies: 31, notes: ['Up to Silver Stronghold', '+180 Mastery XP', 'Hero level 12'] } },
  lost: {
    stats: { ...held, won: false, reason: 'citadel-captured', wall: 0.41, sections: [{ id: 'left', share: 0.8 }, { id: 'gate', share: 0 }, { id: 'right', share: 0.43 }], cannons: { kills: 4, destroyed: 4, total: 5 }, hero: { ability: 3, blows: 6 }, orders: { done: 0, failed: 0 }, soldiers: { lost: 19, deployed: 22 } },
    rewards: { gold: -210, skillPoints: 0, trophies: -8, notes: ['+60 Mastery XP'] }, blocked: { attack: 'No soldiers left' },
  },
  taken: { stats: { ...held, side: 'attacker', reason: 'core-destroyed', wall: 0.55, sections: [{ id: 'left', share: 0.95 }, { id: 'gate', share: 0 }, { id: 'right', share: 0.7 }], orders: { done: 7, failed: 2 } }, rewards: { gold: 1240, skillPoints: 1, trophies: 28, notes: ['3 soldiers joined'] } },
  beaten: { stats: { ...held, side: 'attacker', won: false, reason: 'time-up' }, rewards: { gold: 0, skillPoints: 0, trophies: -6, notes: [] } },
}
const q = new URLSearchParams(location.search)
const chosen: string[] = []
let under = 0
window.addEventListener('keydown', () => under++)
const card = createSiegeDebrief({ onChoose: (a) => chosen.push(a) })
const open = (show = q.get('show') ?? 'held'): void => card.open({ faction: (q.get('el') ?? 'stone') as FactionId, ...(SHOWS[show] ?? SHOWS.held) })
Object.assign(window, { lab: { open, card, chosen, under: () => under } })
open()
