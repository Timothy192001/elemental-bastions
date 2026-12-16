// The move wheel on screen (Tim, 12 Dec: "a small button in the left corner, where if you hold it, it shows a wheel of
// all the elemental moves"). Rules (angles, picking) live in move-wheel.ts. `ebu-` CSS.
//  - Phone / mouse: press and hold the round Moves button at the left edge, slide toward a move, let go: it goes on its
//    button. A quick tap leaves the wheel open; tap a move, or anywhere else to close.
//  - Keyboard: Z opens it (the game lets go of the mouse); click a move or press its number; Z or Esc closes.
//  - Controller (Tim 13 Dec): hold D-pad left, point either stick at a move, let go (a quick tap steps back a move:
//    `host.back`). Share / View opens it to browse: point or step round with LB / RB (D-pad up / down), A picks, B or
//    Share closes (`padStep`, every frame).
// game.ts gives the items and does the switch; it also slows the world while `isOpen()`.

import { WHEEL, newPadWheel, stepPadWheel, wheelPick, wheelSpot, type PadWheelIn, type WheelItem } from './move-wheel.ts'

const CSS = `
#ebu-btn{position:absolute;display:none;pointer-events:auto;touch-action:none;z-index:7;width:50px;height:50px;border-radius:50%;
  left:max(10px,env(safe-area-inset-left));top:112px;border:2px solid #c9a24a;color:#f6ecd2;
  font:700 10px/1.05 system-ui,sans-serif;letter-spacing:.03em;background:radial-gradient(circle at 50% 45%,rgba(40,34,26,.9) 55%,rgba(20,16,12,.88));opacity:.8}
#ebu-btn.ebu-show{display:block}
#ebu-btn.ebu-down{transform:scale(.93);opacity:1;box-shadow:0 0 12px rgba(255,215,106,.8)}
#ebu-btn b{display:block;font-size:17px;line-height:1;margin-bottom:1px}
body:not(.eb-phone) #ebu-btn{top:78px;left:14px;width:54px;height:54px}
body:not(.eb-phone) #ebu-btn::after{content:'Z';position:absolute;right:-6px;bottom:-4px;font:700 10px/1 system-ui,sans-serif;background:#1b140c;border:1px solid #6b5a33;border-radius:5px;padding:2px 4px}
#ebu-wheel{position:fixed;inset:0;display:none;z-index:7;pointer-events:none;background:radial-gradient(circle at 50% 50%,rgba(0,0,0,.45),rgba(0,0,0,.15) 60%)}
#ebu-wheel.ebu-open{display:block}
#ebu-wheel.ebu-tap{pointer-events:auto}
#ebu-ring{position:absolute;left:50%;top:50%;width:0;height:0}
.ebu-item{position:absolute;transform:translate(-50%,-50%);width:92px;min-height:40px;padding:4px 5px;border-radius:12px;box-sizing:border-box;
  display:flex;align-items:center;justify-content:center;text-align:center;font:600 12px/1.1 system-ui,sans-serif;color:#f6ecd2;
  background:rgba(20,16,12,.86);border:1.5px solid #6b5a33;pointer-events:auto;cursor:pointer}
.ebu-item.ebu-skill{border-color:#4f7d8f}
.ebu-item.ebu-on{border-color:#ffd76a;color:#ffe9a8}
.ebu-item.ebu-hot{background:rgba(201,162,74,.92);color:#1b140c;border-color:#fff4cf;transform:translate(-50%,-50%) scale(1.1)}
.ebu-item i{position:absolute;top:-7px;left:-5px;font:700 10px/1 system-ui,sans-serif;font-style:normal;background:#1b140c;border:1px solid #6b5a33;border-radius:6px;padding:2px 4px}
body.eb-phone .ebu-item i{display:none}
#ebu-mid{position:absolute;transform:translate(-50%,-50%);width:120px;text-align:center;font:600 11px/1.25 system-ui,sans-serif;color:#e9dcbc;text-shadow:0 1px 2px #000}
#ebu-mid b{display:block;font-size:13px;color:#ffd76a}
`

export interface MoveWheelHost {
  /** every move, attack-button moves first */
  items(): WheelItem[]
  pick(item: WheelItem): void
  /** the wheel opened by key: let go of the mouse */
  freeMouse(): void
  /** the wheel closed (take the mouse back on a computer) */
  closed(): void
  /** Z may open it now (a match is being played, nothing else open) */
  canOpen(): boolean
  /** controller: a quick tap of D-pad left steps the attack move back */
  back(): void
}

export interface MoveWheel {
  isOpen(): boolean
  /** show or hide the button (playing a match) */
  show(on: boolean): void
  /** Z on the keyboard */
  toggleKey(): void
  close(): void
  /** the controller, every frame with the real (unslowed) frame time */
  padStep(inp: PadWheelIn, dt: number): void
}

