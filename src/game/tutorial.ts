import { PAD_HELP } from './gamepad.ts'
import { getSettings } from './settings.ts'

/** The three-button phone layout is on (Settings → Controls). */
function simpleControls(): boolean {
  return getSettings().simpleControls
}
type TutorialOptions = {
  touch: boolean
  art: string
  accent: string
  /** the match's goal, one line */
  goal?: string
  force?: boolean
}

let lastOptions: TutorialOptions = {
  touch: false,
  art: 'your art',
  accent: '#e2b84a',
}

function ensureStyles(): void {
  if (document.getElementById('eb-tutorial-css')) return

  const style = document.createElement('style')
  style.id = 'eb-tutorial-css'
  style.textContent = `
    .ebt-help {
      position: fixed;
      top: max(12px, env(safe-area-inset-top));
      left: max(64px, calc(env(safe-area-inset-left) + 56px));
      z-index: 20;
      width: 38px;
      height: 38px;
      padding: 0;
      display: grid;
      place-items: center;
      border: 1px solid rgba(243, 230, 200, 0.65);
      border-radius: 50%;
      background: rgba(20, 17, 14, 0.82);
      color: #f3e6c8;
      font: 700 18px/1 "Avenir Next", "Segoe UI", sans-serif;
      cursor: pointer;
      touch-action: manipulation;
    }
    .ebt-help:focus-visible,
    .ebt-card button:focus-visible {
      outline: 2px solid var(--ebt-accent, #e2b84a);
      outline-offset: 3px;
    }
    .ebt-overlay {
      position: fixed;
      inset: 0;
      z-index: 20;
      display: grid;
      place-items: center;
      overflow: hidden;
      padding:
        max(12px, env(safe-area-inset-top))
        max(14px, env(safe-area-inset-right))
        max(12px, env(safe-area-inset-bottom))
        max(14px, env(safe-area-inset-left));
      background: rgba(8, 7, 6, 0.72);
      font-family: "Avenir Next", "Segoe UI", sans-serif;
      color: #f3e6c8;
    }
    .ebt-card {
      width: min(700px, 100%);
      max-height: 100%;
      overflow: auto;
      padding: clamp(16px, 3vw, 24px);
      border: 1px solid var(--ebt-accent, #e2b84a);
      border-radius: 16px;
      background: rgba(20, 17, 14, 0.97);
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.42);
      animation: ebt-fade-in 180ms ease-out both;
    }
    .ebt-title {
      margin: 0 0 12px;
      color: var(--ebt-accent, #e2b84a);
      font: 600 clamp(24px, 4vw, 32px)/1.05 "Iowan Old Style", Georgia, serif;
    }
    .ebt-lines {
      display: grid;
      gap: 8px;
      margin: 0 0 16px;
    }
    .ebt-line {
      margin: 0;
      color: #e8dcc3;
      font-size: 13px;
      line-height: 1.35;
    }
    .ebt-label {
      color: var(--ebt-accent, #e2b84a);
      font-weight: 700;
    }
    .ebt-card button {
      min-height: 42px;
      padding: 9px 18px;
      border: 1px solid var(--ebt-accent, #e2b84a);
      border-radius: 9px;
      background: color-mix(in srgb, var(--ebt-accent, #e2b84a) 18%, #14110e);
      color: #fff4dc;
      font: 700 14px/1 "Avenir Next", "Segoe UI", sans-serif;
      cursor: pointer;
      touch-action: manipulation;
    }
    .ebt-card button:hover {
      background: color-mix(in srgb, var(--ebt-accent, #e2b84a) 30%, #14110e);
    }
    .ebt-keys {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 5px 14px;
      margin: 0;
      font-size: 13px;
      line-height: 1.3;
    }
    .ebt-keys dt { color: var(--ebt-accent, #e2b84a); font-weight: 700; }
    .ebt-keys dd { margin: 0; color: #e8dcc3; }
    .ebt-moves {
      margin-top: 4px;
      padding: 9px 12px;
      border: 1px solid #9fd3e8;
      border-radius: 10px;
      background: rgba(159, 211, 232, 0.08);
    }
    .ebt-moves-title { margin: 0 0 4px; color: #9fd3e8; font-weight: 700; font-size: 14px; }
    .ebt-moves ul { margin: 0; padding-left: 18px; display: grid; gap: 3px; color: #e8dcc3; font-size: 13px; line-height: 1.3; }
    .ebt-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .ebt-hide { font-size: 12px; color: #cdbf9f; display: flex; align-items: center; gap: 6px; }
    .ebt-hide input { width: 18px; height: 18px; accent-color: var(--ebt-accent, #e2b84a); }
    @keyframes ebt-fade-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      .ebt-card { animation: none; }
    }
    body:not([data-state='play']) .ebt-help,
    body:has(#ebt-tutorial) .ebt-help,
    body:has(#ebs-settings-overlay) .ebt-help {
      display: none;
    }
    .ebt-overlay,
    .ebt-help {
      pointer-events: auto;
    }
    @media (pointer: coarse), (max-width: 760px) {
      /* Sit to the right of the 96px left minimap, under the topbar. */
      .ebt-help {
        top: max(168px, calc(env(safe-area-inset-top) + 160px));
        left: max(166px, calc(env(safe-area-inset-left) + 158px));
      }
    }
    @media (orientation: landscape) and (max-height: 500px) {
      /* Sit to the right of the 72px landscape minimap, under the compact topbar. */
      .ebt-help {
        top: max(84px, calc(env(safe-area-inset-top) + 76px));
        left: max(140px, calc(env(safe-area-inset-left) + 136px));
      }
      .ebt-card { padding: 12px 14px; }
      .ebt-title { margin-bottom: 8px; font-size: 22px; }
      .ebt-lines { gap: 5px; margin-bottom: 10px; }
      .ebt-line { font-size: 12px; line-height: 1.3; }
      .ebt-card button { min-height: 38px; }
      .ebt-keys, .ebt-moves ul { font-size: 11.5px; gap: 2px 10px; }
      .ebt-moves { padding: 6px 10px; }
    }
  `
  document.head.append(style)
}

