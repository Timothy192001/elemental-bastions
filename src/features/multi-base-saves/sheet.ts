// The three slots in one sheet over the city. What is asked or typed takes the place of a slot's buttons.
import { saveLine } from '../../bases/menu/index.ts'
import {
  NAME_MAX, SLOTS, baseOf, defaultName, deleteSlot, exportSlot, fileName, importTo, readSlots, readUndo, renameSlot, saveTo,
  takeBase, type Done, type Slot, type Store,
} from './rules.ts'

export interface SheetHost {
  store: Store
  close(): void
  /** Plays a slot; a sentence for the player if it could not be. */
  play(from: number | 'undo'): string | null
}

type Ask = 'save' | 'over' | 'load' | 'rename' | 'export' | 'import' | 'delete'

/** ms in which a button that has just taken another's place is not pressed: a double tap would answer the question. */
const TWICE = 450

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

const describe = (s: Pick<Slot, 'data'>): string => {
  const base = baseOf(s.data)
  return base ? saveLine(base) : ''
}

export class SaveSheet {
  private readonly root = make('div', 'ebmv-sheet')
  private readonly body = make('section')
  private readonly say = make('p', 'ebmv-say')
  private readonly host: SheetHost
  private ask: { slot: number; what: Ask } | null = null
  private since = 0
  private away = false

