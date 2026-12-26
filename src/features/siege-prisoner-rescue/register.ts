// Prisoner rescue: in an Attack siege at the War Gate, two or three of the player's own elemental fighters are held in a cage in
// the enemy's courtyard. Break it and they join the assault as a squad; a siege that is won pays for each of them, on the
// summary's own list. Nothing is added to the HUD. See README.md.
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CageLook } from './look.ts'
import { Rescue } from './rescue.ts'

let rescue: Rescue | null = null
let look: CageLook | null = null
/** the siege being played: it has the announcer */
let stage: Stage3 | null = null

function end(): void {
  rescue?.dispose()
  look?.dispose()
  rescue = look = stage = told = null
}

/** Into the base's purse, as far as the vault has room; null for somebody without a base. (`stage2.kind` is no help: it does
 *  not know the campaign's sieges, which the War Gate starts by itself.) */
const pay = (gold: number): number | null => (loadBasesSave().faction ? stage2.earn({ gold, essence: 0 }, 'Prisoners rescued').gold : null)

/** The cage is solid for the player's fighter, as the base's houses are. Returns what takes it back. */
function makeSolid(): () => void {
  const was = Stage3.prototype.circles
  const mine = function (this: Stage3): ReturnType<typeof was> {
    const out = was.call(this)
    if (rescue?.match === this.match) {
      stage = this
      rescue.solids(out)
    }
    return out
  }
  Stage3.prototype.circles = mine
  return () => {
    if (Stage3.prototype.circles === mine) Stage3.prototype.circles = was
  }
}

/** One line more on the siege's own summary. Returns what takes it back. */
function tellSummary(): () => void {
  const was = Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')!
  const get = function (this: Stage3): Stage3['page'] {
    const page = was.get!.call(this) as Stage3['page']
    const line = rescue?.match === this.match ? rescue.summary(pay) : null
    return line ? { ...page, rows: [...page.rows, line] } : page
  }
  Object.defineProperty(Stage3.prototype, 'page', { ...was, get })
  return () => {
    if (Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')?.get === get) Object.defineProperty(Stage3.prototype, 'page', was)
  }
}

/** A campaign siege lays a card of its own over the summary, with a row of facts: the same line, one fact more there. */
let cards: HTMLCollectionOf<Element> | null = null
let told: Element | null = null
function tellCard(line: { label: string; value: string } | null): void {
  const facts = line && cards?.length ? cards[0] : null
  if (!line || !facts || facts === told) return
  told = facts
  const row = document.createElement('div')
  row.className = 'ebpr-fact'
  for (const [tag, text] of [['dt', line.label], ['dd', line.value]]) row.append(Object.assign(document.createElement(tag), { textContent: text }))
  facts.append(row)
}

const plugin: FeaturePlugin = {
  id: 'siege-prisoner-rescue',
  label: 'Prisoner rescue',

  mount(ctx: FeatureContext) {
    // (a live list: asking it costs nothing)
    cards = document.getElementsByClassName('ebcf-facts')
    const undo = [
      joinSieges((m) => {
        end()
        if (m.o.player !== 'attacker') return null
        rescue = new Rescue(m, (text) => stage?.['h'].announce(text))
        look = new CageLook(rescue, m.o.attacker, surfaceAt)
        ctx.scene.add(look.group)
        return rescue
      }),
      makeSolid(),
      tellSummary(),
    ]
    return () => {
      for (const off of undo.reverse()) off()
      end()
    }
  },

  update(ctx) {
    if (!rescue) return
    if (ctx.hook('siegeMatch') !== rescue.match) return end()
    look?.update(rescue, getSettings().reduceMotion)
    if (rescue.match.result) tellCard(rescue.line)
  },
}

export default plugin
