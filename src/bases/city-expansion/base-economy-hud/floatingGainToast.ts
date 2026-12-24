// The +gain and -spend that float between the world and the pills, with one line saying why. Each is one animation on the
// compositor (transform and opacity) and takes itself off the page. At most two hang under a pill, whatever comes in.
import { resourceIcon } from './icons.ts'
import { RESOURCE_IDS, causeWords, deltaText, type Cause, type Change, type ResourceId } from './rules.ts'
import { el } from './styles.ts'

export const FLOAT = {
  ms: 1500,
  /** More of the same within this long adds to the number that is up. */
  joinMs: 700,
  whyMs: 2000,
  /** Between two happenings shown one after the other. */
  gapMs: 550,
  lane: 24,
} as const

/** A point on the page, CSS pixels: where the caravan or the building is seen. */
export interface PagePoint {
  x: number
  y: number
}

interface Float {
  id: ResourceId
  amount: number
  root: HTMLElement
  text: HTMLElement
  run: Animation
  began: number
  lane: number
  loose: boolean
}

export interface FloatingGains {
  show(cause: Cause, change: Change, at?: PagePoint | null): void
  clear(): void
}

export interface FloatHost {
  root: HTMLElement
  colors: Readonly<Record<ResourceId, string>>
  place(id: ResourceId): DOMRect | null
  /** Something has arrived at a pill, or left it. */
  touch(id: ResourceId): void
  still(): boolean
}

const move = (x: number, y: number, scale = 1): string => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,0) scale(${scale})`

export function createFloatingGains(host: FloatHost): FloatingGains {
  const layer = el('div', 'ebeh-floats')
  layer.setAttribute('aria-hidden', 'true')
  host.root.append(layer)
  let live: Float[] = []
  let why: HTMLElement | null = null

  function drop(f: Float): void {
    live = live.filter((o) => o !== f)
    f.run.cancel()
    f.root.remove()
  }

  function animate(f: Omit<Float, 'run'>, pill: DOMRect, at: PagePoint | null): Animation {
    const px = pill.left + pill.width / 2
    const rest = pill.bottom + 5 + f.lane * FLOAT.lane
    if (host.still()) return f.root.animate([{ transform: move(px, rest) }, { transform: move(px, rest) }], { duration: FLOAT.ms })
    // (from the world: up out of the place, a moment to read it, then home to its pill)
    const gain = f.amount > 0
    const far = at && { x: Math.min(innerWidth - 40, Math.max(40, at.x)), y: Math.min(innerHeight - 40, Math.max(rest, at.y)) }
    let frames: Keyframe[]
    if (gain && far) {
      frames = [
        { transform: move(far.x, far.y, 0.6), opacity: 0, easing: 'cubic-bezier(.2,1.3,.4,1)' },
        { transform: move(far.x, far.y - 22, 1.15), opacity: 1, offset: 0.2 },
        { transform: move(far.x, far.y - 30, 1.1), opacity: 1, offset: 0.5, easing: 'cubic-bezier(.5,0,.8,.6)' },
        { transform: move(px, rest, 0.9), opacity: 1, offset: 0.9 },
        { transform: move(px, pill.top + 6, 0.6), opacity: 0 },
      ]
    } else if (gain) {
      frames = [
        { transform: move(px, rest + 16, 0.7), opacity: 0, easing: 'cubic-bezier(.2,1.3,.4,1)' },
        { transform: move(px, rest + 5, 1), opacity: 1, offset: 0.18 },
        { transform: move(px, rest, 1), opacity: 1, offset: 0.75, easing: 'ease-in' },
        { transform: move(px, pill.top + 6, 0.7), opacity: 0 },
      ]
    } else {
      const end = far ?? { x: px, y: rest + 16 }
      frames = [
        { transform: move(px, pill.top + 6, 0.7), opacity: 0, easing: 'ease-out' },
        { transform: move(px, rest, 1), opacity: 1, offset: 0.18 },
        { transform: move(px, rest + 4, 1), opacity: 1, offset: 0.6, easing: 'cubic-bezier(.5,0,.8,.6)' },
        { transform: move(end.x, end.y, 0.8), opacity: 0 },
      ]
    }
    return f.root.animate(frames, { duration: FLOAT.ms, fill: 'both' })
  }

  function float(id: ResourceId, amount: number, at: PagePoint | null): void {
    const pill = host.place(id)
    if (!pill) return
    const now = performance.now()
    const same = live.find((f) => f.id === id && f.loose && !at && f.amount > 0 === amount > 0 && now - f.began < FLOAT.joinMs)
    if (same) {
      same.amount += amount
      same.text.textContent = deltaText(same.amount)
      // (stays up as long as a new one would, without coming in again)
      if (same.run.currentTime !== null) same.run.currentTime = Math.min(Number(same.run.currentTime), FLOAT.ms * 0.18)
      same.began = now
      return
    }
    const mine = live.filter((f) => f.id === id)
    if (mine.length >= 2) drop(mine[0])
    const used = live.find((f) => f.id === id)?.lane
    const root = el('div', `ebeh-float ${amount > 0 ? 'gain' : 'spend'}`)
    root.style.setProperty('--c', host.colors[id])
    root.innerHTML = resourceIcon(id)
    const text = el('span', '')
    text.textContent = deltaText(amount)
    root.append(text)
    layer.append(root)
    const made = { id, amount, root, text, began: now, lane: used === 0 ? 1 : 0, loose: !at }
    const f: Float = { ...made, run: animate(made, pill, at) }
    f.run.onfinish = () => {
      if (f.amount > 0) host.touch(id)
      drop(f)
    }
    live.push(f)
    if (amount < 0) host.touch(id)
  }

  function say(words: string): void {
    why?.remove()
    const mine = (why = el('div', 'ebeh-why'))
    mine.textContent = words
    layer.append(mine)
    const pill = RESOURCE_IDS.map(host.place).find((r) => r !== null)
    if (!pill) return void mine.remove()
    const to = move(innerWidth / 2, pill.bottom + 8 + FLOAT.lane * 2)
    mine.animate([{ transform: to, opacity: 0 }, { transform: to, opacity: 1, offset: 0.1 }, { transform: to, opacity: 1, offset: 0.85 }, { transform: to, opacity: 0 }], { duration: FLOAT.whyMs, fill: 'both' }).onfinish = () => mine.remove()
  }

  return {
    show(cause, change, at = null) {
      // (several from one place stand one over the other)
      const ids = RESOURCE_IDS.filter((id) => change[id])
      ids.forEach((id, i) => float(id, change[id]!, at && { x: at.x, y: at.y + (i - (ids.length - 1) / 2) * (FLOAT.lane + 4) }))
      say(causeWords(cause))
    },
    clear() {
      for (const f of [...live]) drop(f)
      why?.remove()
    },
  }
}
