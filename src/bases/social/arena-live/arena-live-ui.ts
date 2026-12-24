// The live arena on the page (`ebal-` CSS): who is here, the challenge, the answers, the end, and watching a duel. The
// fight itself is the online duel screen's (`screen.ts`); this overlay steps aside for it.
import { DuelCanvas, EL_COLOR } from '../../../net/duel-view.ts'
import { duelServer } from '../../../net/config.ts'
import type { NetRounds } from '../../../net/protocol.ts'
import { FACTION_COLORS, FACTION_NAMES, toElement } from '../../core/index.ts'
import { ARENA_MODES } from '../../arena-gate/index.ts'
import type { StartDuel } from './duel-link.ts'
import { ArenaLive, type LiveMatch, type LiveOptions, type LivePlayer } from './live.ts'
import { LIVE_ROUNDS, LIVE_SIZES, perSide, type LiveSize } from './messages.ts'
import { duelOnScreen } from './screen.ts'
import { addStyles } from './styles.ts'

export interface ArenaLiveProps extends Omit<LiveOptions, 'startDuel'> {
  /** The duel server; the game's own (src/net/config.ts) by default. '': nobody can be challenged. */
  server?: string
  /** Another way to fight a duel than the online duel screen. */
  startDuel?: StartDuel
  parent?: HTMLElement
  onClose?: () => void
}

