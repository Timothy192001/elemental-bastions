// Customizing a base on its plan: place, move, turn, raise and remove pieces, change the faction style and the name.
// Works on a copy; nothing is kept until Save. A host with the 3D base builder can open that instead
// (`BaseGalleryOptions.onCustomize`).
import { FACTION_COLORS, FACTION_IDS, FACTION_NAMES, clamp } from '../../core/index.ts'
import {
  PLOT_HALF, addPiece, asTurn, baseStats, changePiece, countOf, dropPiece, footprint, pieceAt, placeBlock, quarterTurn, restyle,
  type BaseLayout, type PlaceBlock, type PlacedPiece, type Turn,
} from './baseLayout.ts'
import { drawBasePlan, planCell, planColor } from './basePicture.ts'
import { NAME_MAX, tidyName } from './baseSlotStore.ts'
import { button, el, hex } from './dom.ts'
import { MAX_LEVEL, PIECES, PIECE_KINDS, pieceName, type PieceKind } from './pieces.ts'

export interface PlanEditorOptions {
  layout: BaseLayout
  name: string
  /** Pieces cannot be raised past it. */
  cityLevel: number
  onSave: (layout: BaseLayout, name: string) => void
  onCancel: () => void
  say: (text: string) => void
}

export interface PlanEditor {
  readonly root: HTMLElement
  /** True if the key meant something here. */
  key(e: KeyboardEvent): boolean
  /** Leaves, asking once more if there are changes. */
  back(): void
  destroy(): void
}

const WHY: Readonly<Record<PlaceBlock, string>> = {
  outside: 'That is off the plot.',
  road: 'The gate road has to stay clear.',
  occupied: 'Something already stands there.',
  limit: 'This base has as many of those as it can hold.',
  full: 'This base is full.',
}

type Held = Pick<PlacedPiece, 'kind' | 'x' | 'z' | 'turn'>