export function initMoveWheel(host: MoveWheelHost): MoveWheel {
  if (!document.getElementById('ebu-css')) {
    const st = document.createElement('style')
    st.id = 'ebu-css'
    st.textContent = CSS
    document.head.appendChild(st)
  }
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.id = 'ebu-btn'
  btn.innerHTML = '<b>&#9711;</b>Moves'
  btn.setAttribute('aria-label', 'Move wheel: hold, slide to a move, let go')
  const wheel = document.createElement('div')
  wheel.id = 'ebu-wheel'
  wheel.innerHTML = '<div id="ebu-ring"><div id="ebu-mid"></div></div>'
  const ring = wheel.querySelector('#ebu-ring') as HTMLDivElement
  const mid = wheel.querySelector('#ebu-mid') as HTMLDivElement
  ;(document.getElementById('hud') ?? document.body).appendChild(btn)
  document.body.appendChild(wheel)

  let open = false
  let tapMode = false
  let items: WheelItem[] = []
  let els: HTMLDivElement[] = []
  let hot = -1
  let pid = -1
  let sx = 0
  let sy = 0
  let t0 = 0
  const pad = newPadWheel()
  let byPad = false

  const radius = () => Math.max(96, Math.min(170, Math.min(window.innerWidth, window.innerHeight) * 0.36))

  const build = () => {
    items = host.items()
    for (const e of els) e.remove()
    els = []
    const r = radius()
    const phone = document.body.classList.contains('eb-phone')
    items.forEach((it, i) => {
      const d = document.createElement('div')
      d.className = `ebu-item${it.button === 'skill' ? ' ebu-skill' : ''}${it.on ? ' ebu-on' : ''}`
      const s = wheelSpot(i, items, r)
      // squash the ring a little on a short landscape phone so the top and bottom moves stay on screen
      const k = Math.min(1, (window.innerHeight / 2 - 72) / r)
      d.style.left = `${s.x * (phone ? 1.45 : 1.25)}px`
      d.style.top = `${s.y * k}px`
      d.innerHTML = `${i < 9 ? `<i>${i + 1}</i>` : ''}${it.name}`
      d.addEventListener('pointerdown', (e) => {
        if (!tapMode) return
        e.preventDefault()
        e.stopPropagation()
        choose(i)
      })
      ring.appendChild(d)
      els.push(d)
    })
    mid.innerHTML = byPad
      ? '<b>Moves</b>Stick: point, let go: pick<br>Top: Triangle / Y &middot; Bottom: D-pad up'
      : '<b>Moves</b>Top: attack button<br>Bottom: skill button'
  }

  const setHot = (i: number) => {
    if (i === hot) return
    if (hot >= 0 && els[hot]) els[hot].classList.remove('ebu-hot')
    hot = i
    if (hot >= 0 && els[hot]) els[hot].classList.add('ebu-hot')
  }

  const show = (tap: boolean) => {
    build()
    open = true
    tapMode = tap
    hot = -1
    wheel.className = `ebu-open${tap ? ' ebu-tap' : ''}`
  }

  const close = () => {
    pad.open = false
    pad.tap = false
    pad.hot = -1
    byPad = false
    open = false
    tapMode = false
    setHot(-1)
    wheel.className = ''
    btn.classList.remove('ebu-down')
    pid = -1
    host.closed()
  }

  const choose = (i: number) => {
    const it = items[i]
    close()
    if (it) host.pick(it)
  }

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (open && tapMode) {
      close()
      return
    }
    pid = e.pointerId
    sx = e.clientX
    sy = e.clientY
    t0 = performance.now()
    btn.classList.add('ebu-down')
    try { btn.setPointerCapture(e.pointerId) } catch { /* old browsers */ }
    show(false)
  })
  btn.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid || !open || tapMode) return
    setHot(wheelPick(e.clientX - sx, e.clientY - sy, items))
  })
  const release = (e: PointerEvent) => {
    if (e.pointerId !== pid) return
    pid = -1
    btn.classList.remove('ebu-down')
    if (!open || tapMode) return
    if (hot >= 0) choose(hot)
    else if ((performance.now() - t0) / 1000 < WHEEL.tapOpen) {
      tapMode = true
      wheel.className = 'ebu-open ebu-tap'
    } else close()
  }
  btn.addEventListener('pointerup', release)
  btn.addEventListener('pointercancel', (e) => {
    if (e.pointerId === pid) close()
  })
  // tap mode: a tap away from the moves closes it
  wheel.addEventListener('pointerdown', (e) => {
    if (!tapMode) return
    e.preventDefault()
    close()
  })
  // keys while open: numbers pick, Z / Esc close (capture phase so the game never sees them)
  document.addEventListener(
    'keydown',
    (e) => {
      if (!open) {
        if (e.code === 'KeyZ' && !e.repeat && host.canOpen()) {
          e.preventDefault()
          show(true)
          host.freeMouse()
        }
        return
      }
      const n = /^Digit([1-9])$/.exec(e.code)
      if (n) {
        const i = Number(n[1]) - 1
        if (i < items.length) choose(i)
      } else if (e.code === 'Escape' || e.code === 'KeyZ') close()
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true,
  )

  return {
    isOpen: () => open,
    show: (on) => {
      btn.classList.toggle('ebu-show', on)
      if (!on && open) close()
    },
    toggleKey: () => {
      if (open) close()
      else {
        show(true)
        host.freeMouse()
      }
    },
    close,
    padStep: (inp, dt) => {
      // the wheel opened by touch or key is left to them
      if (open && !byPad) return
      if (!pad.open && !pad.pending) {
        if (!inp.pressed && !inp.toggle) return
        // no wheel now (paused, storm ...): D-pad left still steps back at once, as it always did
        if (!host.canOpen()) {
          if (inp.pressed) host.back()
          return
        }
      }
      const evs = stepPadWheel(pad, inp, dt, pad.open && open ? items : host.items())
      for (const ev of evs) {
        if (ev.kind === 'open') {
          byPad = true
          show(false)
        } else if (ev.kind === 'back') host.back()
        else if (ev.kind === 'tap') {
          tapMode = true
          wheel.className = 'ebu-open ebu-tap'
          mid.innerHTML = '<b>Moves</b>Stick or L1 / R1: choose<br>Cross / A: pick &middot; Circle / B: close'
        } else if (ev.kind === 'hot') setHot(ev.i)
        else if (ev.kind === 'pick') choose(ev.i)
        else if (ev.kind === 'close') close()
      }
    },
  }
}
