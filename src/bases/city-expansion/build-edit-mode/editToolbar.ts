// The edit mode's buttons: the shelf of pieces, what can be done with the one in hand, and the way out. Draws what it is
// told and says what was pressed; decides nothing.
import { GROUP_LIMIT, PIECES, PIECE_GROUPS, PIECE_KINDS, pieceInfo, type PieceGroup, type PieceKind } from './catalog.ts'
import { addEditStyles } from './styles.ts'

export type ToolAction = 'undo' | 'redo' | 'reset' | 'cancel' | 'done' | 'place' | 'turn' | 'remove' | 'putBack' | 'viewTurn' | 'closer' | 'farther'

export interface ToolbarState {
  /** in the hand, or only chosen */
  piece: { kind: PieceKind; held: boolean; isNew: boolean; refused: boolean } | null
  say: string
  bad: boolean
  counts: Readonly<Record<PieceGroup, number>>
  undo: boolean
  redo: boolean
  reset: boolean
}

/** A piece's ground, to scale within its group, with its front marked. */
function planSvg(kind: PieceKind): string {
  const { box, group } = pieceInfo(kind)
  const wide = Math.max(...PIECE_KINDS.filter((k) => pieceInfo(k).group === group).map((k) => Math.max(pieceInfo(k).box.x1 - pieceInfo(k).box.x0, pieceInfo(k).box.z1 - pieceInfo(k).box.z0)))
  const k = 32 / wide
  const w = Math.max(5, (box.x1 - box.x0) * k)
  const h = Math.max(5, (box.z1 - box.z0) * k)
  const [x, y] = [20 - w / 2, 18 - h / 2]
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="#cdbf9f" fill-opacity=".35" stroke="#f3e6c8" stroke-width="1.5"/><path d="M16.5 ${y + h + 1.5}h7l-3.5 4z" fill="#f3e6c8"/></svg>`
}

export class EditToolbar {
  readonly root = document.createElement('div')
  /** Covers the picture and takes the presses meant for the city. */
  readonly field: HTMLElement
  private readonly parent: HTMLElement
  private readonly pick: (kind: PieceKind) => void
  private readonly act: (what: ToolAction) => void
  private group: PieceGroup = 'building'

  constructor(parent: HTMLElement, color: number, pick: (kind: PieceKind) => void, act: (what: ToolAction) => void) {
    this.parent = parent
    this.pick = pick
    this.act = act
    addEditStyles()
    const { root } = this
    root.className = 'ebbe-root'
    root.hidden = true
    root.setAttribute('role', 'group')
    root.setAttribute('aria-label', 'Build mode')
    root.style.setProperty('--c', `#${color.toString(16).padStart(6, '0')}`)
    const b = (what: ToolAction, text: string, more = ''): string => `<button type="button" data-act="${what}" ${more}>${text}</button>`
    root.innerHTML = `<div class="ebbe-field" tabindex="-1"></div>
      <div class="ebbe-top"><h2>Build</h2>${b('undo', 'Undo')}${b('redo', 'Redo')}${b('reset', 'Start over', 'title="Back to the city as it came"')}${b('cancel', 'Cancel')}${b('done', 'Done', 'class="go"')}</div>
      <div class="ebbe-side">${b('viewTurn', '⟳', 'aria-label="Turn the view" title="Turn the view (E)"')}${b('closer', '+', 'aria-label="Closer"')}${b('farther', '−', 'aria-label="Farther"')}</div>
      <div class="ebbe-foot"><p class="ebbe-say" role="status"></p>
        <div class="ebbe-act">${b('place', 'Place', 'class="go"')}${b('turn', 'Turn', 'title="R"')}${b('remove', 'Remove', 'title="Delete"')}${b('putBack', 'Put back', 'title="Escape"')}</div>
        <div class="ebbe-shelf"><div class="ebbe-tabs" role="tablist" aria-label="Kinds of pieces">${PIECE_GROUPS.map((g) => `<button type="button" role="tab" data-group="${g.id}">${g.name} <small></small></button>`).join('')}</div>
        <div class="ebbe-cards">${PIECE_KINDS.map((k) => `<button type="button" data-kind="${k}">${planSvg(k)}<span>${PIECES[k].name}</span></button>`).join('')}</div></div>
      </div>`
    this.field = root.querySelector('.ebbe-field')!
    root.addEventListener('click', this.click)
    // (what is pressed here is not the walk's: its hands listen further out)
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel'] as const) root.addEventListener(t, this.keepIn)
    parent.append(root)
    this.tabs()
  }

  show(on: boolean): void {
    this.root.hidden = !on
    this.parent.classList.toggle('ebbe-on', on)
    if (on) this.field.focus({ preventScroll: true })
  }

  set(s: ToolbarState): void {
    const { root } = this
    const $ = (what: ToolAction): HTMLButtonElement => root.querySelector(`[data-act="${what}"]`)!
    $('undo').disabled = !s.undo
    $('redo').disabled = !s.redo
    $('reset').disabled = !s.reset
    const p = s.piece
    root.classList.toggle('busy', !!p)
    root.querySelector<HTMLElement>('.ebbe-act')!.hidden = !p
    $('place').hidden = !p?.held
    $('place').disabled = !!p?.refused
    $('remove').hidden = !p || p.isNew
    $('putBack').textContent = p?.isNew ? 'Stop' : p?.held ? 'Put back' : 'Deselect'
    const say = root.querySelector<HTMLElement>('.ebbe-say')!
    if (say.textContent !== s.say) say.textContent = s.say
    say.hidden = !s.say
    say.classList.toggle('bad', s.bad)
    for (const t of root.querySelectorAll<HTMLElement>('[data-group]')) {
      const g = t.dataset.group as PieceGroup
      t.querySelector('small')!.textContent = `${s.counts[g]}/${GROUP_LIMIT[g]}`
    }
    for (const c of root.querySelectorAll<HTMLElement>('[data-kind]')) c.setAttribute('aria-pressed', String(!!p?.isNew && p.kind === c.dataset.kind))
  }

  private tabs(): void {
    for (const t of this.root.querySelectorAll<HTMLElement>('[data-group]')) t.setAttribute('aria-selected', String(t.dataset.group === this.group))
    for (const c of this.root.querySelectorAll<HTMLElement>('[data-kind]')) c.hidden = pieceInfo(c.dataset.kind as PieceKind).group !== this.group
    this.root.querySelector('.ebbe-cards')!.scrollLeft = 0
  }

  private readonly keepIn = (e: Event): void => e.stopPropagation()

  private readonly click = (e: MouseEvent): void => {
    e.stopPropagation()
    const b = (e.target as Element).closest('button')
    if (!b) return
    // (after a click, Enter and Space belong to the city again; whoever came by Tab stays where they are)
    if (e.detail > 0) this.field.focus({ preventScroll: true })
    const { act, group, kind } = b.dataset
    if (act) this.act(act as ToolAction)
    else if (kind) this.pick(kind as PieceKind)
    else if (group) {
      this.group = group as PieceGroup
      this.tabs()
    }
  }

  dispose(): void {
    this.show(false)
    this.root.remove()
  }
}
