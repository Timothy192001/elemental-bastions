// Voice chat's buttons and its panel (`ebvc-` CSS): Voice (the panel), Mic (on / off) and Talk (hold it, or V) at the
// right edge, under the thumb that does not walk. It holds no state of its own.
import type { VoiceChat, VoicePerson, VoiceTrouble } from './voice-chat.ts'
import type { MicState } from './mic.ts'

export interface VoicePanelOptions {
  /** Where the buttons go; the page's body by default. */
  parent?: HTMLElement
  /** The panel opened or closed: the walker stands still under it (`controls.enable(!open)`). */
  onOpen?: (open: boolean) => void
}

export interface VoicePanel {
  readonly isOpen: boolean
  close(): void
  destroy(): void
}

const TALK_KEY = 'KeyV'

const CSS = `
.ebvc-dock{position:fixed;z-index:20;right:max(14px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));display:flex;
  flex-direction:column;align-items:flex-end;gap:10px;pointer-events:none}
.ebvc-dock div{display:flex;gap:8px}
.ebvc-dock button,.ebvc-panel button{min-height:44px;border-radius:22px;border:1px solid rgba(255,226,160,.5);background:rgba(14,16,22,.82);color:#fff3d6;
  font:600 14px/1.1 system-ui,sans-serif;padding:0 16px;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;
  -webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;pointer-events:auto}
.ebvc-dock [hidden],.ebvc-panel [hidden],.ebvc-panel[hidden]{display:none}
.ebvc-dock button:focus-visible,.ebvc-panel button:focus-visible{outline:2px solid #fff3d6;outline-offset:2px}
.ebvc-dock .ebvc-talk{width:76px;height:76px;padding:0;border-radius:50%;touch-action:none}
.ebvc-root .ebvc-live{background:#2f7d4f;border-color:#a9efc4}
.ebvc-panel{position:fixed;z-index:21;box-sizing:border-box;right:max(14px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));
  width:min(360px,calc(100vw - 28px));max-height:calc(100dvh - 24px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));overflow:auto;
  overscroll-behavior:contain;padding:14px 16px;border-radius:14px;border:1px solid rgba(255,226,160,.35);background:rgba(14,16,22,.96);color:#f3e6c8;
  font:14px/1.35 system-ui,sans-serif}
.ebvc-panel h2{margin:0;font:600 20px/1.2 Georgia,serif}
.ebvc-panel h3{margin:12px 0 0;font:600 14px/1.2 system-ui,sans-serif;color:#d3c7ac}
.ebvc-panel p{margin:8px 0;color:#d3c7ac}
.ebvc-head,.ebvc-row{display:flex;align-items:center;gap:8px}
.ebvc-head{justify-content:space-between}
.ebvc-acts{display:flex;flex-wrap:wrap;gap:8px}
.ebvc-panel ul{margin:6px 0 0;padding:0;list-style:none}
.ebvc-row{padding:6px 0;border-top:1px solid rgba(243,230,200,.12)}
.ebvc-row span{flex:1;min-width:0;overflow-wrap:anywhere}
.ebvc-row small{display:block;color:#b9ad93}
.ebvc-row.ebvc-speaks small{color:#a9efc4}
.ebvc-row button{padding:0 12px;border-radius:10px}
`

const TROUBLE: Record<VoiceTrouble, string> = {
  version: 'This page is out of date. Load it again to talk.',
  full: 'Voice is full in this base. Try again later.',
  taken: 'You are in voice here already, in another window.',
  'not-allowed': 'You cannot join voice in this base.',
  offline: 'Voice could not be reached. Try again.',
  replaced: 'Voice went on in another window.',
}
const MIC: Partial<Record<MicState, string>> = {
  asking: 'Your browser is asking for the microphone.',
  denied: 'The microphone is blocked. Allow it in your browser\u2019s settings for this site.',
  missing: 'No microphone was found.',
  busy: 'The microphone could not be opened. Another app may be using it.',
}

