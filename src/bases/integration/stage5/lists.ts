// The two lists of Stage 5: the bases one can visit (over the menu), and who is here (over a visit). They decide nothing.
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { factionBadge } from '../../social/presence/index.ts'
import { button, make } from './styles.ts'

export interface BaseRow {
  id: string
  owner: string
  faction: FactionId
  level: number
  /** e.g. "2 of 8 visitors" */
  more: string
  friend?: boolean
  /** why it cannot be visited now */
  shut?: string
}
export interface BasesView {
  /** a line about the connection, '' = all is well */
  status: string
  /** the player's own gates; null: there is no server to open them on */
  gates: 'open' | 'shut' | null
  requests: number
  /** null: still being asked for */
  players: readonly BaseRow[] | null
  outposts: readonly BaseRow[]
}
export interface PersonRow {
  id: string
  name: string
  faction: FactionId
  level: number
  /** e.g. "Owner", "Friend" */
  more: string
}

interface Sheet<V> {
  show(v: V): void
  close(): void
}

/** An overlay that keeps keys and pointers from what lies under it. Escape closes it. */
function sheet(cls: string, label: string, heads: readonly HTMLElement[], onClose: () => void): { root: HTMLElement; close(): void } {
  const root = make('div', cls)
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', label)
  const head = make('div', 'ebso-head')
  const shut = button('Close', onClose)
  head.append(make('h2', '', label), ...heads, shut)
  root.append(head)
  const key = (e: KeyboardEvent): void => {
    // (a panel that was opened from here lies on top and has its own Escape)
    const up = [...document.querySelectorAll('[aria-modal="true"]')].filter((d) => d.getClientRects().length > 0)
    if (up[up.length - 1] !== root) return
    if (e.key === 'Escape' && !e.repeat) onClose()
    // Tab, Enter and Space are the buttons'; the rest would reach the game
    else if (['Tab', 'Enter', ' '].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  window.addEventListener('keydown', key, true)
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'touchstart', 'touchmove', 'touchend', 'wheel', 'click']) root.addEventListener(t, (e) => e.stopPropagation())
  document.body.append(root)
  shut.focus({ preventScroll: true })
  return {
    root,
    close() {
      window.removeEventListener('keydown', key, true)
      root.remove()
    },
  }
}

/** Puts `rows` into `into`, and leaves the focus on the button that had it. */
function fill(into: HTMLElement, rows: readonly HTMLElement[]): void {
  const at = into.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined
  const top = into.scrollTop
  into.replaceChildren(...rows)
  into.scrollTop = top
  if (at) into.querySelector<HTMLElement>(`[data-key="${at}"]`)?.focus({ preventScroll: true })
}

function row(f: FactionId, name: string, line: string, buttons: readonly HTMLElement[]): HTMLElement {
  const r = make('div', 'ebso-row')
  r.innerHTML = factionBadge(f, 26)
  const who = make('div', 'ebso-who')
  who.append(make('b', '', name), make('span', '', line))
  r.append(who, ...buttons)
  return r
}

export function openBases(o: { onClose(): void; onVisit(id: string): void; onGates(open: boolean): void; onOwn(): void; onSafety(): void }): Sheet<BasesView> {
  const safety = button('Friends', o.onSafety)
  const s = sheet('ebso-list', 'Visit Bases', [safety], o.onClose)
  const body = make('div', 'ebso-body')
  const [own, others] = [make('div', 'ebso-col'), make('div', 'ebso-col')]
  body.append(own, others)
  s.root.append(body)
  const base = (b: BaseRow): HTMLElement => {
    const go = button('Visit', () => o.onVisit(b.id), 'go')
    go.dataset.key = b.id
    go.disabled = !!b.shut
    go.setAttribute('aria-label', `Visit ${b.owner}`)
    return row(b.faction, b.owner, [b.friend ? 'Friend' : '', `${FACTION_NAMES[b.faction]} base, level ${b.level}`, b.shut || b.more].filter(Boolean).join(' · '), [go])
  }
  return {
    show(v) {
      safety.textContent = v.requests ? `Friends (${v.requests})` : 'Friends'
      const mine: HTMLElement[] = [make('h3', '', 'Your base')]
      if (v.gates === null) mine.push(make('p', '', 'Opening your own gates needs the game\'s server, which is not up yet. Until then you can visit the outposts.'))
      else {
        const gates = button(v.gates === 'open' ? 'Close my gates' : 'Open my gates', () => o.onGates(v.gates !== 'open'), v.gates === 'open' ? '' : 'go')
        gates.dataset.key = 'gates'
        const box = make('div', 'ebso-own')
        box.append(gates)
        if (v.gates === 'open') {
          const walk = button('Meet visitors', o.onOwn, 'go')
          walk.dataset.key = 'own'
          box.append(walk)
        }
        mine.push(make('p', '', v.gates === 'open' ? 'Your gates are open while you play. Visitors can look around, and change nothing.' : 'Open your gates and other players can walk about in your base. They can change nothing.'), box)
      }
      if (v.status) mine.push(make('p', '', v.status))
      fill(own, mine)
      const rest: HTMLElement[] = []
      if (v.players) {
        rest.push(make('h3', '', 'Open bases'))
        rest.push(...(v.players.length ? v.players.map(base) : [make('p', '', 'Nobody has their gates open right now.')]))
      }
      rest.push(make('h3', '', 'Outposts'), ...v.outposts.map(base))
      fill(others, rest)
    },
    close: s.close,
  }
}

export function openPeople(o: { onClose(): void; onTrade(id: string): void; onPlayer(id: string): void; onSafety(): void }): Sheet<readonly PersonRow[]> {
  const s = sheet('ebso-people', 'Who is here', [button('Friends', o.onSafety)], o.onClose)
  const col = make('div', 'ebso-col')
  s.root.append(col)
  return {
    show(v) {
      fill(col, v.length ? v.map((p) => {
        const trade = button('Trade', () => o.onTrade(p.id))
        const more = button('More', () => o.onPlayer(p.id))
        trade.dataset.key = `t-${p.id}`
        more.dataset.key = `m-${p.id}`
        more.setAttribute('aria-label', `Befriend, block or report ${p.name}`)
        return row(p.faction, p.name, [`${FACTION_NAMES[p.faction]}, level ${p.level}`, p.more].filter(Boolean).join(' · '), [trade, more])
      }) : [make('p', '', 'Nobody else is here right now.')])
    },
    close: s.close,
  }
}
