// The Friends and safety screen (prefix ebsf-): friends and requests, blocked players, one player's card, and the
// report form. It holds no lists of its own: everything is read from and done through the `Safety` it is given.
import { safeName } from './name-filter.ts'
import { REPORT_REASONS, SAFETY, friendState, isBlocked, type Friend, type Player, type Refusal, type ReportReason } from './rules.ts'
import type { Safety } from './safety.ts'

export interface SafetyPanelProps {
  safety: Safety
  onClose?: () => void
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
}

export interface SafetyPanel {
  open(list?: 'friends' | 'blocked'): void
  /** One player's card: add, block or report. For a tap on a name anywhere in the game. */
  openPlayer(player: Player): void
  close(): void
  readonly isOpen: boolean
  /** Takes the overlay off the page for good. */
  destroy(): void
}

const CSS = `
.ebsf-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;overflow:auto;
  overscroll-behavior:contain;touch-action:pan-y;color:#f3e6c8;background:#14110e;
  font:15px/1.35 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.ebsf-root *{box-sizing:border-box}
.ebsf-root[hidden]{display:none}
.ebsf-head,.ebsf-body{width:100%;max-width:760px;margin:0 auto}
.ebsf-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.ebsf-head h2{margin:0 auto 0 0;font:600 clamp(20px,3.4vh,30px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;overflow-wrap:anywhere}
.ebsf-root button{min-height:44px;padding:0 14px;border:1px solid rgba(243,230,200,.35);border-radius:10px;background:transparent;color:inherit;
  font:600 15px/1.1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebsf-root button[aria-pressed=true],.ebsf-root button[aria-checked=true]{border-color:#e8c36a;box-shadow:inset 0 0 0 1px #e8c36a;background:rgba(232,195,106,.16)}
.ebsf-root .ebsf-main{border:0;background:#e8c36a;color:#14110e}
.ebsf-root :is(button,textarea,input):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebsf-list{margin:0;padding:0;list-style:none}
.ebsf-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid rgba(243,230,200,.14)}
.ebsf-who{flex:1 1 150px;min-width:0;overflow-wrap:anywhere}
.ebsf-who b{display:block;font-size:17px}
.ebsf-dim{margin:0;color:#d3c7ac}
.ebsf-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.ebsf-reasons{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px}
.ebsf-root textarea{display:block;width:100%;height:60px;margin-top:8px;padding:8px 10px;resize:none;border:1px solid rgba(243,230,200,.35);border-radius:10px;
  background:#1b1713;color:inherit;font:16px/1.3 "Avenir Next","Segoe UI",sans-serif;user-select:text;-webkit-user-select:text}
.ebsf-send{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-top:8px}
.ebsf-send label{display:flex;align-items:center;gap:10px;min-height:44px;margin-right:auto;cursor:pointer}
.ebsf-send input{width:22px;height:22px;margin:0;accent-color:#e8c36a}
.ebsf-say{min-height:1.35em;margin:0 auto;color:#e8c36a}
@media (max-width:480px){.ebsf-head h2{flex:1 1 100%}}
`

const REFUSED: Record<Refusal, string> = {
  player: 'That cannot be done for this player.',
  blocked: 'You blocked this player. Unblock them first.',
  already: 'You have already done that.',
  full: 'Your list is full.',
  note: 'Please say in a few words what happened.',
}
const REPORT_REFUSED: Partial<Record<Refusal, string>> = {
  already: 'You already reported this today.',
  full: 'That is all the reports for today.',
}

const FRIEND_TEXT: Record<Friend['state'], string> = { in: 'Wants to be friends', out: 'Request sent', friends: 'Friend' }
const FRIEND_ORDER: readonly Friend['state'][] = ['in', 'friends', 'out']

