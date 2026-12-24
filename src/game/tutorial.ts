import { PAD_HELP } from './gamepad.ts'
import { getSettings } from './settings.ts'
import { fightGuide, type GuideDevice } from './fight-guide.ts' // combat-depth 37

/** The three-button phone layout is on (Settings → Controls). */
function simpleControls(): boolean {
  return getSettings().simpleControls
}
type TutorialOptions = {
  /** the mode has the new fighting: its chapter is a button away */
  fight?: boolean
  touch: boolean
  art: string
  accent: string
  force?: boolean
  /** a mode with controls of its own (Trial 2): its own lines, shown in place of the usual ones when "?" is pressed */
  own?: () => [label: string, text: string][]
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
    .ebt-lines.own + .ebt-row { position: sticky; bottom: -12px; margin: 0 -14px -12px; padding: 8px 14px 12px; background: rgba(20, 17, 14, 0.97); }
    .ebt-lines.own { grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); column-gap: 18px; }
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
    .ebt-row { display: flex; gap: 10px; flex-wrap: wrap; }
    .ebt-try { color: #b9ad94; font-style: italic; }
    .ebt-card button:hover {
      background: color-mix(in srgb, var(--ebt-accent, #e2b84a) 30%, #14110e);
    }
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
    }
  `
  document.head.append(style)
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
    if (opts.own) return // (its buttons are all on the screen: the card waits for "?")
    try {
      if (window.localStorage.getItem('eb_tutorial_seen') === '1') return
    } catch {
      // If storage is unavailable, show the tutorial for this visit.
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
  title.textContent = 'How to play'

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

  if (opts.own) {
    lines.classList.add('own')
    for (const [label, text] of opts.own()) addLine(label, text)
  } else addLine('Goal:', 'Break the rival cores and protect your own.')

  if (opts.own) {
    // nothing of the other modes' controls
  } else if (opts.touch && simpleControls()) {
    addLine(
      'Touch:',
      'Three buttons. Left stick moves; drag the right side to look. Punch: tap for a 4-hit elemental combo, hold to charge your element. Element button: tap to use your move, swipe up or down on it to change move (Art, signature, two techniques). Jump: tap to jump (twice to double jump; hold in the air to fly); swipe it left or right to dodge (keep holding to roll), up to dash (stick pulled back dashes backward), down and hold to block (just before a hit to parry); the round Block button by Jump blocks too (hold it). Hold the round Moves button on the left and slide to any move to put it on its button. Tap a foe to lock on (tap the ground to let go; flick left or right to switch). Run at a low wall to vault it; dodge while sprinting for the Element Charge: you burst through foes in your element and knock their attacks away. Settings → Controls can bring back every button.',
    )
  } else if (opts.touch) {
    addLine(
      'Touch:',
      'Left stick moves; drag the right side to look. Jump (twice to double jump; hold it in the air to fly), Dodge, hold Block (tap it just before a hit to parry), Punch (tap for a 4-hit elemental combo, hold to charge your element), Dash (forward, or backward with the stick pulled back), an attack button (Element Shot: tap, or hold to charge; Swap steps it through the Jab, your signature move and two techniques) and a skill button (Element Wall, a control move, a utility move and your Art; swipe it to change). Hold the round Moves button on the left and slide to any move to pick it. Double jump, then Punch: ground pound. Tap a foe to lock on (tap the ground to let go; flick left or right on the look side to switch). Run at a low wall to vault it; dodge while sprinting for the Element Charge: you burst through foes in your element and knock their attacks away.',
    )
  } else {
    addLine(
      'Keyboard:',
      `WASD/arrows move; mouse looks (click the field first); Shift sprints; Space jumps (twice to double jump; hold it in the air to fly); C dodges; Q dashes (hold S or the down arrow to dash backward); J or click punches (hold to charge your element); hold K to block (press it just before a hit to parry); E attacks (tap for an Element Shot, hold to charge it); R steps E through the Jab, your signature move and two techniques (hold E for the flamethrower); F uses your skill (Element Wall, a control move, a utility move, ${opts.art}); T steps F through them; Z opens the move wheel (click a move or press its number); double jump, then punch to ground pound; Tab or middle click locks on to a foe (X / B switch target); run at a low wall to vault it; C while sprinting is the Element Charge (burst through foes);`,
    )
  }

  // a controller is plugged in (Xbox / PlayStation names: A = Cross, B = Circle, X = Square, Y = Triangle)
  if (!opts.own && typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' && [...navigator.getGamepads()].some((g) => g?.connected)) {
    addLine('Controller:', PAD_HELP.join(' '))
  }

  if (!opts.own) addLine('Combo:', 'Keep striking for a four-hit combo. Each element ends it its own way: Earth slams the ground, Fire spins, Air launches you up, Water sweeps wide.')
  if (!opts.own) addLine('Element:', 'Hold Strike to charge your element, let go to throw it. Hold forward, hold back, or jump first for a different move (fireballs, water jets, thrown rocks, air blasts and more).')
  if (!opts.own) addLine('Tip:', 'Combat Depth and Duel play the new fighting: press Fighting below for blocks, parries, Balance, Surge and more.')

  // combat-depth 37: the Fighting chapter (fight-guide.ts), swapped in by a button
  const padOn = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' && [...navigator.getGamepads()].some((g) => g?.connected)
  const device: GuideDevice = padOn ? 'pad' : opts.touch ? (simpleControls() ? 'simple' : 'touch') : 'keys'
  const basics = [...lines.children]
  const fightLines = fightGuide(device).map((g) => {
    const line = document.createElement('p')
    line.className = 'ebt-line'
    const heading = document.createElement('span')
    heading.className = 'ebt-label'
    heading.textContent = `${g.label} `
    const tryIt = document.createElement('em')
    tryIt.className = 'ebt-try'
    tryIt.textContent = ` ${g.tryIt}`
    line.append(heading, document.createTextNode(g.text), tryIt)
    return line
  })
  let fighting = false
  const chapter = document.createElement('button')
  chapter.type = 'button'
  chapter.className = 'ebt-chapter'
  chapter.textContent = 'Fighting'
  chapter.addEventListener('click', () => {
    fighting = !fighting
    lines.replaceChildren(...(fighting ? fightLines : basics))
    title.textContent = fighting ? 'Fighting' : 'How to play'
    chapter.textContent = fighting ? 'Basics' : 'Fighting'
    card.scrollTop = 0
  })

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
  const row = document.createElement('div')
  row.className = 'ebt-row'
  row.append(gotIt)
  if (!opts.own || opts.fight) row.append(chapter)
  card.append(title, lines, row)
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