/** The player asked not to see the controls at each match start (`eb_controls_hide`). */
function startHidden(): boolean {
  try {
    return window.localStorage.getItem('eb_controls_hide') === '1'
  } catch {
    return false
  }
}

function setStartHidden(on: boolean): void {
  try {
    if (on) window.localStorage.setItem('eb_controls_hide', '1')
    else window.localStorage.removeItem('eb_controls_hide')
  } catch {
    // storage unavailable: the choice lasts this visit only
  }
}

function markTutorialSeen(): void {
  try {
    window.localStorage.setItem('eb_tutorial_seen', '1')
  } catch {
    // Storage may be unavailable; the card still closes for this visit.
  }
}

export function showTutorial(opts: TutorialOptions): void {
  ensureStyles()
  lastOptions = { ...opts }

  if (!opts.force) {
    try {
      if (startHidden()) return
    } catch {
      // If storage is unavailable, show the controls for this visit.
    }
  }

  document.getElementById('ebt-tutorial')?.remove()

  const overlay = document.createElement('div')
  overlay.id = 'ebt-tutorial'
  overlay.className = 'ebt-overlay'
  overlay.setAttribute('role', 'presentation')
  overlay.style.setProperty('--ebt-accent', opts.accent || '#e2b84a')

  const card = document.createElement('section')
  card.className = 'ebt-card'
  card.setAttribute('role', 'dialog')
  card.setAttribute('aria-modal', 'true')
  card.setAttribute('aria-labelledby', 'ebt-title')
  card.tabIndex = -1

  const title = document.createElement('h2')
  title.id = 'ebt-title'
  title.className = 'ebt-title'
  title.textContent = 'Controls'

  const lines = document.createElement('div')
  lines.className = 'ebt-lines'

  const addLine = (label: string, text: string): void => {
    const line = document.createElement('p')
    line.className = 'ebt-line'

    const heading = document.createElement('span')
    heading.className = 'ebt-label'
    heading.textContent = `${label} `

    line.append(heading, document.createTextNode(text))
    lines.append(line)
  }

  if (opts.goal) addLine('Goal:', opts.goal)

  // the controls as a table (Tim, 11 Dec: "explaining the controls at the start, especially switching moves")
  const rows: [string, string][] = []
  const touch = opts.touch
  const simple = touch && simpleControls()
  if (touch) {
    rows.push(['Move / look', 'Left stick runs. Drag the right side of the screen to look.'])
    rows.push(['Punch', 'Tap for a 4-hit combo. Hold to charge your element, let go to throw it.'])
    rows.push(['Attack move', 'The top-right element button. Tap to use it (hold the Blast to charge it).'])
    rows.push(['Skill move', 'The element button beside it (blue edge): walls, stuns, healing, your Art.'])
    rows.push(['Jump', simple ? 'Tap (twice to double jump; hold in the air to fly). Swipe it left / right to dodge, up to dash.' : 'Tap (twice to double jump; hold in the air to fly). Dodge and Dash have their own buttons.'])
    rows.push(['Block', 'Hold the Block button. Press it just before a hit to parry.'])
    rows.push(['Ground pound', 'The Pound button: you leap and slam down. Each element bursts its own way.'])
    rows.push(['Lock on', 'Tap a foe (tap the ground to let go).'])
    rows.push(['Vault / slide', 'Run at a low wall to vault it; dodge while sprinting to slide.'])
  } else {
    rows.push(['Move / look', 'WASD or the arrows run; the mouse looks (click the field first); Shift sprints.'])
    rows.push(['Punch', 'J or left click: tap for a 4-hit combo, hold to charge your element.'])
    rows.push(['Attack move', 'E (hold the Blast to charge it).'])
    rows.push(['Skill move', 'F: walls, stuns, healing, your Art.'])
    rows.push(['Jump / dodge / dash', 'Space (twice to double jump, hold in the air to fly) / C / Q (hold S to dash back).'])
    rows.push(['Block', 'Hold K. Press it just before a hit to parry.'])
    rows.push(['Ground pound', 'V: you leap and slam down. Each element bursts its own way.'])
    rows.push(['Lock on', 'Tab or middle click; Z / X switch target.'])
    rows.push(['Vault / slide', 'Run at a low wall to vault it; C while sprinting slides.'])
  }
  const table = document.createElement('dl')
  table.className = 'ebt-keys'
  for (const [k, v] of rows) {
    const dt = document.createElement('dt')
    dt.textContent = k
    const dd = document.createElement('dd')
    dd.textContent = v
    table.append(dt, dd)
  }
  lines.append(table)

  // switching moves: the part players miss
  const moves = document.createElement('div')
  moves.className = 'ebt-moves'
  const mh = document.createElement('p')
  mh.className = 'ebt-moves-title'
  mh.textContent = 'Switching moves'
  const ways = document.createElement('ul')
  const way = (t: string) => {
    const li = document.createElement('li')
    li.textContent = t
    ways.append(li)
  }
  if (touch) {
    way(simple ? 'Swipe up or down on an element button: the next or the last move on that button.' : 'Swap steps the attack button through its moves; swipe up or down on the skill button.')
    way('Or hold the round Moves icon above the buttons: a wheel of every move opens. Tap one (or slide onto it and let go) to put it on its button.')
  } else {
    way('R steps the attack button (E) through its moves; T steps the skill button (F) through its moves.')
    way('Or hold B (or click the round Moves icon): a wheel of every move opens. Click one, or point at it and let go of B.')
  }
  way(`Attack moves: your Blast, Jab, signature move and two techniques. Skill moves: a wall, a control move, a utility move and ${opts.art}.`)
  moves.append(mh, ways)
  lines.append(moves)

  // a controller is plugged in (Xbox / PlayStation names: A = Cross, B = Circle, X = Square, Y = Triangle)
  if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' && [...navigator.getGamepads()].some((g) => g?.connected)) {
    addLine('Controller:', PAD_HELP.join(' ') + ' D-pad left: ground pound.')
  }

  // shown at every match start until this is ticked
  const hideRow = document.createElement('label')
  hideRow.className = 'ebt-hide'
  const hide = document.createElement('input')
  hide.type = 'checkbox'
  hide.checked = startHidden()
  hide.addEventListener('change', () => setStartHidden(hide.checked))
  hideRow.append(hide, document.createTextNode(' Don\'t show this when a match starts'))

  const gotIt = document.createElement('button')
  gotIt.type = 'button'
  gotIt.textContent = 'Got it'
  gotIt.setAttribute('aria-label', 'Got it, close How to play')

  const close = (): void => {
    document.removeEventListener('keydown', onKeyDown, true)
    overlay.remove()
    markTutorialSeen()
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault()
      event.stopImmediatePropagation()
      close()
      return
    }

    // Keep gameplay keys from reaching the game while the card is open.
    event.stopImmediatePropagation()
    if (event.key !== 'Tab') event.preventDefault()
  }

  gotIt.addEventListener('click', close)
  const foot = document.createElement('div')
  foot.className = 'ebt-foot'
  foot.append(hideRow, gotIt)
  card.append(title, lines, foot)
  overlay.append(card)
  document.body.append(overlay)
  if (document.pointerLockElement) document.exitPointerLock()
  const stop = (event: Event): void => {
    event.stopPropagation()
  }
  overlay.addEventListener('pointerdown', stop)
  overlay.addEventListener('pointermove', stop)
  overlay.addEventListener('pointerup', stop)
  overlay.addEventListener('mousedown', stop)
  overlay.addEventListener('mouseup', stop)
  overlay.addEventListener('click', stop)
  overlay.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      event.stopPropagation()
    },
    { passive: false },
  )
  overlay.addEventListener('touchstart', stop)
  overlay.addEventListener('touchmove', stop)
  overlay.addEventListener('touchend', stop)
  document.addEventListener('keydown', onKeyDown, true)
  gotIt.focus({ preventScroll: true })
}

export function addHelpButton(): void {
  ensureStyles()
  if (document.getElementById('ebt-help')) return

  const button = document.createElement('button')
  button.id = 'ebt-help'
  button.className = 'ebt-help'
  button.type = 'button'
  button.textContent = '?'
  button.setAttribute('aria-label', 'Show How to play')
  button.title = 'How to play'
  button.addEventListener('click', () => {
    showTutorial({ ...lastOptions, force: true })
  })

  document.body.append(button)
}
