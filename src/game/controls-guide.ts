// The controls guide (Tim, 12 Dec: "explaining the controls at the start, especially switching moves"). Shown as a
// match starts until it has been closed once (`eb_controls_seen`, version GUIDE.version: a new version shows it
// again), and any time from the "?" button. Short sections, switching moves first after moving; the right text for a
// phone (simple or classic buttons), a keyboard, and a controller when one is plugged in. Replaces tutorial.ts's
// card in game.ts (hook only). `guideSections` is plain data (tested in controls-guide.test.ts). CSS prefix `ebl-`.
import { PAD_HELP } from './gamepad.ts'

export const GUIDE = { version: '2', key: 'eb_controls_seen' }

export type GuideKind = 'simple' | 'classic' | 'keys'

export interface GuideSection {
  title: string
  lines: string[]
  /** drawn bigger and in the accent colour */
  key?: boolean
}

export interface GuideNames {
  /** the goal for this match (the objective line) */
  goal: string
  /** the captain's Art */
  art: string
  /** the moves each button holds now */
  attack: string
  skill: string
}

export function guideSections(kind: GuideKind, pad: boolean, n: GuideNames): GuideSection[] {
  const out: GuideSection[] = [{ title: 'Goal', lines: [n.goal] }]
  if (kind === 'keys') {
    out.push(
      { title: 'Move and fight', lines: ['WASD moves, the mouse looks (click the field first). Shift sprints, Space jumps (twice for a double jump).', 'Click or J punches: keep clicking for a four-hit combo, hold to charge a bend.', 'C dodges, Q dashes, hold K to block (just before a hit: parry).'] },
      { title: 'Your two element moves', lines: [`E uses your attack move (now: ${n.attack}; hold to charge a Blast).`, `F uses your skill move (now: ${n.skill}; walls, stuns, buffs and your Art, ${n.art}).`] },
      {
        title: 'Switching moves',
        key: true,
        lines: ['R steps E to its next move, T steps F to its next move.', 'Or hold V: the move wheel opens with every move. Move the mouse towards one and let go of V (or press its number).', 'The bar at the bottom left shows the two moves you hold.'],
      },
    )
  } else {
    const simple = kind === 'simple'
    out.push(
      {
        title: 'Move and fight',
        lines: simple
          ? ['Left thumb: the stick moves. Right thumb: drag anywhere to look.', 'Punch: tap for a four-hit combo, hold to charge a bend.', 'Jump: tap (twice for a double jump). Swipe it left or right to dodge, up to dash, down and hold to block.']
          : ['Left thumb: the stick moves. Right thumb: drag anywhere to look.', 'Punch: tap for a four-hit combo, hold to charge a bend. Jump, Dodge, Dash, hold Block (just before a hit: parry).'],
      },
      { title: 'Your two element buttons', lines: [`The right one is your attack move (now: ${n.attack}). Tap it; hold a Blast to charge it.`, `The left one is your skill move (now: ${n.skill}): walls, stuns, buffs and your Art, ${n.art}.`, 'Each button shows the move it holds.'] },
      {
        title: 'Switching moves',
        key: true,
        lines: [
          simple ? 'Swipe up on an element button for its next move, down for the one before.' : 'Swap steps the attack button to its next move; swipe the skill button up or down to change its move.',
          'Or press the round wheel button beside them: every move appears. Tap one (or slide your finger onto it and let go).',
        ],
      },
    )
  }
  if (pad) out.push({ title: 'Controller', lines: [...PAD_HELP.slice(0, 4), 'LB and D-pad down step through the moves.'] })
  out.push({ title: 'Tip', lines: ['Double jump, then punch: a ground pound. The "?" button shows this again.'] })
  return out
}

