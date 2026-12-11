// Look plan Step 84.3: a short card with the map's name and a tip while a new map builds (`ebl-` CSS).
// Building a map is one long synchronous step, so the card is shown, two frames are drawn so it is on screen,
// then the map is built; the card goes once the first match frame is up.

/** Tips shown while a map builds (one at random). Plain hints about the game, no franchise names. */
export const LOAD_TIPS: readonly string[] = [
  'Sprint and dodge to slide under a swing.',
  'Hold the element button to charge a bigger shot.',
  'A timed block parries: the attacker staggers.',
  'Lock on with Tab (or tap the foe) to circle them.',
  'Gates open for your side and shut when foes come near.',
  'Low walls and rubble can be vaulted at a run.',
  'Fire burns longer on dry grass; water puts it out.',
  'Your Energy comes back when you stop spending it.',
  'Hold the round Moves icon (or B) to pick any move from a wheel.',
  'Ground-pound with V or the pound button, or double-jump then punch.',
]

const CSS = `
#ebl-load { position: fixed; inset: 0; z-index: 22; display: grid; place-items: center; background: radial-gradient(circle at 50% 45%, rgba(26, 22, 17, 0.92), rgba(8, 7, 6, 0.97)); color: #f3e6c8; font-family: var(--serif, serif); text-align: center; pointer-events: all; }
#ebl-load[hidden] { display: none; }
#ebl-load .ebl-kicker { margin: 0; font-size: 12px; letter-spacing: 0.22em; text-transform: uppercase; color: var(--gold, #e2b84a); }
#ebl-load .ebl-name { margin: 6px 0 12px; font-size: clamp(24px, 5vw, 40px); }
#ebl-load .ebl-tip { margin: 0 auto; max-width: 32em; padding: 0 16px; font-family: system-ui, sans-serif; font-size: 14px; color: #d9c8a3; }
#ebl-load .ebl-bar { width: 140px; height: 2px; margin: 14px auto 0; background: linear-gradient(90deg, transparent, var(--gold, #e2b84a), transparent); background-size: 200% 100%; animation: ebl-run 1.1s linear infinite; }
@keyframes ebl-run { from { background-position: 100% 0 } to { background-position: -100% 0 } }
@media (prefers-reduced-motion: reduce) { #ebl-load .ebl-bar { animation: none; } }
`

let card: HTMLElement | null = null

function make(): HTMLElement {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.append(style)
  const el = document.createElement('div')
  el.id = 'ebl-load'
  el.hidden = true
  el.setAttribute('role', 'status')
  el.innerHTML = '<div><p class="ebl-kicker">Marching to</p><p class="ebl-name"></p><p class="ebl-tip"></p><div class="ebl-bar"></div></div>'
  document.body.append(el)
  return el
}

/** Show the card for map `name`; resolves once it has been drawn (two animation frames). */
export function showLoading(name: string, tip = LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)]): Promise<void> {
  card ??= make()
  ;(card.querySelector('.ebl-name') as HTMLElement).textContent = name
  ;(card.querySelector('.ebl-tip') as HTMLElement).textContent = tip
  card.hidden = false
  return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())))
}

/** Hide the card (after the next frame, so the first match frame is already drawn). */
export function hideLoading(): void {
  if (!card || card.hidden) return
  requestAnimationFrame(() => {
    if (card) card.hidden = true
  })
}
