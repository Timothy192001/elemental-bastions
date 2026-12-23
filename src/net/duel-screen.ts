// Online 1v1: everything the player sees of it, in one overlay of its own (`ebi-` CSS): finding an opponent, inviting a
// friend, the duel with its buttons, the end. It shares no element, style or key handler with the single-player game:
// while it is open, keys and touches stay in here.

import { BEND_KITS, BEND_MOVES, FAMILY_NAME, groupMoves, kitFor, stanceOf, stancesOf, type BendFamily, type BendMoveId, type BendStance } from '../game/bending-moves.ts'
import { BLOCK_KEY, STANCE_KEY, keyCap, keyMove, moveKeys, useBendKit } from '../game/bending-input.ts'
import { COMBO_LAST } from '../game/combo.ts'
import { countHit, dropCount, newCount, stepCount } from '../game/combo-count.ts'
import { ComboHud } from '../game/combo-hud.ts'
import { FIGHT } from '../game/bending-fight.ts'
import { DuelClient, type Trouble } from './client.ts'
import { DuelCanvas, EL_COLOR, viewAxes } from './duel-view.ts'
import type { DuelView } from './interpolate.ts'
import { inviteLink } from './config.ts'
import { NET_ELEMENTS, cleanName, readCode, type NetElement } from './protocol.ts'