export interface ArenaLiveUi {
  open(): void
  close(): void
  /** On the page now, with a duel's screen counted in: the base should hold still. */
  readonly isOpen: boolean
  readonly live: ArenaLive
  /** The player leaves the hangout. */
  destroy(): void
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const css = (p: LivePlayer): string => `--c:#${FACTION_COLORS[p.faction].accent.toString(16).padStart(6, '0')}`
const btn = (act: string, text: string, more = ''): string => `<button type="button" data-do="${esc(act)}" ${more}>${text}</button>`
const go = 'class="ebal-go"'

export function createArenaLive(props: ArenaLiveProps): ArenaLiveUi {
  const server = props.server ?? duelServer()
  const ready = !!(server || props.startDuel)
  const live = new ArenaLive({ ...props, free: () => ready && props.free?.() !== false, startDuel: props.startDuel ?? duelOnScreen(server) })
  addStyles(document)
  const root = document.createElement('div')
  root.className = 'ebal-root'
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Live arena')
  const toast = document.createElement('div')
  toast.className = 'ebal-toast'
  toast.hidden = true
  toast.setAttribute('role', 'alert')
  ;(props.parent ?? document.body).append(root, toast)

  let wanted = false
  let size: LiveSize = '1v1'
  let rounds: NetRounds = 3
  /** picked visitors, in the order they were tapped */
  const picks = new Map<string, 'foe' | 'ally'>()
  let html = ''
  let toastHtml = ''
  let raf = 0
  let last = 0

  // ---- what stands on it ----------------------------------------------------------------------------------------

  const name = (m: LiveMatch, id: string): string => esc(id === live.me.id ? 'You' : m.who.get(id)!.name)
  const side = (m: LiveMatch, i: 0 | 1): string => m.teams[i].map((id) => name(m, id)).join(', ')
  const picked = (what: 'foe' | 'ally'): string[] => [...picks].filter(([, w]) => w === what).map(([id]) => id)
  const count = (r: number): string => (r === 1 ? '1 round' : `Best of ${r}`)
  const head = (title: string, right = ''): string => `<div class="ebal-head"><h2>${title}</h2>${right}</div>`

  const lanes = (m: LiveMatch, watch: boolean): string =>
    m.lanes.map((r, i) => {
      const mid = r ? (r.w === 2 ? 'Draw' : `${r.wins[0]} : ${r.wins[1]}`) : m.phase === 'playing' ? 'Fighting' : 'v'
      const mark = (s: number): string => (r?.w === s ? ' <b>Won</b>' : '')
      return `<div class="ebal-lane"><span class="ebal-name">${name(m, m.teams[0][i])}${mark(0)}</span><span class="ebal-dim">${mid}</span><span class="ebal-name">${mark(1)} ${name(m, m.teams[1][i])}</span>${watch && !r ? btn(`watch:${m.id}:${i}`, 'Watch') : ''}</div>`
    }).join('')

  const ask = (m: LiveMatch): string => {
    const allied = live.sideOf(m) === 0
    const text = allied ? `<b>${name(m, m.host)}</b> wants you as an ally` : `<b>${name(m, m.host)}</b> challenges you`
    return `<p>${text}: ${m.size}, ${count(m.rounds).toLowerCase()}.</p>${m.size === '1v1' ? '' : `<p class="ebal-dim">${side(m, 0)} against ${side(m, 1)}</p>`}<div class="ebal-row">${btn(`yes:${m.id}`, 'Accept', go)}${btn(`no:${m.id}`, 'Decline')}</div>`
  }

  const lobby = (): string => {
    const others = props.channel.others()
    const need = { foe: perSide(size), ally: perSide(size) - 1 }
    const full = picked('foe').length === need.foe && picked('ally').length === need.ally
    const people = others.map((p) => {
      const w = picks.get(p.id)
      return `<button type="button" class="ebal-who" style="${css(p)}" data-do="pick:${esc(p.id)}" aria-pressed="${!!w}"><i class="ebal-dot"></i><span class="ebal-name">${esc(p.name)} <small>${FACTION_NAMES[p.faction]}${p.level ? `, level ${p.level}` : ''}</small></span>${w ? `<b>${w === 'foe' ? 'Rival' : 'Ally'}</b>` : ''}</button>`
    }).join('')
    const on = [...live.matches.values()].filter((m) => m.phase === 'playing')
    const hint = !ready ? 'Live duels are not open yet: this build has no duel server.'
      : full ? `${ARENA_MODES[size].name}: ${count(rounds).toLowerCase()}${size === '1v1' ? '' : `, ${need.foe} duels side by side`}.`
      : size === '1v1' ? 'Tap a visitor to pick your rival.' : `Tap visitors: once for a rival, twice for an ally. You need ${need.foe} rivals and ${need.ally} ${need.ally === 1 ? 'ally' : 'allies'}.`
    return `${head('Live arena', btn('close', 'Back'))}<div class="ebal-body">
      <div class="ebal-col" data-scroll="a">${live.asked.map((m) => `<div class="ebal-card">${ask(m)}</div>`).join('')}<h3>Visitors here</h3>${people || '<p class="ebal-dim">Nobody else is here right now.</p>'}</div>
      <div class="ebal-col" data-scroll="b">
        <div class="ebal-row" role="group" aria-label="Match size">${LIVE_SIZES.map((s) => btn(`size:${s}`, s, `aria-pressed="${s === size}"`)).join('')}</div>
        <div class="ebal-row" role="group" aria-label="Rounds">${LIVE_ROUNDS.map((r) => btn(`rounds:${r}`, count(r), `aria-pressed="${r === rounds}"`)).join('')}</div>
        <p class="ebal-dim" role="status">${live.notice ? `${esc(live.notice)} ` : ''}${hint}</p>
        <div class="ebal-row">${btn('ask', 'Challenge', `${go} ${full && ready ? '' : 'disabled'}`)}</div>
        ${on.length ? `<h3>Fighting now</h3>${on.map((m) => `<div class="ebal-card">${lanes(m, true)}</div>`).join('')}` : ''}
      </div></div>`
  }

  const asking = (m: LiveMatch): string => {
    const wait = [...m.who.values()].map((p) => `<div class="ebal-row" style="${css(p)}"><i class="ebal-dot"></i><span class="ebal-name">${name(m, p.id)}</span><span class="ebal-dim">${m.yes.has(p.id) ? 'Ready' : 'Asked'}</span></div>`).join('')
    return `<div class="ebal-mid"><h2>Waiting for answers</h2><p class="ebal-dim">${m.size}, ${count(m.rounds).toLowerCase()}</p>${wait}<div class="ebal-row">${btn('leave', m.host === live.me.id ? 'Take it back' : 'Step out')}</div></div>`
  }

  const onTheWay = (m: LiveMatch): string => {
    const foe = m.teams[1 - live.sideOf(m)!][live.laneOf(m)]
    return `<div class="ebal-mid"><h2>Into the ring</h2><p class="ebal-dim">Waiting for ${name(m, foe)}…</p><div class="ebal-row">${btn('leave', 'Leave')}</div></div>`
  }

  const between = (m: LiveMatch): string =>
    `<div class="ebal-mid"><h2>Your duel is over</h2><p class="ebal-dim">The match is decided when the other duels end. Leave now and it pays you nothing.</p><div class="ebal-card">${lanes(m, true)}</div><div class="ebal-row">${btn('leave', 'Leave')}</div></div>`

  const ended = (m: LiveMatch): string => {
    const mine = live.sideOf(m)
    const title = m.winner === 2 ? 'A draw' : m.winner === mine ? 'Victory' : 'Defeat'
    const r = live.reward
    const pay = !r ? 'No duel was fought, so there are no Skill Points.' : r.capped ? 'For fun: today\'s paid matches against these rivals are used up.' : ''
    const again = m.again.has(live.me.id)
    const asks = [...m.again].filter((id) => id !== live.me.id).map((id) => name(m, id))
    return `<div class="ebal-mid"><h2>${title}</h2>${r && !r.capped ? `<p class="ebal-points">+${r.points} Skill Points</p>` : `<p class="ebal-dim">${pay}</p>`}<div class="ebal-card">${lanes(m, false)}</div>
      ${m.broken ? '<p class="ebal-dim">Somebody has left: no rematch.</p>' : asks.length ? `<p>${asks.join(', ')} ${asks.length > 1 ? 'want' : 'wants'} a rematch.</p>` : ''}
      <div class="ebal-row">${btn('again', again && !m.broken ? 'Waiting for the others…' : 'Rematch', `${go} ${live.canRematch(m) && !again ? '' : 'disabled'}`)}${btn('leave', 'Leave')}</div></div>`
  }

  const ring = (m: LiveMatch, lane: number): string => {
    const s = (i: 0 | 1): string => {
      const p = m.who.get(m.teams[i][lane])!
      return `<div class="ebal-side ${i ? 'b' : ''}" style="--c:${EL_COLOR[toElement(p.faction)]}"><div class="ebal-name">${esc(p.name)}</div><div class="ebal-bar"><i data-hp="${i}"></i></div></div>`
    }
    const r = m.lanes[lane]
    const end = r ? `<p>${r.w === 2 ? 'A draw.' : `${name(m, m.teams[r.w][lane])} won.`}</p>` : ''
    return `<div class="ebal-head">${s(0)}<div class="ebal-score" data-score></div>${s(1)}${btn('unwatch', 'Back')}</div>${end}<div class="ebal-ring"><canvas></canvas></div>`
  }

  /** The page to show, or '' for none. */
  const page = (): string => {
    const m = live.mine
    if (live.fighting) return ''
    const w = live.watching
    const seen = w && live.matches.get(w.id)
    if (w && seen) return ring(seen, w.lane)
    if (!m) return wanted ? lobby() : ''
    if (m.phase === 'asking') return asking(m)
    if (m.phase === 'over') return ended(m)
    return live.wordGiven ? between(m) : onTheWay(m)
  }

  // ---- drawing --------------------------------------------------------------------------------------------------

  const draw = (): void => {
    const here = new Set(props.channel.others().map((p) => p.id))
    for (const id of picks.keys()) if (!here.has(id)) picks.delete(id)
    const next = page()
    const was = !root.hidden
    root.hidden = !next
    root.classList.toggle('over', live.mine?.phase === 'playing')
    if (next && next !== html) {
      const focus = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.do : undefined
      const scroll = [...root.querySelectorAll<HTMLElement>('[data-scroll]')].map((e) => [e.dataset.scroll, e.scrollTop] as const)
      root.innerHTML = next
      for (const [k, top] of scroll) root.querySelector(`[data-scroll="${k}"]`)?.scrollTo(0, top)
      const all = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      ;(all.find((b) => b.dataset.do === focus) ?? all[0])?.focus({ preventScroll: true })
      startPicture()
    }
    html = next
    if (!next) stopPicture()
    if (!next !== !was) {
      const act = next ? 'addEventListener' : 'removeEventListener'
      window[act]('keydown', onKey as EventListener, true)
      window[act]('keyup', onKey as EventListener, true)
    }
    const asked = next || live.fighting || !ready ? undefined : live.asked[0]
    const t = asked ? ask(asked) : ''
    if (t !== toastHtml) toast.innerHTML = toastHtml = t
    toast.hidden = !t
  }

  function stopPicture(): void {
    cancelAnimationFrame(raf)
    raf = 0
  }

  function startPicture(): void {
    stopPicture()
    const w = live.watching
    const canvas = root.querySelector('canvas')
    const m = w && live.matches.get(w.id)
    if (!w || !m || !canvas) return
    const picture = new DuelCanvas(canvas)
    const els = [toElement(m.who.get(m.teams[0][w.lane])!.faction), toElement(m.who.get(m.teams[1][w.lane])!.faction)] as const
    const hp = [...root.querySelectorAll<HTMLElement>('[data-hp]')]
    const score = root.querySelector<HTMLElement>('[data-score]')!
    score.textContent = '…'
    last = performance.now()
    const loop = (now: number): void => {
      raf = requestAnimationFrame(loop)
      const v = w.picture.view(now)
      if (!v) return
      picture.draw(v, 0, els, Math.min(0.1, (now - last) / 1000))
      last = now
      hp.forEach((e, i) => (e.style.width = `${Math.round(Math.max(0, Math.min(1, v.f[i].hp / w.full)) * 100)}%`))
      const text = `${v.snap.wins[0]} : ${v.snap.wins[1]} · ${Math.ceil(v.snap.left)}`
      if (score.textContent !== text) score.textContent = text
    }
    raf = requestAnimationFrame(loop)
  }

  // ---- input ----------------------------------------------------------------------------------------------------

  const pick = (id: string): void => {
    const was = picks.get(id)
    picks.delete(id)
    const room = (what: 'foe' | 'ally'): boolean => picked(what).length < perSide(size) - (what === 'ally' ? 1 : 0)
    if (size === '1v1') {
      picks.clear()
      if (!was) picks.set(id, 'foe')
    } else if (!was && room('foe')) picks.set(id, 'foe')
    else if (was !== 'ally' && room('ally')) picks.set(id, 'ally')
  }

  const act = (what: string): void => {
    const shown = !root.hidden
    const [k, a = '', b = ''] = what.split(':')
    switch (k) {
      case 'close': return ui.close()
      case 'pick': pick(what.slice(5)); break
      case 'size':
        size = a as LiveSize
        picks.clear()
        break
      case 'rounds': rounds = Number(a) as NetRounds; break
      case 'ask': if (live.challenge(size, rounds, picked('ally'), picked('foe'))) picks.clear(); break
      case 'yes': live.accept(what.slice(4)); break
      case 'no': live.decline(what.slice(3)); break
      case 'leave': live.leave(); break
      case 'again': live.rematch(); break
      case 'watch': live.watch(a, Number(b)); break
      case 'unwatch': live.unwatch()
    }
    draw()
    if (shown && root.hidden && !wanted && !live.mine) props.onClose?.()
  }

  const onClick = (e: Event): void => {
    const b = (e.target as Element).closest<HTMLElement>('[data-do]')
    if (b) act(b.dataset.do!)
  }
  function onKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation() // (nothing of it reaches the base behind)
    if (e.type !== 'keydown' || e.key !== 'Escape' || e.repeat) return
    e.preventDefault()
    // (no single key gives a match away)
    if (live.watching) act('unwatch')
    else if (!live.mine) act('close')
  }
  for (const el of [root, toast]) {
    el.addEventListener('click', onClick)
    for (const e of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click', 'wheel']) {
      el.addEventListener(e, (ev) => ev.stopPropagation(), { passive: true })
    }
  }

  live.onchange = draw
  const timer = setInterval(() => {
    live.tick()
    draw() // (visitors come and go)
  }, 500)

  const ui: ArenaLiveUi = {
    live,
    open() {
      wanted = true
      draw()
    },
    close() {
      if (!wanted) return
      wanted = false
      live.unwatch()
      draw()
      if (!live.mine) props.onClose?.()
    },
    get isOpen() {
      return !root.hidden || live.fighting
    },
    destroy() {
      clearInterval(timer)
      wanted = false
      live.destroy()
      draw()
      root.remove()
      toast.remove()
    },
  }
  return ui
}
