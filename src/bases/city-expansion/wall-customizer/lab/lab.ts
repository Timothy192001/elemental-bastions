// Dev page for the wall customizer; not in the build. ?faction=stone|tide|flame|gale &tab=towers &set=1
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { STYLE_SETS, WallCustomizer, createWallCustomHud, type WallTab } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? ('tide' as FactionId)
const customizer = new WallCustomizer({ faction })
const set = STYLE_SETS[faction][Number(q.get('set') ?? -1)]
if (set) customizer.choose(set.style)
const hud = createWallCustomHud({ customizer, quality: q.get('quality') === 'low' ? 'low' : undefined })
hud.open((q.get('tab') as WallTab | null) ?? 'looks')
Object.assign(window, { lab: { customizer, hud } })