const CSS = `
.ebi{position:fixed;inset:0;z-index:70;background:#12160f;color:#f3e6c8;font:15px/1.4 system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none}
.ebi *{box-sizing:border-box}
.ebi [hidden]{display:none!important}
.ebi button{font:inherit;color:inherit;border:1px solid rgba(243,230,200,.28);border-radius:10px;background:rgba(255,244,220,.07);min-height:44px;padding:8px 16px;cursor:pointer;touch-action:manipulation}
.ebi button:hover,.ebi button:focus-visible{border-color:#e2b84a;outline:none}
.ebi button:disabled{opacity:.45;cursor:default}
.ebi .ebi-go{background:#e2b84a;border-color:#e2b84a;color:#1c160a;font-weight:700}
.ebi-card{position:absolute;inset:0;margin:auto;width:min(560px,calc(100% - 24px));height:fit-content;max-height:calc(100% - 16px);overflow:auto;touch-action:pan-y;padding:16px 20px;border:1px solid rgba(243,230,200,.2);border-radius:14px;background:rgba(24,22,16,.96)}
.ebi-card h2{margin:0 0 4px;font-size:22px}
.ebi-card p{margin:0 0 10px;color:#cdbf9f}
.ebi-row{display:flex;gap:8px;margin:0 0 10px;align-items:stretch}
.ebi-row>*{flex:1;min-width:0}
.ebi input{font:inherit;color:inherit;background:rgba(0,0,0,.35);border:1px solid rgba(243,230,200,.28);border-radius:10px;padding:8px 12px;min-height:44px;user-select:text;-webkit-user-select:text}
.ebi-el[aria-pressed=true]{border-color:var(--c);box-shadow:inset 0 0 0 1px var(--c);background:color-mix(in srgb,var(--c) 22%,transparent)}
.ebi-code{font-size:34px;font-weight:800;letter-spacing:.18em;text-align:center;margin:4px 0 8px;user-select:text;-webkit-user-select:text}
.ebi-stats{width:100%;border-collapse:collapse;margin:0 0 12px}
.ebi-stats td,.ebi-stats th{padding:3px 6px;text-align:center}
.ebi-stats td:first-child,.ebi-stats th:first-child{text-align:left;color:#cdbf9f;font-weight:400}
.ebi canvas{position:absolute;inset:0;width:100%;height:100%}
.ebi-top{position:absolute;top:max(8px,env(safe-area-inset-top));left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));display:grid;grid-template-columns:1fr 92px 1fr;gap:10px;align-items:start;pointer-events:none}
.ebi-side b{display:flex;justify-content:space-between;gap:8px;font-size:14px;white-space:nowrap;overflow:hidden}
.ebi-side b i{font-style:normal;font-weight:400;color:#cdbf9f;font-size:12px}
.ebi-side.foe b{flex-direction:row-reverse}
.ebi-bar{height:12px;border-radius:6px;background:rgba(0,0,0,.5);overflow:hidden;margin-top:3px;display:flex}
.ebi-side.foe .ebi-bar{justify-content:flex-end}
.ebi-bar i{display:block;height:100%;width:100%;background:var(--c)}
.ebi-bar.sta{height:6px}.ebi-bar.sta i{background:#e2d28a}
.ebi-clock{text-align:center;font-size:26px;font-weight:800;line-height:1}
.ebi-clock small{display:block;font-size:12px;font-weight:400;color:#cdbf9f;margin-top:3px}
.ebi-say{position:absolute;top:24%;left:0;right:0;text-align:center;font-size:30px;font-weight:800;text-shadow:0 2px 8px #000;pointer-events:none}
.ebi-say small{display:block;font-size:15px;font-weight:500}
.ebi-net{position:absolute;top:62px;right:max(12px,env(safe-area-inset-right));display:flex;gap:8px;align-items:center;font-size:12px;color:#cdbf9f}
.ebi-net button{min-height:44px;padding:4px 12px}
.ebi-ping.bad{color:#ff8d7a}
.ebi-moves{position:absolute;left:0;right:0;bottom:max(8px,env(safe-area-inset-bottom));display:flex;justify-content:center;gap:14px;padding:0 10px;pointer-events:none}
.ebi-fam{display:flex;gap:4px;pointer-events:auto}
.ebi .ebi-move{position:relative;overflow:hidden;width:66px;min-height:52px;padding:4px 3px;font-size:11px;line-height:1.15;text-align:center}
.ebi-move kbd{display:block;font:700 12px system-ui;color:#e2b84a}
.ebi-move i{position:absolute;inset:auto 0 0 0;background:rgba(0,0,0,.62);height:0;pointer-events:none}
.ebi-move.on{border-color:#e2b84a;background:rgba(226,184,74,.3)}
.ebi-move.no{opacity:.5}
.ebi-pad,.ebi-tabs{display:none}
.ebi-stick{position:absolute;left:0;bottom:0;width:42%;height:72%}
.ebi-stick b{position:absolute;width:112px;height:112px;margin:-56px;border-radius:50%;border:2px solid rgba(243,230,200,.3);left:max(84px,calc(env(safe-area-inset-left) + 72px));bottom:78px;margin-bottom:-56px;pointer-events:none}
.ebi-stick i{position:absolute;width:48px;height:48px;left:30px;top:30px;border-radius:50%;background:rgba(243,230,200,.5)}
.ebi.touch .ebi-pad{display:block}
.ebi.touch .ebi-tabs{display:flex;gap:4px;position:absolute;right:max(10px,env(safe-area-inset-right));bottom:154px}
.ebi.touch .ebi-tabs button{padding:4px 10px;font-size:12px}
.ebi.touch .ebi-tabs button[aria-pressed=true]{border-color:#e2b84a;background:rgba(226,184,74,.25)}
.ebi.touch .ebi-moves{left:auto;right:max(10px,env(safe-area-inset-right));bottom:94px;padding:0}
.ebi.touch .ebi-fam:not(.pick){display:none}
.ebi.touch .ebi-move kbd{display:none}
.ebi.touch .ebi-move{min-height:54px}
.ebi-acts{position:absolute;right:max(10px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));display:flex;gap:10px}
.ebi .ebi-acts button{width:72px;height:72px;border-radius:50%;padding:0;font-size:13px}
.ebi-acts button.on{background:rgba(226,184,74,.4)}
`

const TROUBLE: Record<Trouble, [string, string]> = {
  version: ['A new version is out', 'Reload the page, then try again.'],
  'no-room': ['No open duel under this code', 'Check the code. If it is right, your friend may have closed the page: ask them to open it again, then try once more.'],
  taken: ['That did not work', 'Please try again.'],
  full: ['This duel has two fighters already', 'Ask your friend for a new code.'],
  gone: ['The duel is over', 'It ended while you were away.'],
  busy: ['The server is full', 'Please try again in a few minutes.'],
  bad: ['That did not work', 'Please try again.'],
  offline: ['No connection to the duel server', 'Check your internet connection, then try again.'],
  replaced: ['The duel goes on in another tab', 'It was opened there with the same seat.'],
}
const DENY = { stamina: 'Out of stamina', cooldown: 'Not ready yet', held: 'You are held: Jump breaks free', air: 'Not in the air' } as const
const EL_NAME: Record<NetElement, string> = { earth: 'Earth', fire: 'Fire', water: 'Water', air: 'Air' }