  constructor(city: HTMLElement, host: SheetHost) {
    this.host = host
    const { root } = this
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Save slots')
    this.say.setAttribute('role', 'status')
    root.append(this.body)
    // (nothing underneath hears of a finger up here)
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'contextmenu', 'click'] as const) root.addEventListener(t, (e) => e.stopPropagation())
    root.addEventListener('click', (e) => {
      if (e.target === root && !this.ask && !this.away) host.close()
    })
    this.paint()
    city.append(root)
    this.body.querySelector('button')?.focus({ preventScroll: true })
  }

  private button(text: string, press: () => void, cls = ''): HTMLButtonElement {
    const b = make('button', cls, text)
    b.type = 'button'
    b.addEventListener('click', () => {
      if (!this.away && performance.now() - this.since >= TWICE) press()
    })
    return b
  }

  private turn(slot: number, what: Ask): void {
    this.ask = { slot, what }
    this.say.textContent = ''
    this.since = performance.now()
    this.paint()
    this.body.querySelector<HTMLElement>('.ebmv-ask input,.ebmv-ask textarea,.ebmv-ask button')?.focus({ preventScroll: true })
    this.body.querySelector('.ebmv-ask')?.scrollIntoView({ block: 'nearest' })
  }

  private list(said = ''): void {
    const at = this.ask?.slot ?? 0
    this.ask = null
    this.since = performance.now()
    this.say.textContent = said
    this.paint()
    this.body.querySelector<HTMLElement>(`[data-slot="${at}"] button`)?.focus({ preventScroll: true })
  }

  private finish(done: Done, said: string): void {
    if (done.ok) this.list(said)
    else this.say.textContent = done.error
  }

  private paint(): void {
    const { store } = this.host
    const { slots, damaged, newer } = readSlots(store)
    const head = make('header')
    const h = make('h2', '', 'Save slots')
    const mine = takeBase(store)
    h.append(make('small', '', mine ? `Playing: ${describe({ data: mine })}` : 'No base yet'))
    head.append(h, this.button('Close', this.host.close))
    const list = make('ul')
    for (let i = 0; i < SLOTS; i++) list.append(this.row(i, slots[i]))
    this.body.replaceChildren(head, list, this.say)
    if (newer) this.say.textContent = 'These saves are from a newer version of the game. Load the page again to update it.'
    else if (damaged && !this.say.textContent) this.say.textContent = 'A slot could not be read. What was in it is put aside, not deleted.'
    const undo = readUndo(store)
    if (undo && !this.ask) {
      const foot = make('footer')
      foot.append(make('small', '', `Before the last load: ${describe(undo)}`), this.button('Undo last load', () => this.play('undo')))
      this.body.append(foot)
    }
  }

  private row(i: number, s: Slot | null): HTMLElement {
    const li = make('li')
    li.dataset.slot = String(i)
    const words = make('div', 'ebmv-words')
    words.append(make('b', '', s ? s.name : `Slot ${i + 1}: empty`))
    if (s) {
      words.append(make('small', '', describe(s)))
      if (s.savedAt) words.append(make('small', '', `Saved ${new Date(s.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`))
    }
    li.append(words)
    if (this.ask?.slot === i) {
      li.classList.add('asking')
      li.append(this.question(i, s, this.ask.what))
      return li
    }
    const row = make('div', 'ebmv-do')
    const go = (text: string, what: Ask): void => {
      const b = this.button(text, () => this.turn(i, what))
      b.setAttribute('aria-label', s ? `${text}: ${s.name}` : `${text}, slot ${i + 1}`)
      row.append(b)
    }
    if (s) {
      go('Load', 'load')
      go('Save over', 'over')
      go('Rename', 'rename')
      go('Export', 'export')
      go('Delete', 'delete')
    } else {
      go('Save this base', 'save')
      go('Import', 'import')
    }
    li.append(row)
    return li
  }

  private question(i: number, s: Slot | null, what: Ask): HTMLElement {
    const box = make('div', 'ebmv-ask')
    const row = make('div', 'ebmv-do')
    const back = this.button(what === 'export' ? 'Back' : 'Cancel', () => this.list())
    const { store } = this.host
    const sure = (text: string, yes: string, press: () => void): void => {
      row.append(back, this.button(yes, press, 'warn'))
      box.append(make('p', '', text), row)
    }
    if (what === 'load') {
      sure('Play this base? The one you play now is kept until the next load. Coins and Shards stay as they are.', 'Load', () => this.play(i))
    } else if (what === 'over') {
      sure('Replace this save with the base you play now?', 'Save over', () => this.finish(saveTo(store, i, '', Date.now(), true), 'Saved.'))
    } else if (what === 'delete') {
      sure('Delete this save for good?', 'Delete', () => this.finish(deleteSlot(store, i), 'Deleted.'))
    } else if (what === 'save' || what === 'rename') {
      const mine = takeBase(store)
      const name = make('input')
      name.type = 'text'
      name.maxLength = NAME_MAX
      name.autocomplete = 'off'
      name.setAttribute('aria-label', 'Name of the save')
      name.value = s?.name ?? (mine ? defaultName(baseOf(mine)!.faction) : '')
      const done = (): void => {
        if (what === 'save') this.finish(saveTo(store, i, name.value, Date.now()), 'Saved.')
        else this.finish(renameSlot(store, i, name.value), 'Renamed.')
      }
      row.append(back, this.button('Save', done, 'main'))
      box.append(name, row)
    } else if (what === 'export' && s) {
      const text = exportSlot(s)
      const area = this.area('The saved base as JSON')
      area.readOnly = true
      area.value = text
      row.append(back, this.button('Copy', () => this.copy(area)), this.button('Download file', () => this.download(s, text), 'main'))
      box.append(area, row)
    } else {
      const area = this.area('JSON of a saved base')
      area.placeholder = 'Paste a saved base here, or choose its file'
      const file = make('input')
      file.type = 'file'
      file.accept = '.json,application/json'
      file.hidden = true
      const use = (json: string): void => this.finish(importTo(store, i, json), 'Imported. Load it to play it.')
      file.addEventListener('change', () => {
        const f = file.files?.[0]
        file.value = ''
        if (!f) return
        f.text().then((json) => {
          // (the sheet may have been closed or gone back meanwhile)
          if (box.isConnected) use(json)
        }, () => (this.say.textContent = 'That file could not be read.'))
      })
      row.append(back, this.button('Choose file', () => file.click()), this.button('Import text', () => use(area.value), 'main'))
      box.append(area, file, row)
    }
    return box
  }

  private area(label: string): HTMLTextAreaElement {
    const a = make('textarea')
    a.rows = 2
    a.spellcheck = false
    a.setAttribute('aria-label', label)
    a.setAttribute('autocapitalize', 'off')
    return a
  }

  private copy(area: HTMLTextAreaElement): void {
    area.select()
    const done = (ok: boolean): void => void (this.say.textContent = ok ? 'Copied.' : 'Select the text and copy it.')
    if (!navigator.clipboard) done(document.execCommand('copy'))
    else navigator.clipboard.writeText(area.value).then(() => done(true), () => done(document.execCommand('copy')))
  }

  private download(s: Slot, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const a = make('a')
    a.href = url
    a.download = fileName(s)
    this.root.append(a)
    a.click()
    a.remove()
    // (Safari reads it only after the click)
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
    this.say.textContent = `${a.download} is on its way to your downloads.`
  }

  private play(from: number | 'undo'): void {
    const error = this.host.play(from)
    this.say.textContent = error ?? 'Loading...'
    this.away = !error
  }

  /** While it is open the keys are the sheet's. (Keys let go still reach the city, or its hero would walk on.) */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
      // (the field does not get to hear of a key that is stopped up here)
      e.preventDefault()
      if (!e.isComposing && !e.repeat) this.body.querySelector<HTMLElement>('.ebmv-ask .main')?.click()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (this.away) return
      if (this.ask) this.list()
      else this.host.close()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const all = [...this.body.querySelectorAll<HTMLElement>('button,input:not([hidden]),textarea')]
      all[(all.indexOf(document.activeElement as HTMLElement) + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
    }
  }

  dispose(): void {
    this.root.remove()
  }
}