type View = { at: 'friends' | 'blocked' } | { at: 'player' | 'report'; player: Player }

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(text: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

export function createSafetyPanel(props: SafetyPanelProps): SafetyPanel {
  const { safety } = props
  if (!document.getElementById('ebsf-css')) {
    const s = make('style', '', CSS)
    s.id = 'ebsf-css'
    document.head.append(s)
  }
  let isOpen = false
  let view: View = { at: 'friends' }
  /** The list the player's card was opened from; null when it was opened from the game. */
  let from: 'friends' | 'blocked' | null = 'friends'
  let returnFocus: HTMLElement | null = null

  const root = make('div', 'ebsf-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Friends and safety')
  const title = make('h2', '')
  const friendsTab = button('Friends', () => go({ at: 'friends' }))
  const blockedTab = button('Blocked', () => go({ at: 'blocked' }))
  const back = button('Back', goBack)
  const closeButton = button('Close', close)
  const head = make('div', 'ebsf-head')
  head.append(title, friendsTab, blockedTab, back, closeButton)
  const body = make('div', 'ebsf-body')
  const note = make('p', 'ebsf-say ebsf-body')
  note.setAttribute('role', 'status')
  root.append(head, note, body)
  ;(props.parent ?? document.body).append(root)

  function go(next: View): void {
    view = next
    note.textContent = ''
    root.scrollTop = 0
    show()
  }

  function goBack(): void {
    if (view.at === 'report') go({ at: 'player', player: view.player })
    else if (view.at === 'player' && from) go({ at: from })
    else close()
  }

  /** Do something and say how it went. */
  function act(why: Refusal | null, done: string): void {
    note.textContent = why ? REFUSED[why] : done
  }

  function row(p: Player, about: string, ...buttons: HTMLButtonElement[]): HTMLElement {
    const li = make('li', 'ebsf-row')
    const who = make('div', 'ebsf-who')
    const name = safeName(p.name)
    who.append(make('b', '', name))
    if (about) who.append(make('span', 'ebsf-dim', about))
    for (const b of buttons) b.setAttribute('aria-label', `${b.textContent}: ${name}`)
    li.append(who, ...buttons)
    return li
  }

  const more = (player: Player): HTMLButtonElement => button('More', () => go({ at: 'player', player }))

  function friendRow(f: Friend): HTMLElement {
    const name = safeName(f.name)
    const about = FRIEND_TEXT[f.state]
    if (f.state === 'friends') return row(f, about, more(f))
    if (f.state === 'out') return row(f, about, button('Take back', () => act(safety.remove(f.id), 'Request taken back.')), more(f))
    return row(f, about,
      button('Accept', () => act(safety.accept(f.id), `You and ${name} are friends.`), 'ebsf-main'),
      button('Decline', () => act(safety.remove(f.id), 'Request declined.')), more(f))
  }

  function list(rows: HTMLElement[], empty: string): HTMLElement {
    if (!rows.length) return make('p', 'ebsf-dim', empty)
    const ul = make('ul', 'ebsf-list')
    ul.append(...rows)
    return ul
  }

  function playerCard(p: Player): HTMLElement[] {
    const s = safety.state
    const name = safeName(p.name)
    const blocked = isBlocked(s, p.id)
    const state = friendState(s, p.id)
    const acts = make('div', 'ebsf-acts')
    if (!blocked && !state) acts.append(button('Add friend', () => act(safety.request(p), 'Friend request made.'), 'ebsf-main'))
    if (state === 'in') acts.append(button('Accept request', () => act(safety.accept(p.id), `You and ${name} are friends.`), 'ebsf-main'))
    if (state) {
      const text = state === 'friends' ? 'Remove friend' : state === 'in' ? 'Decline request' : 'Take back request'
      acts.append(button(text, () => act(safety.remove(p.id), state === 'friends' ? 'Friend removed.' : 'Request removed.')))
    }
    acts.append(blocked
      ? button('Unblock', () => act(safety.unblock(p.id), `${name} is unblocked.`))
      : button('Block', () => act(safety.block(p), `${name} is blocked.`)))
    acts.append(button('Report', () => go({ at: 'report', player: p })))
    const about = blocked
      ? 'Blocked. They cannot talk to you, trade with you or challenge you.'
      : state ? FRIEND_TEXT[state] : 'Blocking someone stops voice, trades, challenges and messages between you.'
    return [make('p', 'ebsf-dim', about), acts]
  }

  function reportForm(p: Player): HTMLElement[] {
    let reason: ReportReason | null = null
    const reasons = make('div', 'ebsf-reasons')
    reasons.setAttribute('role', 'radiogroup')
    reasons.setAttribute('aria-label', 'What happened?')
    for (const [id, text] of Object.entries(REPORT_REASONS) as [ReportReason, string][]) {
      const b = button(text, () => {
        reason = id
        note.textContent = ''
        for (const x of reasons.children) x.setAttribute('aria-checked', String(x === b))
      })
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-checked', 'false')
      reasons.append(b)
    }
    const words = make('textarea', '')
    words.maxLength = SAFETY.note
    words.placeholder = 'What happened? (optional)'
    words.setAttribute('aria-label', 'What happened, in your own words')
    const send = make('div', 'ebsf-send')
    const also = make('input', '')
    also.type = 'checkbox'
    also.checked = true
    const label = make('label', '')
    label.append(also, 'Block this player too')
    if (!isBlocked(safety.state, p.id)) send.append(label)
    send.append(button('Send report', () => {
      if (!reason) {
        note.textContent = 'Choose what happened first.'
        return
      }
      const why = safety.report({ player: p, reason, note: words.value })
      if (why) {
        note.textContent = REPORT_REFUSED[why] ?? REFUSED[why]
        return
      }
      const wantBlock = also.checked && !isBlocked(safety.state, p.id)
      const notBlocked = wantBlock ? safety.block(p) : null
      go({ at: 'player', player: p })
      note.textContent = `Thank you. Your report is saved${notBlocked ? `, but the block was not: ${REFUSED[notBlocked]}` : wantBlock ? ' and the player is blocked.' : '.'}`
    }, 'ebsf-main'))
    return [reasons, words, send]
  }

  function show(): void {
    const s = safety.state
    const card = view.at === 'player' || view.at === 'report' ? safeName(view.player.name) : ''
    title.textContent = view.at === 'report' ? `Report ${card}` : card || 'Friends and safety'
    friendsTab.hidden = blockedTab.hidden = card !== ''
    back.hidden = view.at !== 'report' && !(view.at === 'player' && from)
    friendsTab.setAttribute('aria-pressed', String(view.at === 'friends'))
    blockedTab.setAttribute('aria-pressed', String(view.at === 'blocked'))
    const asked = s.friends.filter((f) => f.state === 'in').length
    friendsTab.textContent = asked ? `Friends (${asked} new)` : 'Friends'
    if (view.at === 'friends') {
      from = 'friends'
      const rows = FRIEND_ORDER.flatMap((state) => s.friends.filter((f) => f.state === state)).map(friendRow)
      body.replaceChildren(list(rows, 'No friends yet. Tap a player\'s name to add them.'))
    } else if (view.at === 'blocked') {
      from = 'blocked'
      const rows = s.blocked.map((b) => row(b, '', button('Unblock', () => act(safety.unblock(b.id), `${safeName(b.name)} is unblocked.`)), more(b)))
      body.replaceChildren(list(rows, 'You have not blocked anyone.'))
    } else if ('player' in view) {
      body.replaceChildren(...(view.at === 'report' ? reportForm(view.player) : playerCard(view.player)))
    }
    // the button that was pressed may be gone
    if (isOpen && (!root.contains(document.activeElement) || (document.activeElement as HTMLElement).hidden)) {
      closeButton.focus({ preventScroll: true })
    }
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      goBack()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const stops = [...root.querySelectorAll<HTMLElement>('button,textarea,input')].filter((x) => !x.hidden)
      const at = stops.indexOf(document.activeElement as HTMLElement)
      stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    }
  }

  // the form is left as it is: news from outside must not wipe what is being written
  const stopListening = safety.onChange(() => {
    if (isOpen && view.at !== 'report') show()
  })

  function start(next: View): void {
    if (!isOpen) {
      isOpen = true
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      window.addEventListener('keydown', onKey, true)
    }
    go(next)
  }

  function shut(): void {
    isOpen = false
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function close(): void {
    if (!isOpen) return
    shut()
    props.onClose?.()
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open: (at = 'friends') => start({ at }),
    openPlayer(player) {
      from = null
      start({ at: 'player', player })
    },
    close,
    get isOpen() { return isOpen },
    destroy() {
      if (isOpen) shut()
      stopListening()
      root.remove()
    },
  }
}