export interface DuelScreenOptions {
  server: string
  name: string
  el: NetElement
  /** a friend's code from the address */
  invited: string | null
  onClose?: () => void
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.innerHTML = html
  if (e instanceof HTMLButtonElement) e.type = 'button'
  return e
}

/** The seat outlives a reload of this tab. */
const tabStore = (): Storage | undefined => {
  try {
    return window.sessionStorage
  } catch {
    return undefined
  }
}

export class DuelScreen {
  private readonly root = make('div', 'ebi')
  private readonly card = make('div', 'ebi-card')
  private readonly field = make('div', '')
  private readonly canvas = make('canvas', '')
  private readonly picture = new DuelCanvas(this.canvas)
  /** my hits in a row, and which blow of the chain my last punch was */
  private count = newCount()
  private combo: ComboHud | null = null
  private blow = 0
  private client: DuelClient | null = null
  private name: string
  private el: NetElement
  private invited: string | null
  private stance: BendStance = 'water'
  private family = 0
  private readonly keys = new Set<string>()
  private stick = { x: 0, y: 0 }
  private blockTouch = false
  /** Punch is held down: it goes on with the chain */
  private punchHeld = false
  private raf = 0
  private last = 0
  private line = { text: '', small: '', t: 0 }
  private shown = ''
  private readonly touch = matchMedia('(pointer: coarse)').matches
  private readonly o: DuelScreenOptions

  constructor(o: DuelScreenOptions) {
    this.o = o
    this.name = cleanName(o.name)
    this.el = o.el
    this.invited = o.invited
    this.root.append(make('style', '', CSS), this.field, this.card)
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-label', 'Online 1v1')
    this.root.classList.toggle('touch', this.touch)
    this.field.hidden = true
    document.body.append(this.root)
    window.addEventListener('keydown', this.onKey, true)
    window.addEventListener('keyup', this.onKey, true)
    window.addEventListener('blur', this.letGo)
    window.addEventListener('online', this.wake)
    document.addEventListener('visibilitychange', this.wake)
    for (const e of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click', 'contextmenu', 'wheel']) {
      this.root.addEventListener(e, (ev) => {
        ev.stopPropagation()
        if (e === 'contextmenu') ev.preventDefault()
      })
    }
    // (a tab that was reloaded in the middle of a duel goes straight back into it)
    if (!this.fresh().resume(this.invited)) this.home()
  }

  close(): void {
    this.client?.leave()
    this.client = null
    cancelAnimationFrame(this.raf)
    window.removeEventListener('keydown', this.onKey, true)
    window.removeEventListener('keyup', this.onKey, true)
    window.removeEventListener('blur', this.letGo)
    window.removeEventListener('online', this.wake)
    document.removeEventListener('visibilitychange', this.wake)
    this.root.remove()
    this.o.onClose?.()
  }

  private fresh(): DuelClient {
    if (this.client) this.client.onchange = null
    const c = new DuelClient({ server: this.o.server, name: this.name, el: this.el, store: tabStore() })
    c.onchange = () => this.changed()
    this.shown = ''
    return (this.client = c)
  }

  // ---- the cards ------------------------------------------------------------------------------------------------

