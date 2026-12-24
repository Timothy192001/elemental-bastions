// The War Room's Cannons page joined to the player's save. Fetched when the city is entered.
import type { FactionId } from '../../bases/core/index.ts'
import { CannonPage } from './page.ts'
import { buyTier, loadArsenal, readPurse } from './store.ts'
import { addStyles } from './styles.ts'

export { loadArsenal }

export class CannonShop {
  page: CannonPage | null = null
  private readonly unstyle = addStyles()
  /** a panel it could not go into: not tried again each frame */
  private refused: Element | null = null

  /** `room`: the War Room's panel, if it is on the page. */
  update(room: HTMLElement | null, faction: () => FactionId | null): void {
    if (this.page?.root === room || (room && room === this.refused)) return
    this.page?.dispose()
    this.page = null
    if (!room) return
    const f = faction()
    this.page = f && CannonPage.into(room, f, { arsenal: () => loadArsenal(f), purse: () => readPurse(), buy: (id) => buyTier(f, id) })
    if (!this.page) this.refused = room
  }

  dispose(): void {
    this.page?.dispose()
    this.page = null
    this.unstyle()
  }
}
