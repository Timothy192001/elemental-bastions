// The phone Block button (Tim, 12 Dec: "an easier way to block"). With Simple controls blocking was a swipe down on
// Jump and hold; this round button sits over Blast at the right edge (Tim, 13 Dec: easier to reach while moving; it
// was left of Jump, the furthest reach from the thumb on Punch), the kill feed shifted left of it on phones: hold it to block, press it just before
// a blow lands to parry. (Full controls already have their Block button.) Kept out of input.ts (shared with
// look-and-move): `Input.blockTouch` reads `held()`. Auto block (guard-assist.ts) is the other half of the request.

const CSS = `
#ebu-block{position:absolute;display:none;pointer-events:auto;touch-action:none;z-index:3;width:64px;height:64px;border-radius:50%;
  right:calc(max(12px,env(safe-area-inset-right)) + 16px);bottom:calc(max(12px,env(safe-area-inset-bottom)) + 174px);
  border:2px solid #9fc2d8;color:#f6ecd2;font:700 13px/1 var(--serif,serif);
  background:radial-gradient(circle at 50% 45%,rgba(34,40,46,.9) 55%,rgba(14,18,22,.88));opacity:.85}
body.eb-simple #ebu-block{display:block}
body.eb-simple.eb-phone #hud .ebc-feed{right:calc(max(10px,env(safe-area-inset-right)) + 92px)}
#ebu-block.ebu-down{transform:scale(.93);opacity:1;border-color:#e8f6ff;box-shadow:0 0 14px rgba(159,194,216,.9)}
`

export interface BlockTouch {
  held(): boolean
}

export function initBlockTouch(): BlockTouch {
  let down = false
  if (!document.getElementById('ebu-block-css')) {
    const st = document.createElement('style')
    st.id = 'ebu-block-css'
    st.textContent = CSS
    document.head.appendChild(st)
  }
  const touch = document.getElementById('touch')
  if (touch && !document.getElementById('ebu-block')) {
    const b = document.createElement('button')
    b.type = 'button'
    b.id = 'ebu-block'
    b.textContent = 'Block'
    b.setAttribute('aria-label', 'Block (hold); press just before a hit to parry')
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      down = true
      b.classList.add('ebu-down')
      try { b.setPointerCapture(e.pointerId) } catch { /* old browsers */ }
    })
    const up = () => {
      down = false
      b.classList.remove('ebu-down')
    }
    b.addEventListener('pointerup', up)
    b.addEventListener('pointercancel', up)
    b.addEventListener('lostpointercapture', up)
    touch.appendChild(b)
  }
  return { held: () => down }
}
