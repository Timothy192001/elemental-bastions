// A livelier Marketplace: the Daily Stall on the plaza of the walkable city, with a stock that changes every day, and
// garlands over the market. See README.md.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { BUTTON } from '../../game/gamepad.ts'
import { getSettings } from '../../game/settings.ts'
import { dayOf } from '../../shop/economy.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Book, type Store } from './book.ts'
import { CityMarket } from './city.ts'
import { counterShot } from './place.ts'
import { Sheet } from './sheet.ts'
import { addStyles } from './styles.ts'
import { gameTill } from './till.ts'
import { Dealer } from './trade.ts'

function storage(): Store | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

class Running {
  readonly dealer = new Dealer(gameTill, new Book(storage()), dayOf)
  readonly market: CityMarket
  sheet: Sheet | null = null
  private readonly ctx: FeatureContext
  private readonly unstyle = addStyles()
  private pad = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.market = new CityMarket({
      here: () => ctx.mode === 'city',
      reduceMotion: () => getSettings().reduceMotion,
      view: (f) => this.dealer.view(f),
      ask: () => this.open(),
    })
    // (at once, and not when a city opens: the city listens on the window too, and Escape would leave it)
    addEventListener('keydown', this.key, true)
    addEventListener('resize', this.aim)
  }

  private open(): void {
    const { market, dealer } = this
    const { root, stall } = market
    if (this.sheet || !root || !stall) return
    const { faction, model } = stall
    const fresh = (): void => model.stock(dealer.view(faction).offers)
    market.ask(true)
    this.pad = ~0 // (the press that opened it is not one on the sheet)
    this.sheet = new Sheet(root, FACTION_TOKENS[faction].hud.accent, {
      view: () => dealer.view(faction),
      buy: ({ ware, cost }) => {
        const said = dealer.buy(faction, ware.id, cost)
        fresh()
        return said
      },
      wear: (id) => dealer.wear(id),
      use: (id) => {
        const at = market.player
        this.close()
        if (at && dealer.use(id)) stall.festoon.use(id, at.x, at.z, at.yaw)
      },
      look: (id) => {
        fresh()
        model.pick(id)
      },
      close: () => this.close(),
    })
    fresh()
    this.aim()
  }

  close(): void {
    const { sheet } = this
    if (!sheet) return
    this.sheet = null
    sheet.dispose()
    this.market.stall?.model.pick(null)
    this.market.ask(false)
    this.ctx.hook('cityView', null)
  }

  private readonly aim = (): void => {
    if (!this.sheet) return
    const { from, to } = counterShot(innerWidth <= 560 || innerHeight > innerWidth)
    this.ctx.hook('cityView', from, to)
  }

  private readonly key = (e: KeyboardEvent): void => this.sheet?.key(e)

  update(dt: number): void {
    const { sheet } = this
    if (!sheet) return
    // (the city went from under it)
    if (!this.market.stall || !this.market.root) return this.close()
    sheet.update(dt)
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')
    if (!pad) return
    let now = 0
    for (let i = 0; i < pad.buttons.length; i++) if (pad.buttons[i].pressed) now |= 1 << i
    const down = now & ~this.pad
    this.pad = now
    const hit = (b: number): boolean => (down & (1 << b)) !== 0
    if (hit(BUTTON.b)) this.close()
    else if (hit(BUTTON.a)) sheet.act()
    else if (hit(BUTTON.lb) || hit(BUTTON.rb)) sheet.shelf()
    else if (hit(BUTTON.right)) sheet.step(1)
    else if (hit(BUTTON.left)) sheet.step(-1)
    else if (hit(BUTTON.down)) sheet.step(2)
    else if (hit(BUTTON.up)) sheet.step(-2)
  }

  leave(): void {
    this.close()
    this.market.leave()
  }

  dispose(): void {
    this.leave()
    this.market.dispose()
    this.unstyle()
    removeEventListener('keydown', this.key, true)
    removeEventListener('resize', this.aim)
  }
}

let on: Running | null = null

const plugin: FeaturePlugin & { readonly running: Running | null } = {
  id: 'marketplace-stalls',
  label: 'Daily Stall',

  mount(ctx) {
    const mine = (on = new Running(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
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
