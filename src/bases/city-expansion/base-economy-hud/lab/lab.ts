// Dev-only (npm run dev, then /src/bases/city-expansion/base-economy-hud/lab/). Nothing imports it. `?faction=tide&level=1`;
// `&city=1` puts the walkable city's own top row over it, as it would be in the game.
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { addCityStyles } from '../../../integration/city-details/styles.ts'
import { createBaseEconomyHud, type Cause, type Holdings } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? ('stone' as FactionId)
const held = { gold: 640, stone: 320, timber: 185, elementalShards: 40 }
const caps = { gold: 1000, stone: 500, timber: 500, elementalShards: 200 }
let level = Number(q.get('level') ?? 1)
let presses = 0
let fieldTouches = 0
document.getElementById('field')!.addEventListener('pointerdown', () => fieldTouches++)

if (q.has('city')) {
  addCityStyles()
  const row = document.createElement('div')
  row.className = 'ebct-root'
  row.style.cssText = 'background:none;pointer-events:none;z-index:2'
  row.innerHTML = '<div class="ebct-top"><button>‹ Leave</button><h2>Stonewatch</h2><button>Golden hour</button><button>Base menu</button></div>'
  document.body.append(row)
  document.body.style.setProperty('--ebeh-top', '50px')
}
const hud = createBaseEconomyHud({ faction, holdings: held, caps, cityLevel: level, onCity: () => presses++, reduceMotion: q.has('still') ? () => true : undefined })

function add(cause: Cause, change: Partial<Record<keyof Holdings, number>>, at?: { x: number; y: number }): void {
  for (const [id, n] of Object.entries(change) as [keyof typeof held, number][]) held[id] = Math.max(0, Math.min(caps[id], held[id] + n))
  hud.update({ ...held }, cause, at)
}
const acts: Record<string, () => void> = {
  Market: () => add({ kind: 'market' }, { gold: 45 }),
  Caravan: () => add({ kind: 'caravan' }, { gold: 180, timber: 60 }, { x: innerWidth * 0.68, y: innerHeight * 0.55 }),
  Upgrade: () => add({ kind: 'upgrade', label: 'Outer Walls Lv 2' }, { gold: -150, stone: -120, timber: -40 }),
  Siege: () => add({ kind: 'siege-defense' }, { gold: 320, stone: 90, elementalShards: 25 }),
  Level: () => hud.setCityLevel((level = (level % 5) + 1)),
  Panel: () => hud.setVisible(hud.root.hidden),
}
for (const [name, act] of Object.entries(acts)) {
  const b = document.createElement('button')
  b.textContent = name
  b.addEventListener('click', act)
  document.getElementById('tools')!.append(b)
}
Object.assign(window, { lab: { hud, add, held, acts, set: (h: Partial<Holdings>) => hud.update(h), counts: () => ({ presses, fieldTouches }) } })
