// A loadout put on, and what the hero has on now. Each part goes where the game keeps it already: the outfit in the
// Wardrobe's save, the weapon in what the base's hero carries, the aura beside the loadouts.
import { blueprintsFor } from '../../bases/blacksmith/index.ts'
import { recipeById } from '../../bases/blacksmith/crafting/index.ts'
import { OUTFIT_PARTS, loadOutfit, sameOutfit, saveOutfit, type Outfit } from '../../bases/city-expansion/hero-outfit-wardrobe/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { saveProfile, type Profile } from '../../bases/integration/stage2/profile.ts'
import { carry, gearOwner, loadoutOf } from '../../bases/integration/stage2/rules.ts'
import type { AuraId, Loadout } from './rules.ts'
import { changeLoadouts } from './store.ts'

const NOT_STORED = 'This device would not store it. It lasts until you leave the game.'

export interface Piece {
  name: string
  /** 0: not made yet */
  tier: number
}

export function weaponOf(p: Profile, f: FactionId, id: string | null): Piece | null {
  return id === null ? null : { name: recipeById(id)?.name ?? 'Weapon', tier: gearOwner(p, f).gear[id] ?? 0 }
}

/** There is one pair a faction, and once made it is always worn. */
export function gauntletsOf(p: Profile, f: FactionId): Piece {
  const b = blueprintsFor(f).find((x) => x.slot === 'hero-bracers')!
  return { name: b.name, tier: p.items[b.id]?.tier ?? 0 }
}

export const wornNow = (f: FactionId, aura: AuraId): Loadout => ({ outfit: loadOutfit(f), aura, weapon: loadoutOf(stage2.load(), f).weapon })

/** Picks an outfit on the open Wardrobe panel with its own buttons and saves it there, so the hero in its room changes and
 *  the panel knows what is saved. */
export function pickOnPanel(panel: ParentNode, outfit: Outfit): void {
  const find = (key: string): HTMLButtonElement | null => panel.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)
  const tab = panel.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')
  for (const part of OUTFIT_PARTS) {
    find(`tab-${part}`)?.click()
    const b = find(`${part}-${outfit[part]}`)
    if (b?.getAttribute('aria-pressed') !== 'true') b?.click()
  }
  tab?.click()
  saveOnPanel(panel)
}

/** Keeps what the panel shows, if it was changed. */
export const saveOnPanel = (panel: ParentNode): void => panel.querySelector<HTMLButtonElement>('[data-key="save"]:not(:disabled)')?.click()

/** Puts a loadout on. `panel`: the Wardrobe's, if it is open. Gives a sentence for the player if not all of it could be. */
export function wear(slot: string, f: FactionId, l: Loadout, panel: ParentNode | null): string | null {
  if (panel) pickOnPanel(panel, l.outfit)
  let kept = sameOutfit(loadOutfit(f), l.outfit) || saveOutfit(f, l.outfit)
  const p = stage2.load()
  const id = l.weapon
  const piece = weaponOf(p, f, id)
  if (id && piece?.tier) {
    const next = carry(p, f, 'weapon', id)
    if (next !== p) kept = saveProfile(next) && kept
  }
  const error = changeLoadouts(slot, f, (s) => ({ ...s, aura: l.aura }))
  if (error) return error
  if (piece && !piece.tier) return `${piece.name} is not made yet. The rest is on.`
  return kept ? null : NOT_STORED
}
