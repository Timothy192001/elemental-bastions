// Dev page: the shop over an empty page, on this browser's own save. ?faction=tide&gold=800&essence=150&shards=30&tab=sell
import { normalizeProfile, saveProfile } from '../../../integration/stage2/profile.ts'
import { chooseFaction, isFactionId, loadBasesSave } from '../../../factions/save/index.ts'
import { shopPurse } from '../../../progression/cosmetics/index.ts'
import { createMarketplace } from '../marketplace.ts'
import type { ShopTab } from '../shopModal.ts'

const q = new URLSearchParams(location.search)
const faction = q.get('faction')
if (isFactionId(faction)) chooseFaction(faction)
if (q.has('gold')) {
  const p = normalizeProfile(null, loadBasesSave(), Date.now())
  saveProfile({ ...p, wallet: { ...p.wallet, gold: Number(q.get('gold')), essence: Number(q.get('essence') ?? 50) } })
}
if (q.has('shards')) shopPurse.change(Number(q.get('shards')) - shopPurse.shards())
const market = createMarketplace()
market.open((q.get('tab') as ShopTab | null) ?? 'buildings')
Object.assign(window, { marketLab: market })
