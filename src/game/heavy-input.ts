// Combat depth Step 11: the heavy attack on phones (D13), kept out of input.ts (shared with look-and-move).
// Full phone controls: a small Heavy button above the pad (`#ebb-heavy`). Simple phone controls: swipe UP on Punch
// (the light that the touch started is cancelled by game.ts if the swipe comes before it lands). Keyboard L / U and
// the controller's RT are read in input.ts (`Input.heavy`). Both buttons fit the 844x390 layout.

import { GESTURE } from './touch-gesture.ts'

const CSS = `
#ebb-heavy{position:absolute;right:max(12px,env(safe-area-inset-right));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 132px);
  width:74px;min-height:44px;font-family:var(--serif);font-size:15px;pointer-events:auto;z-index:3;touch-action:none;
  background:rgba(20,17,14,.72);border:1px solid var(--gold,#c9a24a);color:inherit;border-radius:10px}
#ebb-heavy.ebb-down{background:rgba(201,162,74,.35)}
body.eb-simple #ebb-heavy,body.eb-classic #ebb-heavy,body.eb-classic #ebb-surge-btn{display:none!important}
body.eb-simple:not(.eb-classic) #btn-attack::before{content:'\\25B2 Heavy';position:absolute;left:0;right:0;top:6px;font-family:var(--sans,sans-serif);font-size:9.5px;line-height:1;opacity:.75}
`

export interface HeavyTouch {
  /** the heavy is held on a touch screen (button or swipe) */
  held(): boolean
  /** seconds (performance.now based) of the last swipe-up start, for cancelling the light it began */
  swipeAt(): number
}

export function initHeavyTouch(): HeavyTouch {
  let button = false
  let swipe = false
  let swipeT = -1
  if (!document.getElementById('ebb-heavy-css')) {
    const st = document.createElement('style')
    st.id = 'ebb-heavy-css'
    st.textContent = CSS
    document.head.appendChild(st)
  }
  const touch = document.getElementById('touch')
  if (touch && !document.getElementById('ebb-heavy')) {
    const b = document.createElement('button')
    b.type = 'button'
    b.id = 'ebb-heavy'
    b.textContent = 'Heavy'
    const down = (e: PointerEvent) => {
      e.preventDefault()
      button = true
      b.classList.add('ebb-down')
      try { b.setPointerCapture(e.pointerId) } catch { /* old browsers */ }
    }
    const up = () => {
      button = false
      b.classList.remove('ebb-down')
    }
    b.addEventListener('pointerdown', down)
    b.addEventListener('pointerup', up)
    b.addEventListener('pointercancel', up)
    b.addEventListener('lostpointercapture', up)
    touch.appendChild(b)
  }
  // swipe up on Punch (simple controls): watch the pointer that pressed Punch
  const punch = document.getElementById('btn-attack')
  if (punch) {
    let id = -1
    let y0 = 0
    punch.addEventListener('pointerdown', (e) => {
      if (!document.body.classList.contains('eb-simple') && !document.body.classList.contains('eb-bend')) return
      id = e.pointerId
      y0 = e.clientY
    })
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id || swipe) return
      if (y0 - e.clientY >= GESTURE.swipe) {
        swipe = true
        swipeT = performance.now() / 1000
      }
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      id = -1
      swipe = false
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  return {
    held: () => button || swipe,
    swipeAt: () => swipeT,
  }
}
