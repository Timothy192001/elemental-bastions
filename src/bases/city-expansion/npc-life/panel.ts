// The words on screen (`ebnl-` CSS): what somebody calls out as you walk up, and the talk itself with the day's jobs.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import type { BaseBounty, BountyReward } from './bounties.ts'
import { ROLE_TITLES, type NpcRole } from './types.ts'

const CSS = `
.ebnl-say { position: absolute; left: 50%; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); transform: translate(-50%, 6px);
  max-width: min(560px, calc(100vw - 48px)); padding: 9px 16px; border-radius: 10px; background: rgba(14, 16, 22, 0.78); color: #f4ecd9;
  font: 500 15px/1.35 system-ui, sans-serif; text-align: center; opacity: 0; transition: opacity 0.25s, transform 0.25s; pointer-events: none; z-index: 1; }
.ebnl-say[data-on="1"] { opacity: 1; transform: translate(-50%, 0); }
.ebnl-say b { color: var(--ebnl); font-weight: 650; margin-right: 6px; }
.ebnl-talk { position: absolute; left: 50%; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 2;
  box-sizing: border-box; width: min(680px, calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
  max-height: calc(100% - 24px); overflow-y: auto; overscroll-behavior: contain; padding: 14px 18px 14px; border-radius: 14px;
  border: 1px solid rgba(255, 226, 160, 0.28); border-top: 3px solid var(--ebnl); background: rgba(17, 18, 23, 0.94); color: #efe7d6;
  font: 400 15px/1.45 system-ui, sans-serif; box-shadow: 0 14px 44px rgba(0, 0, 0, 0.5); }
.ebnl-talk[hidden] { display: none; }
.ebnl-head { display: flex; align-items: center; gap: 10px; }
.ebnl-head h2 { margin: 0; font: 650 19px/1.2 Georgia, 'Times New Roman', serif; color: #fff4da; }
.ebnl-head span { flex: 1; color: #b9ae98; font-size: 13px; }
.ebnl-talk p { margin: 8px 0 0; font: 400 16px/1.45 Georgia, 'Times New Roman', serif; }
.ebnl-talk button { min-height: 44px; min-width: 44px; padding: 8px 18px; border-radius: 9px; border: 1px solid rgba(255, 226, 160, 0.4);
  background: rgba(255, 240, 205, 0.07); color: #f6ecd4; font: 600 15px/1.2 system-ui, sans-serif; cursor: pointer; touch-action: manipulation; }
.ebnl-talk button:focus-visible { outline: 2px solid #ffe2a0; outline-offset: 2px; }
.ebnl-talk button.ebnl-claim { background: #d9b35c; border-color: #d9b35c; color: #1d1608; }
.ebnl-jobs { list-style: none; margin: 12px 0 0; padding: 0; border-top: 1px solid rgba(255, 226, 160, 0.16); }
.ebnl-jobs li { display: grid; grid-template-columns: 1fr auto; gap: 2px 14px; align-items: center; padding: 8px 0; border-bottom: 1px solid rgba(255, 226, 160, 0.1); }
.ebnl-jobs strong { font-weight: 620; color: #fff1d0; }
.ebnl-jobs small { display: block; color: #c0b59e; font-size: 13px; line-height: 1.35; }
.ebnl-jobs em { font-style: normal; color: #e6c883; font-size: 13px; }
.ebnl-bar { height: 4px; margin-top: 5px; border-radius: 2px; background: rgba(255, 255, 255, 0.12); overflow: hidden; }
.ebnl-bar i { display: block; height: 100%; background: var(--ebnl); }
.ebnl-state { color: #b9ae98; font-size: 13px; text-align: right; }
.ebnl-others { margin-top: 8px; }
.ebnl-others summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; color: #d8cdb4; font-size: 14px; }
.ebnl-others .ebnl-jobs { margin-top: 0; }
/* a phone on its side: beside whom you talk to, not over them */
@media (max-height: 480px) and (orientation: landscape) {
  .ebnl-talk { left: auto; right: calc(10px + env(safe-area-inset-right, 0px)); bottom: calc(10px + env(safe-area-inset-bottom, 0px)); transform: none;
    width: min(400px, 44vw); max-height: calc(100% - 20px); padding: 10px 14px; }
  .ebnl-talk p { font-size: 15px; line-height: 1.38; margin-top: 6px; }
  .ebnl-jobs { margin-top: 8px; }
  .ebnl-others { margin-top: 0; }
  .ebnl-say { bottom: calc(14px + env(safe-area-inset-bottom, 0px)); max-width: 46vw; }
}
@media (prefers-reduced-motion: reduce) { .ebnl-say { transition: none; } }
`

export interface TalkView {
  id: string
  name: string
  role: NpcRole
  lines: readonly string[]
  /** What this person has for the player. */
  bounty: BaseBounty | null
  /** The whole day's jobs. */
  bounties: readonly BaseBounty[]
}

export interface PanelEvents {
  onClaim(bountyId: string): void
  onClose(): void
}

