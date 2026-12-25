// The Chronicle: a tavern's notice board on the gate road of the walkable city, with short tales of Flame, Tide, Stone and
// Gale to read, and a few Coins for each page that is new. See README.md.
import { BUTTON } from '../../game/gamepad.ts'
import { readProgression, saveProgression } from '../../progression/store.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Book, type Store } from './book.ts'
import { CityBoard } from './city.ts'
import { openingPage } from './lore.ts'
import { readingShot } from './place.ts'
import { Sheet } from './sheet.ts'
import { addStyles } from './styles.ts'

function storage(): Store | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

/** Into the one wallet of Coins (src/progression), which the shop spends from too. */
function pay(coins: number): void {
  const p = readProgression() // (another tab may have spent some)
  saveProgression({ ...p, coins: p.coins + coins })
}

class Running {
  readonly book = new Book(storage(), pay)
  readonly city: CityBoard
  sheet: Sheet | null = null
  private readonly ctx: FeatureContext
  private readonly unstyle = addStyles()
  private pad = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.city = new CityBoard({ here: () => ctx.mode === 'city', found: () => this.book.read(), ask: () => this.open() })
    // (at once, and not when a city opens: the city listens on the window too, and Escape would leave it)
    addEventListener('keydown', this.key, true)
    addEventListener('resize', this.aim)
  }

  private open(): void {
    const { city, book } = this
    const { root, board, faction } = city
    if (this.sheet || !root || !board) return
    city.read(true)
    this.pad = ~0 // (the press that opened it is not one on the sheet)
    this.sheet = new Sheet(root, openingPage(faction, book.read()), {
      found: () => book.read(),
      coins: () => readProgression().coins,
      claim: (page) => {
        const claim = book.claim(page)
        board.show(book.read())
        return claim
      },
      close: () => this.close(),
    })
    this.aim()
  }

  close(): void {
    const { sheet } = this
    if (!sheet) return
    this.sheet = null
    sheet.dispose()
    this.city.read(false)
    this.ctx.hook('cityView', null)
  }

  private readonly aim = (): void => {
    if (!this.sheet) return
    const { from, to } = readingShot(innerWidth <= 560 || innerHeight > innerWidth)
    this.ctx.hook('cityView', from, to)
  }

  private readonly key = (e: KeyboardEvent): void => this.sheet?.key(e)

  update(): void {
    const { sheet } = this
    if (!sheet) return
    // (the city went from under it)
    if (!this.city.board || !this.city.root) return this.close()
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')
    if (!pad) return
    let now = 0
    for (let i = 0; i < pad.buttons.length; i++) if (pad.buttons[i].pressed) now |= 1 << i
    const down = now & ~this.pad
    this.pad = now
    const hit = (b: number): boolean => (down & (1 << b)) !== 0
    if (hit(BUTTON.b)) this.close()
    else if (hit(BUTTON.a)) sheet.act()
    else if (hit(BUTTON.lb)) sheet.shelf(-1)
    else if (hit(BUTTON.rb)) sheet.shelf(1)
    else if (hit(BUTTON.left)) sheet.turn(-1)
    else if (hit(BUTTON.right)) sheet.turn(1)
    else if (hit(BUTTON.up)) sheet.scroll(-60)
    else if (hit(BUTTON.down)) sheet.scroll(60)
  }

  leave(): void {
    this.close()
    this.city.leave()
  }

  dispose(): void {
    this.leave()
    this.city.dispose()
    this.unstyle()
    removeEventListener('keydown', this.key, true)
    removeEventListener('resize', this.aim)
  }
}

let on: Running | null = null

const plugin: FeaturePlugin & { readonly running: Running | null } = {
  id: 'city-tavern-lore',
  label: 'The Chronicle',

  mount(ctx) {
    const mine = (on = new Running(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update() {
    on?.update()
  },

  onModeChange(_ctx, mode) {
    if (!on) return
    // (the base's own screens lie over the city, which is still there under them)
    if (mode === 'base') on.close()
    else if (mode !== 'city') on.leave()
  },

  /** What runs now, for checks. */
  get running() {
    return on
  },
}

export default plugin
