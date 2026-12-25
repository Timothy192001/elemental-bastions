// The loadouts in the running game: the row put on the Wardrobe's panel and on the War Gate, the sheet, the keys and the
// heroes' auras. Fetched with the first walk or the first look at the base (register.ts).
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import type { BaseHero } from '../../bases/hero/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext } from '../types.ts'
import { LoadoutBar } from './bar.ts'
import { HeroAuras } from './hero-auras.ts'
import { PLACES, isWorn, putPlace, type AuraId, type Places } from './rules.ts'
import { LoadoutSheet } from './sheet.ts'
import { changeLoadouts, loadLoadouts } from './store.ts'
import { addStyles } from './styles.ts'
import { gauntletsOf, saveOnPanel, wear, weaponOf, wornNow, type Piece } from './wear.ts'

export interface View {
  faction: FactionId
  accent: string
  slot: string
  base: string
  aura: AuraId
  places: Places
  /** of each place: is all of it on now? */
  worn: readonly boolean[]
  weapons: readonly (Piece | null)[]
  gauntlets: Piece
}

type Where = 'wardrobe' | 'gate'

export class Loadouts {
  readonly auras: HeroAuras<BaseHero>
  private readonly ctx: FeatureContext
  private readonly bar: LoadoutBar
  private readonly sheet: LoadoutSheet
  private readonly unstyle = addStyles()
  // (live lists: both screens are made when they are first opened)
  private readonly wardrobes = document.getElementsByClassName('ebwo-root') as HTMLCollectionOf<HTMLElement>
  private readonly gates = document.getElementsByClassName('ebwg-root') as HTMLCollectionOf<HTMLElement>
  private host: HTMLElement | null = null
  private where: Where | null = null

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.auras = new HeroAuras<BaseHero>({
      aura: (f) => loadLoadouts(f).aura,
      low: () => ctx.hook<{ quality?: string } | null>('cityInfo')?.quality === 'low' || getSettings().quality === 'low',
      calm: () => getSettings().reduceMotion,
      room: () => this.where === 'wardrobe',
    })
    this.bar = new LoadoutBar(PLACES, {
      view: () => this.view(),
      tap: (at) => (this.view()?.places[at] ? this.wear(at) : this.save(at)),
      edit: (from) => this.sheet.open(from),
    })
    this.sheet = new LoadoutSheet({
      view: () => this.view(),
      wear: (at) => this.wear(at),
      save: (at) => this.save(at),
      clear: (at) => this.keep((s) => putPlace(s, at, null)),
      aura: (aura) => this.keep((s) => ({ ...s, aura })),
      closed: () => this.bar.draw(),
    })
  }

  /** Every frame: is one of the two screens there? */
  frame(dt: number): void {
    this.auras.tick(dt)
    const room = this.wardrobes.length ? this.wardrobes[0] : null
    const gate = this.gates.length ? this.gates[0] : null
    const where: Where | null = room && !room.hidden ? 'wardrobe' : gate && !gate.hidden ? 'gate' : null
    const host = where === 'wardrobe' ? room : where === 'gate' ? gate : null
    if (host === this.host) return
    this.host?.removeEventListener('click', this.pressed)
    this.host = host
    this.where = where
    this.sheet.close()
    this.bar.say('')
    this.bar.root.remove()
    if (!host) return
    if (where === 'wardrobe') host.querySelector('.ebwo-head')?.after(this.bar.root)
    else host.querySelector('.ebwg-cancel')?.before(this.bar.root)
    // (what is saved on the Wardrobe's own button may be, or no longer be, one of the three)
    host.addEventListener('click', this.pressed)
    this.bar.draw()
  }

  private readonly pressed = (e: Event): void => {
    if (!this.bar.root.contains(e.target as Node)) this.bar.draw()
  }

  /** On the window before anybody else's: 1, 2 and 3 are the loadouts, L is the sheet. */
  key(e: KeyboardEvent): void {
    if (this.sheet.isOpen) return this.sheet.key(e)
    if (!this.host || e.type !== 'keydown' || e.ctrlKey || e.metaKey || e.altKey) return
    const at = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)
    if (at < 0 && e.code !== 'KeyL') return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.repeat) return
    if (at < 0) this.sheet.open(this.bar.editButton)
    // (a key does not save: too easily hit)
    else if (this.view()?.places[at]) this.bar.press(at)
  }

  view(): View | null {
    // (a city may be walked as another faction than the player's: the Wardrobe is that hero's)
    const walked = this.where === 'wardrobe' ? this.ctx.hook<{ faction: FactionId } | null>('cityInfo')?.faction : null
    const faction = walked ?? loadBasesSave().faction
    if (!faction) return null
    const { slot, base, aura, places } = loadLoadouts(faction)
    const p = stage2.load()
    const now = wornNow(faction, aura)
    return {
      faction, accent: FACTION_TOKENS[faction].hud.accent, slot, base, aura, places,
      worn: places.map((l) => !!l && isWorn(l, now)),
      weapons: places.map((l) => l && weaponOf(p, faction, l.weapon)),
      gauntlets: gauntletsOf(p, faction),
    }
  }

  private get panel(): HTMLElement | null {
    return this.where === 'wardrobe' ? this.host : null
  }

  private keep(change: Parameters<typeof changeLoadouts>[2]): string | null {
    const v = this.view()
    const error = v && changeLoadouts(v.slot, v.faction, change)
    this.auras.changed()
    return error
  }

  private wear(at: number): string | null {
    const v = this.view()
    const l = v?.places[at]
    if (!v || !l) return null
    const said = wear(v.slot, v.faction, l, this.panel)
    this.auras.changed()
    return said
  }

  private save(at: number): string | null {
    const v = this.view()
    if (!v) return null
    // (what the player sees on the hero, saved or not)
    if (this.panel) saveOnPanel(this.panel)
    return this.keep((s) => putPlace(s, at, wornNow(v.faction, s.aura)))
  }

  dispose(): void {
    this.host?.removeEventListener('click', this.pressed)
    this.host = null
    this.where = null
    this.sheet.dispose()
    this.bar.dispose()
    this.auras.dispose()
    this.unstyle()
  }
}