export function createPlanEditor(o: PlanEditorOptions): PlanEditor {
  let layout = o.layout
  const past: BaseLayout[] = []
  const future: BaseLayout[] = []
  let picked: number | null = null
  /** The kind being placed, and which way it looks. */
  let brush: PieceKind | null = null
  let brushTurn: Turn = 0
  let ghost: (Held & { ok: boolean }) | null = null
  /** A piece under the finger: where on it the finger is. */
  let drag: { id: number; dx: number; dz: number; moved: boolean } | null = null
  let leaving = 0

  const root = el('div', 'ebmb-edit')
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Customize base')
  const head = el('div', 'ebmb-head')
  const back = button('Back', leave)
  const name = el('input')
  name.maxLength = NAME_MAX
  name.value = o.name
  name.setAttribute('aria-label', 'Base name')
  const undo = button('Undo', () => step(past, future))
  const redo = button('Redo', () => step(future, past))
  const save = button('Save', () => {
    const tidy = tidyName(name.value)
    if (!tidy) {
      o.say('Give the base a name first.')
      name.focus()
    } else o.onSave(layout, tidy)
  }, 'ebmb-go')
  head.append(back, name, undo, redo, save)

  const work = el('div', 'ebmb-work')
  const stage = el('div', 'ebmb-plan')
  const canvas = el('canvas')
  canvas.tabIndex = 0
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', 'Plan of the base, gate at the bottom')
  stage.append(canvas)
  const side = el('div', 'ebmb-side')
  const stats = el('dl', 'ebmb-stats')
  const warn = el('p', 'ebmb-warn', 'The wall has a gap: attackers walk straight in.')
  const pick = el('div', 'ebmb-pick')
  const styles = el('div', 'ebmb-styles')
  const styleButtons = FACTION_IDS.map((f) => {
    const b = button(FACTION_NAMES[f], () => commit(restyle(layout, f)))
    b.style.setProperty('--c', hex(FACTION_COLORS[f].main))
    styles.append(b)
    return { f, b }
  })
  const parts = el('div', 'ebmb-parts')
  const partButtons = PIECE_KINDS.map((kind) => {
    const b = button('', () => {
      brush = brush === kind ? null : kind
      picked = null
      ghost = null
      draw()
    })
    const dot = el('i')
    dot.style.background = planColor(kind)
    const word = el('span')
    const left = el('small')
    b.append(dot, word, left)
    parts.append(b)
    return { kind, b, word, left }
  })
  const grow = button('Bigger plot', () => commit({ ...layout, plotLevel: layout.plotLevel + 1 }))
  side.append(stats, warn, pick, parts, styles, grow)
  work.append(stage, side)
  root.append(head, work)

  let size = 0
  const fit = (): void => {
    size = Math.max(120, Math.floor(Math.min(stage.clientWidth, stage.clientHeight)))
    canvas.style.width = canvas.style.height = `${size}px`
    drawPlan()
  }
  const sizes = new ResizeObserver(fit)
  sizes.observe(stage)

  function drawPlan(): void {
    if (size) drawBasePlan(canvas, layout, size, { picked, ghost })
  }

  function commit(next: BaseLayout): void {
    if (next === layout) return
    past.push(layout)
    if (past.length > 100) past.shift()
    future.length = 0
    layout = next
    draw()
  }

  function step(from: BaseLayout[], to: BaseLayout[]): void {
    const next = from.pop()
    if (!next) return
    to.push(layout)
    layout = next
    if (!layout.pieces.some((p) => p.id === picked)) picked = null
    draw()
  }

  const selected = (): PlacedPiece | null => layout.pieces.find((p) => p.id === picked) ?? null

  function move(p: PlacedPiece, to: { x: number; z: number; turn: Turn }): void {
    const why = placeBlock(layout, p.kind, to.x, to.z, to.turn, p.id)
    if (why) o.say(WHY[why])
    else if (to.x !== p.x || to.z !== p.z || to.turn !== p.turn) commit(changePiece(layout, p.id, to))
  }

  function turn(): void {
    const p = selected()
    if (p) move(p, quarterTurn(p))
    else if (brush) {
      brushTurn = asTurn(brushTurn + 1)
      if (ghost) ghost = hold(ghost.kind, ghost.x, ghost.z, brushTurn)
      draw()
    }
  }

  function remove(): void {
    const p = selected()
    if (!p) return
    picked = null
    commit(dropPiece(layout, p.id))
  }

  const topLevel = clamp(o.cityLevel, 1, MAX_LEVEL)
  function raise(by: number): void {
    const p = selected()
    if (!p) return
    const level = clamp(p.level + by, 1, Math.max(topLevel, p.level))
    if (level !== p.level) commit(changePiece(layout, p.id, { level }))
  }

  function drawPick(): void {
    const p = selected()
    pick.replaceChildren()
    if (p) {
      const lower = button('Level −', () => raise(-1))
      const higher = button('Level +', () => raise(1))
      lower.disabled = p.level <= 1
      higher.disabled = p.level >= topLevel
      const row = el('div', 'ebmb-row')
      row.append(button('Turn', turn), lower, higher, button('Remove', remove, 'ebmb-danger'))
      pick.append(el('strong', '', `${pieceName(p.kind, layout.faction)}, level ${p.level}`), row)
    } else if (brush) {
      const row = el('div', 'ebmb-row')
      row.append(button('Turn', turn), button('Done', () => { brush = null; ghost = null; draw() }))
      pick.append(el('strong', '', `Placing: ${pieceName(brush, layout.faction)}`), el('p', 'ebmb-hint', 'Tap the plan where it should stand.'), row)
    } else pick.append(el('p', 'ebmb-hint', 'Tap a piece to change it, drag it to move it, or choose something to add.'))
  }

  function draw(): void {
    const s = baseStats(layout)
    stats.replaceChildren(...([['Defense', s.defense], ['Army', s.army], ['Buildings', s.buildings]] as const).map(([word, n]) => {
      const d = el('div')
      d.append(el('dt', '', word), el('dd', '', String(n)))
      return d
    }))
    warn.hidden = s.enclosed
    undo.disabled = !past.length
    redo.disabled = !future.length
    grow.disabled = layout.plotLevel >= PLOT_HALF.length - 1
    for (const { f, b } of styleButtons) b.setAttribute('aria-pressed', String(f === layout.faction))
    for (const { kind, b, word, left } of partButtons) {
      const n = PIECES[kind].limit - countOf(layout, kind)
      word.textContent = pieceName(kind, layout.faction)
      left.textContent = n ? String(n) : 'none left'
      b.disabled = n <= 0 && brush !== kind
      b.setAttribute('aria-pressed', String(brush === kind))
    }
    const inPick = pick.contains(document.activeElement)
    drawPick()
    // The buttons were made anew: keep the keyboard on the plan rather than nowhere.
    if (inPick) canvas.focus({ preventScroll: true })
    drawPlan()
  }

  // ---------- the hand on the plan ----------

  function cellAt(e: PointerEvent): { x: number; z: number } {
    const r = canvas.getBoundingClientRect()
    const u = planCell(layout, size)
    return { x: Math.floor((e.clientX - r.left - size / 2) / u), z: Math.floor((e.clientY - r.top - size / 2) / u) }
  }

  /** A piece held with its lowest cell at x, z; the brush is held by its middle. */
  function hold(kind: PieceKind, x: number, z: number, t: Turn, moving: number | null = null): Held & { ok: boolean } {
    return { kind, x, z, turn: t, ok: placeBlock(layout, kind, x, z, t, moving) === null }
  }
  function brushAt(c: { x: number; z: number }): void {
    if (!brush) return
    const { w, d } = footprint(brush, brushTurn)
    ghost = hold(brush, c.x - Math.floor(w / 2), c.z - Math.floor(d / 2), brushTurn)
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    canvas.setPointerCapture(e.pointerId)
    const c = cellAt(e)
    if (brush) {
      brushAt(c)
      drawPlan()
      return
    }
    const p = pieceAt(layout, c.x, c.z)
    picked = p?.id ?? null
    drag = p && { id: p.id, dx: c.x - p.x, dz: c.z - p.z, moved: false }
    draw()
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!e.isPrimary) return
    const c = cellAt(e)
    if (brush) brushAt(c)
    else if (drag) {
      const p = selected()
      if (!p) return
      const [x, z] = [c.x - drag.dx, c.z - drag.dz]
      drag.moved ||= x !== p.x || z !== p.z
      ghost = drag.moved ? hold(p.kind, x, z, p.turn, p.id) : null
    } else return
    drawPlan()
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!e.isPrimary) return
    const held = ghost
    const wasDrag = drag
    drag = null
    ghost = null
    if (brush && held) {
      const why = placeBlock(layout, held.kind, held.x, held.z, held.turn)
      if (why) {
        o.say(WHY[why])
        drawPlan()
      } else {
        const next = addPiece(layout, held.kind, held.x, held.z, held.turn)
        if (countOf(next, held.kind) >= PIECES[held.kind].limit) brush = null
        commit(next)
      }
    } else if (wasDrag && held) {
      const p = selected()
      if (p) move(p, held)
      drawPlan()
    }
  })
  const letGo = (): void => {
    drag = null
    ghost = null
    drawPlan()
  }
  canvas.addEventListener('pointercancel', letGo)
  canvas.addEventListener('pointerleave', () => { if (!drag) letGo() })

  // ---------- leaving ----------

  function leave(): void {
    const dirty = layout !== o.layout || tidyName(name.value) !== o.name
    if (dirty && !leaving) {
      back.textContent = 'Discard changes?'
      back.classList.add('ebmb-danger', 'ebmb-sure')
      leaving = window.setTimeout(() => {
        leaving = 0
        back.textContent = 'Back'
        back.classList.remove('ebmb-danger', 'ebmb-sure')
      }, 4000)
      return
    }
    o.onCancel()
  }

  function key(e: KeyboardEvent): boolean {
    if (e.target === name) return false
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      if (e.shiftKey) step(future, past)
      else step(past, future)
      return true
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    if (e.key === 'Escape' && (brush || picked !== null)) {
      brush = null
      picked = null
      ghost = null
      draw()
      return true
    }
    if (e.key === 'r' || e.key === 'R') {
      turn()
      return true
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      remove()
      return true
    }
    const p = selected()
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!p || !by) return false
    move(p, { x: p.x + by[0], z: p.z + by[1], turn: p.turn })
    return true
  }

  draw()
  return {
    root,
    key,
    back: leave,
    destroy() {
      clearTimeout(leaving)
      sizes.disconnect()
      root.remove()
    },
  }
}