  private show(html: string, on: Record<string, () => void>): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.card.innerHTML = html
    this.card.hidden = false
    for (const b of this.card.querySelectorAll<HTMLButtonElement>('[data-do]')) b.addEventListener('click', () => on[b.dataset.do!]?.())
  }

  private home(): void {
    this.field.hidden = true
    this.show(
      `<h2>Online 1v1</h2><p>${this.invited ? 'A friend has challenged you. Choose your element.' : 'A duel against another player, best of three.'}</p>
      <div class="ebi-row"><input data-name maxlength="16" aria-label="Your name" autocomplete="off" value="${esc(this.name)}"></div>
      <div class="ebi-row">${NET_ELEMENTS.map((e) => `<button type="button" class="ebi-el" data-el="${e}" style="--c:${EL_COLOR[e]}">${EL_NAME[e]}</button>`).join('')}</div>
      ${this.invited
        ? `<div class="ebi-row"><button type="button" class="ebi-go" data-do="join">Join duel ${esc(readCode(this.invited) ?? '')}</button></div>`
        : `<div class="ebi-row"><button type="button" class="ebi-go" data-do="quick">Quick match</button><button type="button" data-do="invite">Invite a friend</button></div>
           <div class="ebi-row"><input data-code maxlength="8" placeholder="Friend's code" aria-label="Friend's code" autocapitalize="characters" autocomplete="off" spellcheck="false"><button type="button" data-do="join">Join</button></div>`}
      <p data-note role="status" hidden></p>
      <div class="ebi-row"><button type="button" data-do="back">Back</button></div>`,
      {
        quick: () => this.start((c) => c.quickMatch()),
        invite: () => this.start((c) => void c.createRoom(3)),
        join: () => {
          const code = readCode(this.invited ?? this.card.querySelector<HTMLInputElement>('[data-code]')?.value)
          if (code) return this.start((c) => c.joinRoom(code))
          const note = this.card.querySelector<HTMLElement>('[data-note]')!
          note.textContent = this.invited ? 'This link has no valid code in it. Ask your friend for a new one.' : 'A code has six letters and numbers, like K7MPQ2.'
          note.hidden = false
        },
        back: () => this.close(),
      },
    )
    const mark = (): void => {
      for (const b of this.card.querySelectorAll<HTMLElement>('[data-el]')) b.setAttribute('aria-pressed', String(b.dataset.el === this.el))
    }
    for (const b of this.card.querySelectorAll<HTMLElement>('[data-el]')) {
      b.addEventListener('click', () => {
        this.el = b.dataset.el as NetElement
        mark()
      })
    }
    mark()
  }

  private start(go: (c: DuelClient) => void): void {
    this.name = cleanName(this.card.querySelector<HTMLInputElement>('[data-name]')?.value)
    go(this.fresh())
  }

  private cancel = (): void => {
    this.client?.leave()
    this.home()
  }

  private changed(): void {
    const c = this.client
    if (!c) return
    const key = [c.state, c.code, c.trouble, c.over ? 1 : 0, c.again.join(), c.roster?.seats.map((s) => s.on).join(), c.botAt > 0].join('|')
    if (key === this.shown) return
    this.shown = key
    switch (c.state) {
      case 'queue':
        this.show(`<h2>Looking for an opponent…</h2><p data-wait>Connecting…</p><div class="ebi-row"><button type="button" data-do="cancel">Cancel</button></div>`, { cancel: this.cancel })
        if (c.botAt) this.countdown(c)
        break
      case 'joining':
        this.show(`<h2>Joining…</h2><div class="ebi-row"><button type="button" data-do="cancel">Cancel</button></div>`, { cancel: this.cancel })
        break
      case 'waiting': this.waiting(c); break
      case 'playing':
        this.card.hidden = true
        if (!this.raf) this.fight(c)
        break
      case 'reconnecting':
        if (!this.raf) this.show(`<h2>Connection lost</h2><p>Coming back…</p><div class="ebi-row"><button type="button" data-do="cancel">Give up</button></div>`, { cancel: this.cancel })
        break
      case 'over': if (c.over) this.ended(c); break
      case 'failed': {
        const [title, text] = TROUBLE[c.trouble ?? 'bad']
        this.show(`<h2>${title}</h2><p>${text}</p><div class="ebi-row"><button type="button" class="ebi-go" data-do="home">OK</button></div>`, { home: () => this.home() })
      }
    }
  }

  private countdown(c: DuelClient): void {
    const p = this.card.querySelector<HTMLElement>('[data-wait]')
    if (!p || this.client !== c || c.state !== 'queue') return
    const s = Math.max(0, Math.ceil((c.botAt - performance.now()) / 1000))
    p.textContent = `If nobody comes within ${s} second${s === 1 ? '' : 's'}, you fight an AI opponent.`
    setTimeout(() => this.countdown(c), 250)
  }

  private waiting(c: DuelClient): void {
    if (c.mode !== 'friend') {
      this.show(`<h2>Opponent found</h2><p>Waiting for them to arrive…</p><div class="ebi-row"><button type="button" data-do="cancel">Cancel</button></div>`, { cancel: this.cancel })
      return
    }
    if (c.roster && c.roster.seats.length > 1) {
      this.show(`<h2>You are in</h2><p>Your friend is away from the page for a moment. The duel starts when they are back.</p><div class="ebi-row"><button type="button" data-do="cancel">Leave</button></div>`, { cancel: this.cancel })
      return
    }
    const link = inviteLink(c.code, location.href)
    const share = typeof navigator.share === 'function'
    this.show(
      `<h2>Invite a friend</h2><p>Send them the link, or tell them the code. The duel starts when they arrive.</p>
      <div class="ebi-code">${c.code}</div>
      <div class="ebi-row"><input data-link readonly aria-label="Invitation link" value="${esc(link)}"></div>
      <div class="ebi-row"><button type="button" class="ebi-go" data-do="copy">Copy link</button>${share ? '<button type="button" data-do="share">Share</button>' : ''}<button type="button" data-do="cancel">Cancel</button></div>`,
      {
        cancel: this.cancel,
        copy: () => {
          const input = this.card.querySelector<HTMLInputElement>('[data-link]')!
          const b = this.card.querySelector<HTMLElement>('[data-do=copy]')!
          const say = (t: string): void => void (b.textContent = t)
          input.select()
          if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => say('Copied'), () => say('Copy it above'))
          else say('Copy it above')
        },
        share: () => void navigator.share({ title: 'Elemental Bastions', text: 'Duel me!', url: link }).catch(() => {}),
      },
    )
  }

  private ended(c: DuelClient): void {
    const o = c.over!
    const me = c.seat
    const foe = c.roster?.seats[1 - me]
    const title = o.w === 2 ? 'A draw' : o.w === me ? 'Victory' : 'Defeat'
    const why = o.why === 'left' ? `${o.w === me ? foe?.name ?? 'Your opponent' : 'You'} left the duel.` : o.why === 'forfeit' ? `${o.w === me ? foe?.name ?? 'Your opponent' : 'You'} did not come back.` : `${o.wins[me]} : ${o.wins[1 - me]} rounds`
    const row = (label: string, k: keyof typeof o.stats[0]): string => `<tr><td>${label}</td><td>${Math.round(o.stats[me][k])}</td><td>${Math.round(o.stats[1 - me][k])}</td></tr>`
    this.show(
      `<h2>${title}</h2><p>${esc(why)}</p>
      <table class="ebi-stats"><tr><th></th><th>You</th><th>${esc(foe?.name ?? 'Opponent')}</th></tr>${row('Damage', 'damage')}${row('Moves', 'thrown')}${row('Hits', 'landed')}${row('Blocked', 'blocked')}</table>
      ${c.again[1 - me] && !foe?.bot ? `<p>${esc(foe?.name ?? '')} wants a rematch.</p>` : !foe?.on ? '<p>Your opponent has left.</p>' : ''}
      <div class="ebi-row"><button type="button" class="ebi-go" data-do="again" ${!foe?.on || c.again[me] ? 'disabled' : ''}>${c.again[me] && foe?.on ? 'Waiting for them…' : 'Rematch'}</button><button type="button" data-do="home">Leave</button></div>`,
      { again: () => c.rematch(), home: this.cancel },
    )
  }

  // ---- the duel -------------------------------------------------------------------------------------------------

  private hud: Record<string, HTMLElement> = {}
  private buttons = new Map<BendMoveId, HTMLButtonElement>()

  private fight(c: DuelClient): void {
    this.invited = null
    const url = new URL(location.href)
    if (url.searchParams.has('duel')) {
      // (the way back in is the tab's memory; an old link would only lead to a closed room)
      url.searchParams.delete('duel')
      history.replaceState(history.state, '', url)
    }
    this.letGo()
    this.picture.clear()
    const seats = c.roster!.seats
    this.el = seats[c.seat].el
    const kit = BEND_KITS[kitFor(this.el)]
    useBendKit(kitFor(this.el)) // (their own element's buttons; the game sets its own as a match begins)
    this.stance = stancesOf(kit)[0]
    this.family = 0
    const side = (i: number, cls: string): string => `<div class="ebi-side ${cls}" style="--c:${EL_COLOR[seats[i].el]}"><b><span>${esc(seats[i].name)}</span><i>${EL_NAME[seats[i].el]}</i></b><div class="ebi-bar"><i data-h="hp${cls}"></i></div><div class="ebi-bar sta"><i data-h="sta${cls}"></i></div></div>`
    this.field.replaceChildren(
      this.canvas,
      make('div', 'ebi-pad', '<div class="ebi-stick" data-h="stick"><b><i data-h="nub"></i></b></div><div class="ebi-acts"><button type="button" data-act="block">Block</button><button type="button" data-act="jump">Jump</button><button type="button" data-act="punch">Punch</button></div>'),
      make('div', 'ebi-top', `${side(c.seat, 'me')}<div class="ebi-clock"><span data-h="clock">99</span><small data-h="round"></small></div>${side(1 - c.seat, 'foe')}`),
      make('div', 'ebi-net', '<span class="ebi-ping" data-h="ping"></span><button type="button" data-act="leave">Leave</button>'),
      make('div', 'ebi-say', ''),
      make('div', 'ebi-tabs', ''),
      make('div', 'ebi-moves', ''),
    )
    this.count = newCount()
    this.combo = new ComboHud(this.field)
    this.hud = {}
    for (const e of this.field.querySelectorAll<HTMLElement>('[data-h]')) this.hud[e.dataset.h!] = e
    this.hud.say = this.field.querySelector<HTMLElement>('.ebi-say')!
    this.bindTouch(c)
    this.drawMoves(c)
    this.field.hidden = false
    this.say('', '')
    this.last = performance.now()
    const loop = (now: number): void => {
      this.raf = requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - this.last) / 1000)
      this.last = now
      const v = c.view()
      this.steer(c, !!v && v.f[c.seat].y <= 0.01)
      if (!v) return
      this.picture.draw(v, c.seat, [seats[0].el, seats[1].el], dt)
      this.update(c, v, dt)
    }
    this.raf = requestAnimationFrame(loop)
  }

  private bindTouch(c: DuelClient): void {
    const act: Record<string, () => void> = { jump: () => c.input.jump(), punch: () => ((this.punchHeld = true), c.input.punch()), block: () => (this.blockTouch = true) }
    for (const b of this.field.querySelectorAll<HTMLButtonElement>('[data-act]')) {
      const what = b.dataset.act!
      if (what === 'leave') {
        // (a duel is not lost by one stray tap)
        let sure = -Infinity
        b.addEventListener('click', () => {
          if (performance.now() - sure < 3000) return this.cancel()
          sure = performance.now()
          b.textContent = 'Give up?'
          setTimeout(() => (b.textContent = 'Leave'), 3000)
        })
        continue
      }
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        b.setPointerCapture(e.pointerId)
        b.classList.add('on')
        act[what]()
      })
      const up = (): void => {
        b.classList.remove('on')
        if (what === 'block') this.blockTouch = false
        if (what === 'punch') this.punchHeld = false
      }
      b.addEventListener('pointerup', up)
      b.addEventListener('pointercancel', up)
    }
    const pad = this.hud.stick
    let id = -1
    let from = { x: 0, y: 0 }
    const move = (e: PointerEvent): void => {
      if (e.pointerId !== id) return
      const x = (e.clientX - from.x) / 46
      const y = (from.y - e.clientY) / 46
      const len = Math.max(1, Math.hypot(x, y))
      this.stick = { x: x / len, y: y / len }
      this.hud.nub.style.transform = `translate(${this.stick.x * 34}px,${-this.stick.y * 34}px)`
    }
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== id) return
      id = -1
      this.stick = { x: 0, y: 0 }
      this.hud.nub.style.transform = ''
    }
    pad.addEventListener('pointerdown', (e) => {
      if (id >= 0) return
      id = e.pointerId
      from = { x: e.clientX, y: e.clientY }
      pad.setPointerCapture(id)
    })
    pad.addEventListener('pointermove', move)
    pad.addEventListener('pointerup', end)
    pad.addEventListener('pointercancel', end)
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return
      if (e.button === 0) {
        this.canvas.setPointerCapture(e.pointerId)
        this.punchHeld = true
        c.input.punch()
      }
      if (e.button === 2) this.blockTouch = true
    })
    this.canvas.addEventListener('pointerup', (e) => {
      if (e.button === 0) this.punchHeld = false
      if (e.button === 2) this.blockTouch = false
    })
  }

  /** The groups of moves as they are now: Earth and Water have two, Fire and Air a third that goes by stance. */
  private families(): BendFamily[] {
    const kit = BEND_KITS[kitFor(this.el)]
    return kit.families.length < 4 ? [...kit.families] : [kit.families[0], kit.families[1], this.stance as BendFamily]
  }

  /** What its moves' tabs hold: its groups, and the signature moves on one of their own. */
  private groups(): { name: string; moves: readonly BendMoveId[]; turns: boolean }[] {
    const kit = BEND_KITS[kitFor(this.el)]
    const own = kit.signatures as readonly BendMoveId[]
    return [
      ...this.families().map((f, i) => ({ name: FAMILY_NAME[f], moves: groupMoves(kit, f).filter((id) => !own.includes(id)), turns: i === 2 })),
      { name: 'Signature', moves: own, turns: false },
    ]
  }

  private drawMoves(c: DuelClient): void {
    const box = this.field.querySelector<HTMLElement>('.ebi-moves')!
    const tabs = this.field.querySelector<HTMLElement>('.ebi-tabs')!
    box.replaceChildren()
    tabs.replaceChildren()
    this.buttons.clear()
    this.groups().forEach((f, i) => {
      const tab = make('button', '', f.name + (f.turns ? ' ⇄' : ''))
      tab.setAttribute('aria-pressed', String(i === this.family))
      tab.addEventListener('click', () => {
        if (f.turns && this.family === i) this.turn(c)
        this.family = i
        this.drawMoves(c)
      })
      tabs.append(tab)
      const row = make('div', `ebi-fam${i === this.family ? ' pick' : ''}`)
      for (const id of f.moves) {
        const b = make('button', 'ebi-move', `<kbd>${esc(keyCap(moveKeys(id, this.stance)[0] ?? ''))}</kbd>${esc(BEND_MOVES[id].name)}<i></i>`)
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          c.input.move(id)
        })
        this.buttons.set(id, b)
        row.append(b)
      }
      box.append(row)
    })
  }

  private turn(c: DuelClient): void {
    const [a, b] = stancesOf(BEND_KITS[kitFor(this.el)])
    this.stance = this.stance === a ? b : a
    c.input.stance = this.stance
    this.drawMoves(c)
  }

  private steer(c: DuelClient, grounded: boolean): void {
    const k = (...codes: string[]): number => (codes.some((x) => this.keys.has(x)) ? 1 : 0)
    const x = this.stick.x + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')
    const y = this.stick.y + k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown')
    const len = Math.max(1, Math.hypot(x, y))
    const { up, right } = viewAxes(c.seat)
    const h = c.input.held
    h.x = (up.x * y + right.x * x) / len
    h.z = (up.z * y + right.z * x) / len
    h.sprint = !!k('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.92
    h.guard = this.blockTouch || !!k(BLOCK_KEY)
    // (in the air a held button is no Ground Pound: that asks for a fresh press)
    if ((this.punchHeld || k('KeyJ')) && grounded) c.input.punch()
  }

  private update(c: DuelClient, v: DuelView, dt: number): void {
    const H = this.hud
    const me = v.f[c.seat]
    const foe = v.f[1 - c.seat]
    const pct = (n: number): string => `${Math.round(Math.max(0, Math.min(1, n)) * 1000) / 10}%`
    H.hpme.style.width = pct(me.hp / FIGHT.health)
    H.hpfoe.style.width = pct(foe.hp / FIGHT.health)
    H.stame.style.width = pct(me.sta / 100)
    H.stafoe.style.width = pct(foe.sta / 100)
    H.clock.textContent = String(Math.ceil(v.snap.left))
    H.round.textContent = `${v.snap.wins[c.seat]} : ${v.snap.wins[1 - c.seat]}`
    const theirs = v.snap.ping[1 - c.seat]
    H.ping.textContent = c.ping < 0 ? '' : `Ping ${c.ping} ms${theirs ? ` · theirs ${theirs} ms` : ''}`
    H.ping.classList.toggle('bad', c.ping > 180 || v.late)
    // (the server may have turned the stance along with a move)
    for (const e of v.ev) if (e.k === 'cast' && e.by === c.seat) {
      const s = stanceOf(e.id)
      if (s && s !== this.stance) this.turn(c)
    }
    for (const [id, b] of this.buttons) {
      const left = v.snap.cd[id] ?? 0
      const all = BEND_MOVES[id].cooldown || 1
      ;(b.lastElementChild as HTMLElement).style.height = pct(left / all)
      b.classList.toggle('on', me.m === id)
      b.classList.toggle('no', me.sta < BEND_MOVES[id].cost)
    }
    for (const e of v.ev) {
      if (e.k === 'hajime') this.say('Hajime!', '', 0.9)
      else if (e.k === 'round') this.say(e.w === 2 ? 'Draw' : e.w === c.seat ? 'Round won' : 'Round lost', '', 2.2)
      else if (e.k === 'deny') this.say('', DENY[e.why], 0.8)
    }
    stepCount(this.count, dt)
    for (const e of v.ev) {
      if (e.k === 'punch' && e.by === c.seat) this.blow = e.n
      else if (e.k === 'hit' && e.by === c.seat && !e.guard && e.dmg > 0) countHit(this.count, e.dmg, e.id === 'punch' && this.blow === COMBO_LAST)
      else if (e.k === 'round' || (e.k === 'hit' && e.to === c.seat && !e.guard && v.f[c.seat].stun > 0)) dropCount(this.count)
    }
    this.combo?.draw(this.count, kitFor(this.el), true, matchMedia('(prefers-reduced-motion: reduce)').matches)
    this.line.t -= dt
    const hold = v.snap.hold
    const other = c.roster?.seats[1 - c.seat].name ?? 'Your opponent'
    const [text, small] = c.state === 'reconnecting' ? ['Connection lost', 'Coming back…']
      : hold ? (hold.who < 0 ? ['Get ready', ''] : ['Paused', `${other} lost the connection. Waiting ${hold.left} s`])
      : v.snap.ph === 'intro' ? [`Round ${v.snap.round}`, '']
      : me.ice > 0 && this.line.t <= 0 ? ['', 'Frozen: Jump to break free']
      : this.line.t > 0 ? [this.line.text, this.line.small] : ['', '']
    const html = `${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}`
    if (H.say.dataset.now !== html) H.say.innerHTML = H.say.dataset.now = html
  }

  private say(text: string, small: string, t = 0): void {
    this.line = { text, small, t }
  }

  // ---- keys -----------------------------------------------------------------------------------------------------

  private letGo = (): void => {
    this.keys.clear()
    this.blockTouch = this.punchHeld = false
  }

  private wake = (): void => {
    if (!document.hidden) this.client?.wake()
  }

  private onKey = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation() // (nothing of it reaches the game behind)
    const down = e.type === 'keydown'
    const c = this.client
    if (!this.raf || !c || c.state !== 'playing') {
      if (down && e.key === 'Enter' && e.target instanceof HTMLInputElement) this.card.querySelector<HTMLButtonElement>(e.target.hasAttribute('data-code') ? '[data-do=join]' : '.ebi-go')?.click()
      if (down && e.key === 'Escape') this.card.querySelector<HTMLButtonElement>('[data-do=back]')?.click()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    if (!down) return void this.keys.delete(e.code)
    if (e.repeat) return
    this.keys.add(e.code)
    if (e.code === 'Space') return c.input.jump()
    if (e.code === 'KeyJ') return c.input.punch()
    if (e.code === STANCE_KEY) return this.turn(c)
    const id = keyMove(e.code, this.stance)
    if (id) c.input.move(id)
  }
}