export function rewardText(r: Readonly<BountyReward>): string {
  const parts: string[] = []
  if (r.gold) parts.push(`${r.gold.toLocaleString('en-US')} Gold`)
  if (r.essence) parts.push(`${r.essence.toLocaleString('en-US')} Essence`)
  if (r.skillPoints) parts.push(`${r.skillPoints} Skill Point${r.skillPoints === 1 ? '' : 's'}`)
  return parts.join(' · ')
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text) e.textContent = text
  return e
}

export class TalkPanel {
  private readonly style = document.createElement('style')
  private readonly say = el('div', 'ebnl-say')
  private readonly box = el('div', 'ebnl-talk')
  private readonly events: PanelEvents
  private left = 0
  private othersOpen = false
  private before: Element | null = null

  /** `parent` has to be positioned and cover the view. */
  constructor(parent: HTMLElement, faction: FactionId, events: PanelEvents) {
    this.events = events
    this.style.textContent = CSS
    document.head.append(this.style)
    const accent = `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`
    for (const e of [this.say, this.box]) e.style.setProperty('--ebnl', accent)
    this.say.setAttribute('aria-live', 'polite')
    this.box.hidden = true
    this.box.setAttribute('role', 'dialog')
    // the game under it does not hear taps and drags on the panel
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel', 'click'] as const) this.box.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    document.addEventListener('keydown', this.key, true)
    parent.append(this.say, this.box)
  }

  get isOpen(): boolean {
    return !this.box.hidden
  }

  private readonly key = (e: KeyboardEvent): void => {
    if (!this.isOpen) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.events.onClose()
    } else if (this.box.contains(e.target as Node) && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab')) e.stopPropagation()
  }

  /** One line under the view, gone by itself. */
  hear(name: string, line: string): void {
    if (this.isOpen) return
    this.say.replaceChildren(el('b', '', name), document.createTextNode(line))
    this.say.dataset.on = '1'
    this.left = 2.4 + line.length * 0.045
  }

  update(dt: number): void {
    if (this.left > 0 && (this.left -= dt) <= 0) this.say.dataset.on = ''
  }

  show(v: TalkView): void {
    this.left = 0
    this.say.dataset.on = ''
    const fresh = this.box.hidden
    if (fresh) {
      this.before = document.activeElement
      this.othersOpen = false
    }
    const head = el('div', 'ebnl-head')
    const bye = el('button', '', 'Goodbye')
    bye.type = 'button'
    bye.addEventListener('click', () => this.events.onClose())
    head.append(el('h2', '', v.name), el('span', '', ROLE_TITLES[v.role]), bye)
    const jobs = el('ul', 'ebnl-jobs')
    if (v.bounty) jobs.append(this.job(v.bounty, true))
    const rest = v.bounties.filter((b) => b.id !== v.bounty?.id)
    const others = el('details', 'ebnl-others')
    others.open = this.othersOpen
    others.addEventListener('toggle', () => { this.othersOpen = others.open })
    const list = el('ul', 'ebnl-jobs')
    list.append(...rest.map((b) => this.job(b, false)))
    others.append(el('summary', '', `Other jobs today (${rest.filter((b) => b.claimed).length} of ${rest.length} paid)`), list)
    this.box.setAttribute('aria-label', `${v.name}, ${ROLE_TITLES[v.role]}`)
    this.box.replaceChildren(head, ...v.lines.map((l) => el('p', '', l)), ...(v.bounty ? [jobs] : []), ...(rest.length ? [others] : []))
    this.box.hidden = false
    ;(this.box.querySelector<HTMLElement>('.ebnl-claim') ?? bye).focus({ preventScroll: true })
    if (fresh) this.box.scrollTop = 0
  }

  private job(b: BaseBounty, mine: boolean): HTMLLIElement {
    const li = el('li')
    const what = el('div')
    what.append(el('strong', '', b.title), el('small', '', b.detail), el('em', '', rewardText(b.reward)))
    if (!b.claimed && b.goal > 1) {
      const bar = el('div', 'ebnl-bar')
      const fill = el('i')
      fill.style.width = `${(100 * b.progress) / b.goal}%`
      bar.append(fill)
      what.append(bar)
    }
    li.append(what)
    if (mine && b.done && !b.claimed) {
      const claim = el('button', 'ebnl-claim', 'Claim')
      claim.type = 'button'
      claim.setAttribute('aria-label', `Claim ${rewardText(b.reward)}`)
      claim.addEventListener('click', () => this.events.onClaim(b.id))
      li.append(claim)
    } else {
      const who = b.giver === 'citizen' ? 'a citizen' : `the ${ROLE_TITLES[b.giver]}`
      li.append(el('div', 'ebnl-state', b.claimed ? 'Paid' : b.done ? `Done. See ${who}` : `${b.progress} of ${b.goal}`))
    }
    return li
  }

  hide(): void {
    if (this.box.hidden) return
    this.box.hidden = true
    if (this.before instanceof HTMLElement && this.before.isConnected) this.before.focus({ preventScroll: true })
    else (document.activeElement as HTMLElement | null)?.blur?.()
    this.before = null
  }

  dispose(): void {
    document.removeEventListener('keydown', this.key, true)
    this.say.remove()
    this.box.remove()
    this.style.remove()
  }
}
