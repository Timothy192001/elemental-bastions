// Tempering at the Blacksmith: a quick game of heat, five blows and a quench that puts up to five percent on one bar of the
// hero's weapon or gauntlets. Kept with the base in its save slot. See README.md.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { carried, layEdge, temperedEdge } from './edge.ts'
import { ForgePanel, type ForgeView } from './panel.ts'
import { pieceOf, type PieceKind } from './rules.ts'
import { ForgeSound } from './sound.ts'
import { keepWork, loadTempers } from './store.ts'
import { addStyles } from './styles.ts'

function view(): ForgeView | null {
  const { faction } = loadBasesSave()
  if (!faction) return null
  const p = stage2.load()
  const { slot, name, tempers } = loadTempers()
  const piece = (kind: PieceKind) => ({ tier: p.items[pieceOf(faction, kind).id]?.tier ?? 0, carried: carried(p, faction, kind) })
  return { faction, accent: FACTION_TOKENS[faction].hud.accent, slot, base: name, tempers, pieces: { weapon: piece('weapon'), gauntlets: piece('gauntlets') } }
}

let live: { panel: ForgePanel; frame(): void } | null = null

const plugin: FeaturePlugin & { readonly panel: ForgePanel | null } = {
  id: 'blacksmith-forging',
  label: 'Blacksmith tempering',

  mount() {
    const unstyle = addStyles()
    const sound = new ForgeSound()
    // (a live list: the Blacksmith's screen is made when it is first opened)
    const smiths = document.getElementsByClassName('ebbs-root') as HTMLCollectionOf<HTMLElement>
    let smith: HTMLElement | null = null
    const panel = new ForgePanel({ view, keep: keepWork, reduceMotion: () => getSettings().reduceMotion, closed() {} }, sound)
    const door = document.createElement('button')
    door.type = 'button'
    door.className = 'ebfo-door'
    door.textContent = 'Temper'
    door.setAttribute('aria-haspopup', 'dialog')
    door.addEventListener('click', () => panel.open())
    // (on the window before the city and the base's screens listen there)
    const key = (e: KeyboardEvent): void => panel.key(e)
    addEventListener('keydown', key, true)
    addEventListener('keyup', key, true)
    const off = layEdge(stage2, (own) => {
      const faction = stage2.info().fight?.what.faction
      return faction ? temperedEdge(own, stage2.load(), faction, loadTempers().tempers) : own
    })
    const mine = (live = {
      panel,
      frame() {
        const now = smiths.length ? smiths[0] : null
        if (now !== smith) {
          smith = now
          const close = now?.querySelector('.ebbs-close')
          if (close) close.before(door)
          else door.remove()
        }
        if (!panel.isOpen) return
        if (!smith || smith.hidden) panel.close()
        else panel.frame()
      },
    })
    return () => {
      if (live === mine) live = null
      off()
      removeEventListener('keydown', key, true)
      removeEventListener('keyup', key, true)
      panel.dispose()
      sound.dispose()
      door.remove()
      unstyle()
    }
  },

  update() {
    live?.frame()
  },

  /** For checks (lab/check.cjs). */
  get panel() {
    return live?.panel ?? null
  },
}

export default plugin
