// Achievements and titles: duels, defenses, dojo medals and city building. A toast when something is reached, and a page in
// the main menu where a title is put on. See README.md.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { TitlesPage } from './page.ts'
import { afterDefense, afterDuel, settle, wear, type Book, type Counts } from './rules.ts'
import { StandingReader, loadBook, saveBook } from './store.ts'
import { addTitleStyles } from './styles.ts'
import { Toast } from './toast.ts'
import { FightWatch } from './watch.ts'

/** Seconds between two looks at medals and buildings. */
const BEAT = 1
/** Where those can change; a match is left alone. */
const PLACES: readonly string[] = ['menu', 'city', 'base', 'visit']

class Running {
  readonly toast = new Toast()
  private readonly reader = new StandingReader()
  private readonly watch: FightWatch
  private readonly unstyle = addTitleStyles()
  private readonly opener = document.createElement('button')
  private readonly worn = document.createElement('small')
  private page: TitlesPage | null = null
  private since = 0

  constructor() {
    this.watch = new FightWatch({
      duel: (d) => this.count((c) => afterDuel(c, d)),
      defense: (d) => this.count((c) => afterDefense(c, d)),
    })
    const { opener } = this
    opener.type = 'button'
    opener.className = 'ebtl-open'
    opener.dataset.do = 'titles'
    opener.setAttribute('aria-haspopup', 'dialog')
    opener.append('Titles', this.worn)
    opener.addEventListener('click', () => this.open())
    document.querySelector('.ebhub-foot')?.append(opener)
    this.reader.look()
    this.show(this.enter(loadBook()))
  }

  /** The book is read anew for each change: another page of the game may have written it. */
  private count(change: (c: Counts) => Counts): void {
    const was = loadBook()
    this.reader.look()
    const next = { ...was, counts: change(was.counts) }
    if (this.enter(next) === next) saveBook(next)
  }

  /** Enters what is reached, keeps it and tells of it. */
  private enter(b: Book): Book {
    const { book, fresh } = settle(b, this.reader.now, new Date().toISOString())
    if (!fresh.length) return b
    saveBook(book)
    this.toast.add(fresh)
    this.page?.paint()
    return book
  }

  private show(b: Book): void {
    this.worn.textContent = b.worn ?? ''
  }

  open(): void {
    this.reader.look()
    this.page ??= new TitlesPage({
      book: loadBook,
      standing: () => this.reader.now,
      wear: (title) => {
        const next = wear(loadBook(), title)
        saveBook(next)
        this.show(next)
      },
      closed: () => (this.page = null),
    })
  }

  update(ctx: FeatureContext, dt: number): void {
    this.watch.update(ctx)
    const { mode } = ctx
    const place = PLACES.includes(mode)
    if (place && (this.since += dt) >= BEAT) {
      this.since = 0
      if (this.reader.look()) this.enter(loadBook())
    }
    this.toast.update(dt, (place ? !this.watch.raiding : ctx.phase === 'ended') && !loading())
  }

  onMode(mode: string): void {
    this.toast.moved()
    if (mode !== 'menu') this.page?.close()
    this.show(loadBook())
  }

  dispose(): void {
    this.page?.close()
    this.toast.dispose()
    this.opener.remove()
    this.unstyle()
  }
}

const loading = (): boolean => document.getElementById('boot')?.hidden === false

let on: Running | null = null

const plugin: FeaturePlugin = {
  id: 'achievements-titles',
  label: 'Achievements and titles',

  mount() {
    const mine = (on = new Running())
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update(ctx, dt) {
    on?.update(ctx, dt)
  },

  onModeChange(_ctx, mode) {
    on?.onMode(mode)
  },
}

export default plugin