const CSS = `
.ebt-help { position: fixed; top: max(12px, env(safe-area-inset-top)); left: max(64px, calc(env(safe-area-inset-left) + 56px));
  z-index: 20; width: 38px; height: 38px; padding: 0; display: grid; place-items: center; border: 1px solid rgba(243, 230, 200, 0.65);
  border-radius: 50%; background: rgba(20, 17, 14, 0.82); color: #f3e6c8; font: 700 18px/1 "Avenir Next", "Segoe UI", sans-serif;
  cursor: pointer; touch-action: manipulation; }
.ebl-overlay { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; overflow: hidden;
  padding: max(10px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(10px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  background: rgba(8, 7, 6, 0.72); font-family: "Avenir Next", "Segoe UI", sans-serif; color: #f3e6c8; }
.ebl-card { width: min(860px, 100%); max-height: 100%; overflow: auto; padding: clamp(12px, 2.4vw, 22px);
  border: 1px solid var(--ebl-accent, #e2b84a); border-radius: 16px; background: rgba(20, 17, 14, 0.97);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.42); }
.ebl-card h2 { margin: 0 0 10px; color: var(--ebl-accent, #e2b84a); font: 600 clamp(22px, 3.6vw, 30px)/1.05 "Iowan Old Style", Georgia, serif; }
.ebl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; }
.ebl-sec h3 { margin: 0 0 3px; font: 700 12px/1.2 "Avenir Next", "Segoe UI", sans-serif; letter-spacing: 0.14em; text-transform: uppercase; color: #bfae8c; }
.ebl-sec p { margin: 0 0 3px; font-size: 14px; line-height: 1.38; }
.ebl-sec.key { grid-column: 1 / -1; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--ebl-accent, #e2b84a);
  background: color-mix(in srgb, var(--ebl-accent, #e2b84a) 12%, transparent); }
.ebl-sec.key h3 { color: var(--ebl-accent, #e2b84a); font-size: 13px; }
.ebl-sec.key p { font-size: 15px; }
.ebl-sec.goal { grid-column: 1 / -1; }
.ebl-wheel { display: inline-block; width: 18px; height: 18px; vertical-align: -4px; margin: 0 2px; }
.ebl-go { margin-top: 12px; min-height: 44px; padding: 6px 22px; }
@media (max-width: 700px), (max-height: 430px) {
  .ebl-sec p { font-size: 13px; line-height: 1.3; } .ebl-sec.key p { font-size: 13.5px; } .ebl-card h2 { margin-bottom: 6px; }
  .ebl-go { margin-top: 8px; }
}
`

function seen(): boolean {
  try {
    return localStorage.getItem(GUIDE.key) === GUIDE.version
  } catch {
    return false
  }
}

function ensureCss(): void {
  if (document.getElementById('ebl-css')) return
  const s = document.createElement('style')
  s.id = 'ebl-css'
  s.textContent = CSS
  document.head.append(s)
}

let last: { kind: GuideKind; names: GuideNames; accent: string } | null = null

/** Show the guide (once per version unless `force`). Stops every key and touch from reaching the game while open. */
export function showControls(kind: GuideKind, names: GuideNames, accent: string, force = false): void {
  last = { kind, names, accent }
  if (!force && seen()) return
  ensureCss()
  document.getElementById('ebl-guide')?.remove()
  const pad = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' && [...navigator.getGamepads()].some((g) => g?.connected)
  const overlay = document.createElement('div')
  // the same id as the old card, so the game's overlay checks (pause, pointer lock) keep working
  overlay.id = 'ebt-tutorial'
  overlay.className = 'ebl-overlay'
  overlay.style.setProperty('--ebl-accent', accent)
  const card = document.createElement('section')
  card.id = 'ebl-guide'
  card.className = 'ebl-card'
  card.setAttribute('role', 'dialog')
  card.setAttribute('aria-modal', 'true')
  card.setAttribute('aria-labelledby', 'ebl-title')
  const h = document.createElement('h2')
  h.id = 'ebl-title'
  h.textContent = 'Controls'
  const grid = document.createElement('div')
  grid.className = 'ebl-grid'
  for (const s of guideSections(kind, pad, names)) {
    const sec = document.createElement('div')
    sec.className = `ebl-sec${s.key ? ' key' : ''}${s.title === 'Goal' ? ' goal' : ''}`
    const t = document.createElement('h3')
    t.textContent = s.title
    sec.append(t)
    for (const l of s.lines) {
      const p = document.createElement('p')
      p.textContent = l
      sec.append(p)
    }
    grid.append(sec)
  }
  const go = document.createElement('button')
  go.type = 'button'
  go.className = 'ebl-go'
  go.textContent = 'Got it'
  card.append(h, grid, go)
  overlay.append(card)
  document.body.append(overlay)
  if (document.pointerLockElement) document.exitPointerLock()
  const close = () => {
    document.removeEventListener('keydown', onKey, true)
    overlay.remove()
    try {
      localStorage.setItem(GUIDE.key, GUIDE.version)
    } catch {
      // no storage: it shows again next match
    }
  }
  const onKey = (e: KeyboardEvent) => {
    e.stopImmediatePropagation()
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault()
      close()
    } else if (e.key !== 'Tab') e.preventDefault()
  }
  go.addEventListener('click', close)
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend']) {
    overlay.addEventListener(ev, (e) => e.stopPropagation())
  }
  document.addEventListener('keydown', onKey, true)
  go.focus({ preventScroll: true })
}

/** The "?" button: the guide for the match being played (or a phone / keyboard one from the menu). */
export function addGuideButton(fallback: () => { kind: GuideKind; names: GuideNames; accent: string }): void {
  if (document.getElementById('ebt-help')) return
  ensureCss()
  const b = document.createElement('button')
  b.id = 'ebt-help'
  b.className = 'ebt-help'
  b.type = 'button'
  b.textContent = '?'
  b.title = 'Controls'
  b.setAttribute('aria-label', 'Show the controls')
  b.addEventListener('click', () => {
    const g = last ?? fallback()
    showControls(g.kind, g.names, g.accent, true)
  })
  document.body.append(b)
}
