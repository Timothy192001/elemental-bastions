// Daily city quests: visit a station, forge once, win a dojo medal, defend a wave. A small pill in the walkable city keeps
// count; every quest pays Mastery Coins at once, and full days earn looks. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { QuestSheet, Tracker, newsOf } from './hud.ts'
import type { Book, QuestId } from './rules.ts'
import { complete, loadBook } from './store.ts'
import { addQuestStyles } from './styles.ts'
import { BEAT, QuestWatch, type CityReport } from './watch.ts'

const faction = (): FactionId => loadBasesSave().faction ?? 'stone'

class Running {
  private readonly ctx: FeatureContext
  private readonly unstyle = addQuestStyles()
  private readonly watch = new QuestWatch()
  private tracker: Tracker | null = null
  private sheet: QuestSheet | null = null
  private book: Book = loadBook()
  /** done where nobody could be told: told in the city */
  private readonly untold: { title: string; text: string }[] = []
  private since = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    // (from the start, so ahead of the city's own keys)
    window.addEventListener('keydown', this.key, true)
  }

  private readonly key = (e: KeyboardEvent): void => this.sheet?.key(e)

  update(dt: number): void {
    if ((this.since += dt) < BEAT) return
    const beat = this.since
    this.since = 0
    const { ctx } = this
    const was = this.book
    this.book = loadBook()
    for (const id of this.watch.look(ctx, this.book.day)) this.done(id)
    if (ctx.mode !== 'city') return
    const root = document.querySelector<HTMLElement>('.ebct-root')
    if (this.tracker?.root !== root) {
      this.leave()
      if (!root) return
      this.tracker = new Tracker(root, () => this.open())
      this.tracker.paint(this.book)
    } else if (was.day !== this.book.day || was.done.length !== this.book.done.length) {
      this.tracker!.paint(this.book)
      this.sheet?.paint()
    }
    for (const n of this.untold.splice(0)) this.tracker!.tell(n.title, n.text)
    this.tracker!.update(beat, this.free(root!))
  }

  /** The player walks: no raid, no map, and no screen over the city. */
  private free(root: HTMLElement): boolean {
    const c = this.ctx.hook<CityReport | null>('cityInfo')
    if (!c?.ready || c.failed || c.defense || c.map?.open) return false
    for (const e of document.querySelectorAll('[aria-modal="true"]')) if (e !== root && e.getClientRects().length) return false
    return true
  }

  private done(id: QuestId): void {
    if (this.book.done.includes(id)) return
    const reward = complete(id, faction())
    this.book = loadBook()
    if (reward) this.untold.push(newsOf(id, this.book.day, reward))
  }

  private open(): void {
    const { tracker } = this
    if (this.sheet || !tracker || !this.free(tracker.root)) return
    this.ctx.hook('cityHold', true)
    this.sheet = new QuestSheet(tracker.root, faction(), loadBook, () => this.close())
    tracker.update(0, false)
  }

  private close(): void {
    if (!this.sheet) return
    this.sheet.dispose()
    this.sheet = null
    this.ctx.hook('cityHold', false)
    this.tracker?.root.querySelector('canvas')?.focus({ preventScroll: true })
  }

  leave(): void {
    this.close()
    this.tracker?.dispose()
    this.tracker = null
  }

  dispose(): void {
    this.leave()
    window.removeEventListener('keydown', this.key, true)
    this.unstyle()
  }
}

let on: Running | null = null

const plugin: FeaturePlugin = {
  id: 'daily-login-quests',
  label: 'Daily city quests',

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
    if (mode !== 'city') on?.leave()
  },
}

export default plugin