export function personLine(p: VoicePerson): string {
  if (p.link === 'failed') return 'No connection, trying again'
  if (p.link === 'joining') return 'Connecting'
  if (p.muted) return 'Muted by you'
  return p.speaking ? 'Talking' : p.live ? 'Mic on' : 'Mic off'
}

/** The panel's one line on how things stand. */
export function stateLine(v: Pick<VoiceChat, 'state' | 'trouble' | 'muted' | 'mode' | 'micState'>): string {
  if (v.state === 'joining') return 'Joining voice'
  if (v.state === 'failed') return TROUBLE[v.trouble ?? 'offline']
  if (v.state === 'off') return 'Hear players near you. Your mic stays off until you turn it on. Voices go straight between players, so their devices can see your network address.'
  const mic = MIC[v.micState]
  if (mic) return mic
  if (v.muted) return 'Your mic is off. You can hear players near you.'
  return v.mode === 'open' ? 'Your mic is on. Players near you hear everything.' : 'Players near you hear you while you hold Talk or V.'
}

export function createVoicePanel(voice: VoiceChat, o: VoicePanelOptions = {}): VoicePanel {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.append(style)
  const parent = o.parent ?? document.body
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (text) e.textContent = text
    return e
  }
  const button = (text: string, tap: () => void, cls = ''): HTMLButtonElement => {
    const b = make('button', cls, text)
    b.type = 'button'
    b.addEventListener('click', tap)
    return b
  }
  const mic = (): void => void voice.setMuted(!voice.muted)

  // the buttons over the base
  const dock = make('div', 'ebvc-root ebvc-dock')
  const row = make('div')
  const dockMic = button('', mic)
  const dockOpen = button('Voice', () => show(!open))
  const talk = button('Talk', () => {}, 'ebvc-talk')
  row.append(dockMic, dockOpen)
  dock.append(row, talk)
  // (no focus by a press: Enter and Space belong to the game)
  for (const b of [dockMic, dockOpen, talk]) b.addEventListener('mousedown', (e) => e.preventDefault())

  // the panel
  const panel = make('section', 'ebvc-root ebvc-panel')
  panel.hidden = true
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', 'Voice')
  const head = make('div', 'ebvc-head')
  head.append(make('h2', '', 'Voice'), button('Close', () => show(false)))
  const line = make('p')
  line.setAttribute('role', 'status')
  const acts = make('div', 'ebvc-acts')
  const join = button('', () => (voice.state === 'on' || voice.state === 'joining' ? voice.leave() : voice.join()))
  const panelMic = button('', mic)
  const mode = button('', () => voice.setMode(voice.mode === 'push' ? 'open' : 'push'))
  acts.append(join, panelMic, mode)
  const people = make('ul')
  const blockedTitle = make('h3', '', 'Blocked')
  const blocked = make('ul')
  panel.append(head, line, acts, people, blockedTitle, blocked)
  parent.append(dock, panel)

  let open = false
  let asked = 0
  let shown = ''
  const rows = new Map<string, { li: HTMLLIElement; name: Text; small: HTMLElement; mute: HTMLButtonElement; block: HTMLButtonElement }>()

  const draw = (): void => {
    asked = 0
    const on = voice.state === 'on'
    dockMic.hidden = !on
    dockMic.textContent = panelMic.textContent = voice.muted ? 'Turn mic on' : 'Turn mic off'
    talk.hidden = !on || voice.muted || voice.mode !== 'push'
    talk.classList.toggle('ebvc-live', voice.talking)
    dockMic.classList.toggle('ebvc-live', voice.talking)
    if (!open) return
    const text = stateLine(voice)
    // (written only when it is new, or a screen reader says it again and again)
    if (text !== shown) line.textContent = shown = text
    join.textContent = on || voice.state === 'joining' ? 'Leave voice' : 'Join voice'
    panelMic.hidden = mode.hidden = !on
    mode.textContent = voice.mode === 'push' ? 'Switch to always on' : 'Switch to hold to talk'
    const now = voice.people()
    const here = new Set(now.map((p) => p.who))
    for (const [who, r] of rows) {
      if (here.has(who)) continue
      r.li.remove()
      rows.delete(who)
    }
    for (const p of now) {
      let r = rows.get(p.who)
      if (!r) {
        const li = make('li', 'ebvc-row')
        const label = make('span')
        const name = document.createTextNode('')
        const small = make('small')
        label.append(name, small)
        const mute = button('', () => voice.mutePerson(p.who, mute.getAttribute('aria-pressed') !== 'true'))
        const block = button('Block', () => voice.block(p.who, true))
        li.append(label, mute, block)
        people.append(li)
        rows.set(p.who, (r = { li, name, small, mute, block }))
      }
      r.name.data = p.name
      r.small.textContent = personLine(p)
      r.li.classList.toggle('ebvc-speaks', p.speaking && !p.muted)
      r.mute.textContent = p.muted ? 'Unmute' : 'Mute'
      r.mute.setAttribute('aria-pressed', String(p.muted))
      r.mute.setAttribute('aria-label', `${p.muted ? 'Unmute' : 'Mute'} ${p.name}`)
      r.block.setAttribute('aria-label', `Block ${p.name}`)
    }
    const away = voice.blocked()
    blockedTitle.hidden = !away.length
    if (blocked.childElementCount !== away.length || blocked.dataset.who !== away.map((b) => b.who).join(' ')) {
      blocked.dataset.who = away.map((b) => b.who).join(' ')
      blocked.replaceChildren(...away.map((b) => {
        const li = make('li', 'ebvc-row')
        const un = button('Unblock', () => voice.block(b.who, false))
        un.setAttribute('aria-label', `Unblock ${b.name}`)
        li.append(make('span', '', b.name), un)
        return li
      }))
    }
  }
  const before = voice.onchange
  voice.onchange = () => {
    before?.()
    asked ||= requestAnimationFrame(draw)
  }

  const show = (on: boolean): void => {
    if (open === on) return
    open = on
    panel.hidden = !on
    dockOpen.setAttribute('aria-expanded', String(on))
    draw()
    o.onOpen?.(on)
  }
  dockOpen.setAttribute('aria-expanded', 'false')

  // Talk: a finger may slide off it and still be heard, but never after it is lifted, or the page is left
  const press = (e: PointerEvent): void => {
    e.preventDefault()
    try {
      talk.setPointerCapture(e.pointerId)
    } catch {
      /* the finger is gone already */
    }
    voice.talk(true)
  }
  const lift = (): void => voice.talk(false)
  talk.addEventListener('pointerdown', press)
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) talk.addEventListener(t, lift)
  talk.addEventListener('contextmenu', (e) => e.preventDefault())
  const keyDown = (e: KeyboardEvent): void => {
    if (open && e.code === 'Escape') {
      e.stopImmediatePropagation()
      e.preventDefault()
      return show(false)
    }
    if (e.code !== TALK_KEY || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
    voice.talk(true)
  }
  const keyUp = (e: KeyboardEvent): void => {
    if (e.code === TALK_KEY) voice.talk(false)
  }
  // nobody listens in on a player who has put the game away
  const hidden = (): void => {
    if (document.hidden && !voice.muted) void voice.setMuted(true)
  }
  document.addEventListener('keydown', keyDown, true)
  document.addEventListener('keyup', keyUp, true)
  window.addEventListener('blur', lift)
  document.addEventListener('visibilitychange', hidden)
  draw()

  return {
    get isOpen() {
      return open
    },
    close: () => show(false),
    destroy() {
      show(false)
      voice.leave()
      voice.onchange = before
      cancelAnimationFrame(asked)
      document.removeEventListener('keydown', keyDown, true)
      document.removeEventListener('keyup', keyUp, true)
      window.removeEventListener('blur', lift)
      document.removeEventListener('visibilitychange', hidden)
      dock.remove()
      panel.remove()
      style.remove()
    },
  }
}
