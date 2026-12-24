// The practice siege on the page: the road from above on a canvas, and four orders to give. Rules in practice.ts.
import { FACTION_COLORS, type FactionId } from '../core/index.ts'
import { DRILLS, PRACTICE, giveOrder, newPractice, practiceLine, practiceWon, stepPractice, type Practice, type PracticeOrder } from './practice.ts'
import { parts } from './steps.ts'
import { addStyles, isTouch, make, makeButton } from './styles.ts'

export interface PracticePanel {
  open(faction: FactionId): void
  close(): void
  readonly isOpen: boolean
  destroy(): void
}

export interface PracticeProps {
  parent?: HTMLElement
  reduceMotion?: () => boolean
  /** Won or skipped: it is off the page. */
  onEnd: () => void
}

/** Said at the end: where the same orders are in a real siege (the siege HUD, EB 3.22). */
const LAST = {
  touch: 'You broke in. In a real siege, tap Orders under your squad cards to give these commands.',
  keys: 'You broke in. In a real siege, press [O] for Orders, then [Enter] to give one.',
}
const FOE = '#c9553f'
const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

export function createPractice(props: PracticeProps): PracticePanel {
  addStyles()
  let s: Practice = newPractice()
  let faction: FactionId = 'stone'
  let isOpen = false
  let frame = 0
  let last = 0
  let no = ''
  let calm = false
  let returnFocus: HTMLElement | null = null
  let shown = ''

  const root = make('div', 'ebgd-play')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Practice siege')
  const head = make('div', 'ebgd-head')
  const skip = makeButton('', 'Skip', end)
  head.append(make('h2', '', 'Practice siege'), skip)
  const canvas = make('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', 'Your squad, the road, the turret and the wall from above')
  const pen = canvas.getContext('2d')
  const say = make('p', 'ebgd-say')
  say.setAttribute('aria-live', 'polite')
  const orders = make('div', 'ebgd-orders')
  const buttons = DRILLS.map((d) => makeButton('', d.name, () => order(d.order)))
  orders.append(...buttons)
  const done = makeButton('ebgd-main ebgd-end', 'Back to my base', end)
  root.append(head, canvas, say, orders, done)
  ;(props.parent ?? document.body).append(root)

  function order(id: PracticeOrder): void {
    no = giveOrder(s, id) ?? ''
    show()
  }

  function show(): void {
    const won = practiceWon(s)
    const line = won ? LAST[isTouch() ? 'touch' : 'keys'] : no || practiceLine(s)
    const key = `${s.at} ${s.going} ${line}`
    if (key === shown) return
    shown = key
    say.replaceChildren(make('span'))
    for (const p of parts(line)) say.firstElementChild!.append(p.key ? make('kbd', '', p.text) : p.text)
    say.classList.toggle('ebgd-no', !won && no !== '')
    buttons.forEach((b, i) => {
      b.dataset.look = i < s.at ? 'done' : i > s.at ? 'later' : s.going ? 'doing' : 'next'
    })
    const had = root.contains(document.activeElement)
    orders.hidden = skip.hidden = won
    done.hidden = !won
    if (won && had) done.focus({ preventScroll: true })
  }

  function tick(now: number): void {
    if (!isOpen) return
    frame = requestAnimationFrame(tick)
    const was = s.at
    stepPractice(s, Math.min(0.05, (now - last) / 1000))
    last = now
    if (s.at !== was) no = ''
    show()
    draw(now / 1000)
  }

  function draw(t: number): void {
    if (!pen) return
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    const c = pen
    const u = w / 50 // px a metre
    const mid = h / 2
    const col = FACTION_COLORS[faction]
    const mine = hex(col.main)
    const light = hex(col.accent)
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, w, h)
    c.fillStyle = '#5d5138'
    c.fillRect(0, mid - 4.2 * u, w, 8.4 * u)

    // the base's side: the wall's two ends, the stretch the road runs into, the turret behind it
    const wx = PRACTICE.wall * u
    c.fillStyle = '#3a3227'
    c.fillRect(wx, 0, w - wx, h)
    c.fillStyle = '#9c8f78'
    const half = Math.min(mid, 4.2 * u)
    c.fillRect(wx - u, 0, 2 * u, mid - half)
    c.fillRect(wx - u, mid + half, 2 * u, mid - half)
    if (s.wall > 0) {
      const shake = !calm && s.at === 2 && s.going ? Math.sin(t * 50) * 1.2 : 0
      c.fillStyle = '#c4b596'
      c.fillRect(wx - u + shake, mid - half, 2 * u, 2 * half)
      c.strokeStyle = '#3a3227'
      c.lineWidth = 2
      const cracks = Math.ceil((1 - s.wall) * 6)
      for (let i = 0; i < cracks; i++) {
        const y = mid - half + ((i * 0.37 + 0.12) % 1) * 2 * half
        c.beginPath()
        c.moveTo(wx - u + shake, y)
        c.lineTo(wx + shake, y + 0.6 * u)
        c.lineTo(wx + u + shake, y - 0.3 * u)
        c.stroke()
      }
      if (s.at === 2) bar(c, wx - 3 * u, mid - half - 9, 6 * u, s.wall, '#c4b596')
    } else {
      c.fillStyle = '#9c8f78'
      for (let i = 0; i < 9; i++) c.fillRect(wx + (((i * 7) % 5) - 2.5) * 0.7 * u, mid + ((i * 0.23 + 0.05) % 1 - 0.5) * 1.9 * half, 0.7 * u, 0.6 * u)
    }
    const tx = 42 * u
    const ty = mid - Math.min(half * 0.72, mid - 26)
    c.fillStyle = s.turret > 0 ? FOE : '#574b3b'
    c.beginPath()
    c.arc(tx, ty, 1.5 * u, 0, Math.PI * 2)
    c.fill()
    if (s.turret > 0) {
      c.strokeStyle = FOE
      c.lineWidth = 0.7 * u
      c.beginPath()
      c.moveTo(tx, ty)
      c.lineTo(tx - 2.8 * u, ty + 0.7 * u)
      c.stroke()
      if (s.at === 1) bar(c, tx - 3 * u, ty - 1.5 * u - 9, 6 * u, s.turret, FOE)
    }

    // the squad: two files behind the shield, the hero beside them
    const sx = s.x * u
    const strike = s.going && (s.at === 1 || s.at === 2)
    for (let i = 0; i < PRACTICE.soldiers; i++) {
      const lunge = strike && !calm ? Math.max(0, Math.sin(t * 7 + i * 1.3)) * 0.5 * u : 0
      body(c, sx - Math.floor(i / 3) * 1.7 * u + lunge, mid + ((i % 3) - 1) * 1.8 * u, 0.62 * u, mine)
    }
    const hx = s.at > 3 || (s.at === 3 && s.going) ? Math.min(PRACTICE.inside + 1.8, s.x + 2.4) * u : sx - 3.6 * u
    body(c, hx, mid, 0.72 * u, light)
    if (strike) {
      // their shots, or blows, at what they were sent for
      const gx = s.at === 1 ? tx : wx
      c.fillStyle = light
      for (let i = 0; i < 3; i++) {
        const k = (t * 1.6 + i / 3) % 1
        const fy = mid + (i - 1) * 1.8 * u
        c.beginPath()
        c.arc(sx + (gx - sx) * k, fy + ((s.at === 1 ? ty : fy) - fy) * k, 0.32 * u, 0, Math.PI * 2)
        c.fill()
      }
    }
    if (s.shield > 0) {
      const hit = Math.max(0, 1 - s.hitAgo / 0.3)
      c.globalAlpha = s.shield
      c.strokeStyle = hit > 0 ? '#ffffff' : light
      c.lineWidth = (0.55 + hit * 0.4) * u
      c.beginPath()
      if (faction === 'gale') c.arc(sx - 0.9 * u, mid, 3.5 * u, 0, Math.PI * 2)
      else c.arc(sx - 4.2 * u, mid, 6 * u, -0.6 * s.shield, 0.6 * s.shield)
      c.stroke()
      c.globalAlpha = 1
    }
    if (s.shot >= 0) {
      const bx = tx - 2.8 * u + (sx + 1.8 * u - tx + 2.8 * u) * s.shot
      c.fillStyle = '#ffb03a'
      c.beginPath()
      c.arc(bx, ty + (mid - ty) * s.shot, 0.5 * u, 0, Math.PI * 2)
      c.fill()
    }
    // the names, once
    c.font = '600 13px "Avenir Next","Segoe UI",sans-serif'
    c.textAlign = 'center'
    c.fillStyle = '#f3e6c8'
    if (s.at < 2) c.fillText('Turret', Math.min(w - 26, tx + 1.5 * u + 26), ty + 4)
    if (s.at === 0) c.fillText('Your squad', Math.max(40, sx - 0.8 * u), mid + 3.4 * u + 12)
  }

  function key(e: KeyboardEvent): void {
    // nothing pressed here may reach the base behind it
    e.stopImmediatePropagation()
    const n = Number(/^Digit([1-4])$/.exec(e.code)?.[1] ?? 0)
    if (e.key === 'Escape') {
      e.preventDefault()
      end()
    } else if (n && !e.repeat && !practiceWon(s)) order(DRILLS[n - 1].order)
    else if (e.key === 'Tab') {
      const can = [...root.querySelectorAll('button')].filter((b) => b.getClientRects().length > 0)
      const i = can.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      can[(i + (e.shiftKey ? -1 : 1) + can.length) % can.length]?.focus()
    }
  }

  function end(): void {
    if (!isOpen) return
    close()
    props.onEnd()
  }

  function close(): void {
    if (!isOpen) return
    isOpen = false
    root.hidden = true
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', key, true)
    returnFocus?.focus({ preventScroll: true })
    returnFocus = null
  }

  return {
    open(whose) {
      if (isOpen) return
      faction = whose
      s = newPractice()
      no = shown = ''
      calm = props.reduceMotion?.() ?? false
      root.classList.toggle('ebgd-calm', calm)
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      isOpen = true
      root.hidden = false
      window.addEventListener('keydown', key, true)
      show()
      buttons[0].focus({ preventScroll: true })
      last = performance.now()
      frame = requestAnimationFrame(tick)
    },
    close,
    get isOpen() { return isOpen },
    destroy() {
      close()
      root.remove()
    },
  }
}

function body(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
  c.strokeStyle = '#14110e'
  c.lineWidth = 1.5
  c.stroke()
}

function bar(c: CanvasRenderingContext2D, x: number, y: number, w: number, k: number, color: string): void {
  const top = Math.max(3, y)
  c.fillStyle = '#14110e'
  c.fillRect(x - 1, top - 1, w + 2, 7)
  c.fillStyle = color
  c.fillRect(x, top, w * k, 5)
}
