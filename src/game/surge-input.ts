// Combat depth Step 23: the round Surge button on phones (D13), kept out of input.ts (shared with look-and-move).
// It sits above the pad's inner column (Simple controls: over the skill button, clear of the kill feed under the
// radar) or above the pad's left side (full controls), in the same round style as the
// Harmonist's Storm button. Looks: dim below one segment, lit with one or two, full gold with three, red while Last
// Breath is ready, white while awakened (its tap is then Release). Keyboard V and the controller's LB+RB chord are
// read in input.ts (`Input.surge`). game.ts reads `held()` and sets the look every frame through `look()`.

const CSS = `
#ebb-surge-btn{position:absolute;display:none;pointer-events:auto;touch-action:none;width:56px;height:56px;border-radius:50%;
  right:max(140px,calc(env(safe-area-inset-right) + 128px));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 180px);z-index:3;
  border:2px solid #6b5a33;color:#f6ecd2;font:700 11px/1 system-ui,sans-serif;letter-spacing:.04em;
  background:radial-gradient(circle at 50% 45%,rgba(40,34,26,.9) 55%,rgba(20,16,12,.88));opacity:.55}
#ebb-surge-btn.ebb-show{display:block}
#ebb-surge-btn.ebb-lit{opacity:1;border-color:#c9a24a}
#ebb-surge-btn.ebb-full{opacity:1;border-color:#ffd76a;box-shadow:0 0 14px rgba(255,215,106,.85);animation:ebb-sg 1.1s ease-in-out infinite}
#ebb-surge-btn.ebb-awake{opacity:1;border-color:#fff4cf;box-shadow:0 0 16px rgba(255,244,207,.9)}
#ebb-surge-btn.ebb-breath{opacity:1;border-color:#ff5a3c;box-shadow:0 0 16px rgba(255,90,60,.9);animation:ebb-sg 0.8s ease-in-out infinite}
#ebb-surge-btn.ebb-down{transform:scale(.93)}
@keyframes ebb-sg{50%{box-shadow:0 0 24px rgba(255,215,106,1)}}
body:not(.eb-simple) #ebb-surge-btn{right:max(250px,calc(env(safe-area-inset-right) + 238px));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 132px);width:52px;height:52px}
`

export type SurgeLook = 'dim' | 'lit' | 'full' | 'awake' | 'breath' | 'hidden'

export interface SurgeTouch {
  held(): boolean
  look(l: SurgeLook, label: string): void
}

export function initSurgeTouch(): SurgeTouch {
  let down = false
  let shown: SurgeLook | '' = ''
  let text = ''
  if (!document.getElementById('ebb-surge-css')) {
    const st = document.createElement('style')
    st.id = 'ebb-surge-css'
    st.textContent = CSS
    document.head.appendChild(st)
  }
  const touch = document.getElementById('touch')
  let b = document.getElementById('ebb-surge-btn') as HTMLButtonElement | null
  if (touch && !b) {
    b = document.createElement('button')
    b.type = 'button'
    b.id = 'ebb-surge-btn'
    b.textContent = 'Surge'
    b.setAttribute('aria-label', 'Surge')
    const press = (e: PointerEvent) => {
      e.preventDefault()
      down = true
      b?.classList.add('ebb-down')
      try { b?.setPointerCapture(e.pointerId) } catch { /* old browsers */ }
    }
    const up = () => {
      down = false
      b?.classList.remove('ebb-down')
    }
    b.addEventListener('pointerdown', press)
    b.addEventListener('pointerup', up)
    b.addEventListener('pointercancel', up)
    b.addEventListener('lostpointercapture', up)
    touch.appendChild(b)
  }
  return {
    held: () => down,
    look: (l, label) => {
      if (!b) return
      if (l !== shown) {
        shown = l
        b.className = l === 'hidden' ? '' : `ebb-show ebb-${l}${down ? ' ebb-down' : ''}`
        if (l === 'hidden') down = false
      }
      if (label !== text) {
        text = label
        b.textContent = label
      }
    },
  }
}
