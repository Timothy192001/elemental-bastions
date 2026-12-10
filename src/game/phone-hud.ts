// The phone HUD (Tim, 10 Dec): on a touch screen the match shows only what a player needs.
// - no health bars over fighters or cores, no team core / ticket strip, no hero cards or boss bar;
// - the player's own health as a small bar in the top-left corner (a thin Energy line under it);
// - settings, help and pause in one row at the very top, the clock under them;
// - the goal and the element / class note as a short card at the start of the match that fades away.
// `body.eb-phone` is on while the main pointer is coarse (the same rule that shows the touch controls).
// CSS prefix `ebx-`, injected once.

const CSS = `
#ebx-brief { display: none; }
body.eb-phone[data-state='play'] #ebx-brief.show {
  display: block;
  position: absolute;
  left: 50%;
  top: calc(max(8px, env(safe-area-inset-top)) + 64px);
  transform: translateX(-50%);
  width: max-content;
  max-width: min(460px, 56vw);
  padding: 7px 12px;
  border: 1px solid var(--line, rgba(240, 212, 138, 0.3));
  border-radius: 9px;
  background: rgba(16, 13, 10, 0.78);
  text-align: center;
  pointer-events: none;
  animation: ebx-brief 9s ease-out forwards;
}
.ebx-goal { margin: 0; font-family: var(--serif, serif); font-size: 15px; color: #f3e6c8; }
.ebx-note { margin: 3px 0 0; font-size: 11px; line-height: 1.3; color: #ead9b4; }
@keyframes ebx-brief {
  from { opacity: 0; }
  5% { opacity: 1; }
  82% { opacity: 1; }
  to { opacity: 0; visibility: hidden; }
}
@media (prefers-reduced-motion: reduce) {
  body.eb-phone[data-state='play'] #ebx-brief.show { animation: ebx-brief 9s steps(1, end) forwards; }
}

body.eb-phone :is(#corestrip, #objective, #trait, #ebr-cards, #ebw-bar) { display: none !important; }
body.eb-phone #topbar {
  position: absolute;
  top: calc(max(8px, env(safe-area-inset-top)) + 42px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  padding: 0;
}
body.eb-phone #clock { font-size: 12px; }

/* the health bar, top-left */
body.eb-phone #vitals {
  top: max(8px, env(safe-area-inset-top));
  bottom: auto;
  left: max(10px, env(safe-area-inset-left));
  right: auto;
  width: min(210px, 30vw);
  min-width: 0;
  max-width: none;
  gap: 3px;
  padding: 5px 8px 6px;
}
body.eb-phone #vitals .vigor { gap: 6px; }
body.eb-phone #vitals .vigor span, body.eb-phone #vitals .art span, body.eb-phone #vitals .art.flight { display: none; }
body.eb-phone #vitals .vigor .bar { height: 9px; border-radius: 5px; }
body.eb-phone #vitals #hptext { font-size: 12px; min-width: 24px; text-align: right; }
body.eb-phone #vitals .art .bar { height: 3px; margin-right: 30px; }

/* settings, help and pause in one row at the very top */
body.eb-phone[data-state='play'] .ebs-settings-button,
body.eb-phone[data-state='play'] .ebt-help,
body.eb-phone .ebf-pause-btn {
  top: max(6px, env(safe-area-inset-top));
  width: 36px;
  height: 36px;
}
body.eb-phone[data-state='play'] .ebs-settings-button { left: calc(50% - 64px); font-size: 18px; }
body.eb-phone[data-state='play'] .ebt-help { left: calc(50% - 18px); }
body.eb-phone .ebf-pause-btn { left: calc(50% + 28px); }
`

let phone = false

/** Watches for a touch screen and keeps `body.eb-phone` in step. */
export function initPhoneHud(): void {
  if (!document.getElementById('ebx-css')) {
    const style = document.createElement('style')
    style.id = 'ebx-css'
    style.textContent = CSS
    document.head.append(style)
  }
  const mq = window.matchMedia('(pointer: coarse)')
  const apply = () => {
    phone = mq.matches
    document.body.classList.toggle('eb-phone', phone)
  }
  apply()
  mq.addEventListener?.('change', apply)
}

/** True on a touch screen: no health bars over heads or cores. */
export function phoneHud(): boolean {
  return phone
}

/** The short card at the start of a match: the goal, then the element and class note. Fades by itself. */
export function showBrief(parent: HTMLElement, goal: string, note: string): void {
  let box = document.getElementById('ebx-brief')
  if (!box) {
    box = document.createElement('div')
    box.id = 'ebx-brief'
    box.setAttribute('aria-live', 'polite')
    box.innerHTML = '<p class="ebx-goal"></p><p class="ebx-note"></p>'
    parent.append(box)
  }
  ;(box.querySelector('.ebx-goal') as HTMLElement).textContent = goal
  ;(box.querySelector('.ebx-note') as HTMLElement).textContent = note
  box.classList.remove('show')
  void box.offsetWidth // restart the fade
  box.classList.add('show')
}

