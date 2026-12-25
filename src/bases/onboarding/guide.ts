// The guide in a base: one hint at the top, a marker on the place to go, then the practice siege. It only watches: the
// host calls `update` every frame of walking and `used` when a prompt is used. What the steps are is in steps.ts.
import type { FactionId } from '../core/index.ts'
import type { InteractionPoint } from '../walker/index.ts'
import { placeMarker, type GuideCamera, type MarkerRoom, type MarkerSpot } from './marker.ts'
import { createPractice } from './practice-ui.ts'
import { GUIDE, currentStep, finishStep, nearestOf, newProgress, parts, readProgress, stepsFor, type Device, type GuideStep, type Progress, type StepId } from './steps.ts'
import { addStyles, isTouch, make, makeButton } from './styles.ts'

export interface BaseGuideProps {
  /** The same points the `BaseWalker` has: `guidePoints(layout)`. A place that is not among them is left out. */
  points: readonly InteractionPoint[]
  faction(): FactionId | null
  openFactionPicker(): void
  /** The practice siege covers the base (true) or is gone again: stop and start the walker's controls. */
  onPractice?: (open: boolean) => void
  reduceMotion?: () => boolean
  parent?: HTMLElement
}

export interface GuideView {
  /** where the walker stands, and the ground's height there */
  x: number
  z: number
  groundY?: number
  camera: GuideCamera
}

export interface BaseGuide {
  /** Every frame the player walks the base, after the camera is placed. Not while a building's screen is open. */
  update(dt: number, view: GuideView): void
  /** A place's prompt was used: the walker's `onInteract`. */
  used(zoneId: string): void
  /** The War Gate's Attack: opens the practice siege if it was never played or skipped, and says so. */
  practiceFirst(): boolean
  /** Off the page while the player is not in the base (a match). */
  show(on: boolean): void
  /** From the beginning again (Settings). */
  restart(): void
  /** Still guiding: not gone through, not skipped. */
  readonly active: boolean
  readonly step: StepId | null
  readonly practiceOpen: boolean
  destroy(): void
}

const PIN = '<svg viewBox="0 0 38 38" aria-hidden="true"><circle class="ebgd-ring" cx="19" cy="19" r="15" fill="none" stroke="#ffd76a" stroke-width="2.5"/><circle cx="19" cy="19" r="11" fill="#14110e" stroke="#ffd76a" stroke-width="2.5"/><path d="M19 11l6 9h-3.6v6h-4.8v-6H13z" fill="#ffd76a"/></svg>'

/** Kept here too, for a device that stores nothing. */
let kept: string | null = null

function load(): Progress {
  try {
    return readProgress(localStorage.getItem(GUIDE.key) ?? kept)
  } catch {
    return readProgress(kept)
  }
}

function save(p: Progress): void {
  kept = JSON.stringify(p)
  try {
    localStorage.setItem(GUIDE.key, kept)
  } catch {
    // no storage: it lasts until the page closes
  }
}

export function createBaseGuide(props: BaseGuideProps): BaseGuide {
  addStyles()
  const steps = stepsFor(props.points)
  let p = load()
  let on = true
  /** the step on the page; the tick of a finished one runs down in `okT`; `bye`: the last words are up */
  let shown: GuideStep | null = null
  let device: Device = 'keys'
  let okT = 0
  let bye = false
  let walked = 0
  let lastX = NaN
  let lastZ = NaN
  let w = 1
  let h = 1
  let far = -1
  const spot: MarkerSpot = { x: 0, y: 0, edge: false, turn: 0 }
  const room: MarkerRoom = { top: 110, side: 44, bottom: 96 }

  const root = make('div', 'ebgd-root')
  root.hidden = true
  const mark = make('div', 'ebgd-mark')
  const pin = make('div', 'ebgd-pin')
  pin.innerHTML = PIN
  const arrow = pin.querySelector('path') as SVGPathElement
  const farEl = make('div', 'ebgd-far')
  mark.append(pin, farEl)
  const hint = make('section', 'ebgd-hint')
  hint.setAttribute('aria-label', 'Base guide')
  const words = make('div', 'ebgd-words')
  words.setAttribute('aria-live', 'polite')
  const title = make('strong')
  const text = make('p')
  words.append(title, text)
  const does = make('div', 'ebgd-does')
  const main = makeButton('ebgd-main', '', act)
  const skip = makeButton('', 'Skip guide', quit)
  does.append(main, skip)
  hint.append(words, does)
  // a press on the hint is not a drag on the base, nor the click that catches the mouse
  for (const type of ['pointerdown', 'mousedown', 'click'] as const) does.addEventListener(type, (e) => e.stopPropagation())
  root.append(mark, hint)
  ;(props.parent ?? document.body).append(root)

  const practice = createPractice({
    parent: props.parent,
    reduceMotion: props.reduceMotion,
    onEnd() {
      complete('siege')
      props.onPractice?.(false)
    },
  })

  function openPractice(): void {
    practice.open(props.faction() ?? 'stone')
    props.onPractice?.(true)
  }

  function size(): void {
    w = root.clientWidth || window.innerWidth
    h = root.clientHeight || window.innerHeight
    // the marker keeps under the hint, however many lines that takes
    const under = hint.getBoundingClientRect().bottom
    if (under > 0) room.top = under + 26
  }

  function write(step: GuideStep): void {
    device = isTouch() ? 'touch' : 'keys'
    root.classList.toggle('ebgd-touch', device === 'touch')
    hint.classList.remove('ebgd-ok')
    title.replaceChildren(step.title, make('small', '', `${steps.indexOf(step) + 1}/${steps.length}`))
    text.replaceChildren(...parts(step.text[device]).map((q) => (q.key ? make('kbd', '', q.text) : q.text)))
    main.replaceChildren(step.id === 'faction' ? 'Choose' : 'Next', make('kbd', '', 'N'))
    main.hidden = false
    skip.hidden = false
    far = -1
  }

  function sayBye(): void {
    bye = true
    shown = null
    hint.classList.remove('ebgd-ok')
    title.textContent = 'You are ready'
    text.textContent = 'Train a squad, then attack or defend at the War Gate.'
    main.replaceChildren('Done', make('kbd', '', 'N'))
    main.hidden = false
    skip.hidden = true
  }

  /** A step was done, by playing it: the tick, then on. */
  function complete(id: StepId): void {
    if (!finishStep(steps, p, id, props.faction() !== null)) return
    save(p)
    if (p.over) return sayBye()
    if (shown?.id !== id) return
    okT = GUIDE.tick
    hint.classList.add('ebgd-ok')
    main.hidden = true
  }

  /** The hint's own button. */
  function act(): void {
    if (bye) {
      bye = false
      root.hidden = true
      return
    }
    if (!shown || okT > 0) return
    if (shown.id === 'faction') return props.openFactionPicker()
    // (passed without doing it: no tick)
    finishStep(steps, p, shown.id, props.faction() !== null)
    save(p)
    shown = null
    if (p.over) sayBye()
  }

  function quit(): void {
    p.over = true
    save(p)
    shown = null
    okT = 0
    root.hidden = true
  }

  function key(e: KeyboardEvent): void {
    if (root.hidden || practice.isOpen || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.code !== 'KeyN') return
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return
    for (const el of document.querySelectorAll('[aria-modal="true"]')) if (el.getClientRects().length > 0) return
    e.preventDefault()
    e.stopImmediatePropagation()
    act()
  }
  window.addEventListener('keydown', key, true)
  window.addEventListener('resize', size)

  function moveMark(view: GuideView): void {
    const zone = okT > 0 ? undefined : shown?.zone
    const to = zone ? nearestOf(props.points, zone, view.x, view.z) : null
    if (mark.hidden === !!to) mark.hidden = !to
    if (!to) return
    const d = Math.hypot(to.x - view.x, to.z - view.z)
    placeMarker(view.camera, to.x, (view.groundY ?? 0) + 2.6, to.z, w, h, room, spot)
    mark.style.transform = `translate3d(${Math.round(spot.x)}px,${Math.round(spot.y)}px,0)`
    // over its place it points down at it
    arrow.setAttribute('transform', `rotate(${spot.edge ? Math.round((spot.turn * 180) / Math.PI) : 180} 19 19)`)
    const m = Math.round(d)
    if (m !== far) {
      far = m
      farEl.textContent = `${m} m`
    }
    if (zone === 'marketplace' && d <= GUIDE.near) complete('marketplace')
  }

  return {
    update(dt, view) {
      if (!on || practice.isOpen || (p.over && !bye)) return
      const moved = Math.hypot(view.x - lastX, view.z - lastZ)
      if (moved < GUIDE.jump) walked += moved
      lastX = view.x
      lastZ = view.z
      if (okT > 0) okT -= dt
      else if (!bye) {
        const step = currentStep(steps, p, props.faction() !== null)
        if (step?.id === 'siege') {
          root.hidden = true
          shown = step
          return openPractice()
        }
        // (the picker's answer is in the save, not in the progress: nothing left means it was the last)
        if (!step) {
          p.over = true
          save(p)
          sayBye()
        } else if (step !== shown || device !== (isTouch() ? 'touch' : 'keys')) {
          if (step !== shown && step.id === 'walk') walked = 0
          shown = step
          write(step)
          root.hidden = false
          mark.classList.toggle('ebgd-still', props.reduceMotion?.() ?? false)
          size()
        }
        if (shown?.id === 'walk' && walked >= GUIDE.walk) complete('walk')
      }
      root.hidden = false
      moveMark(view)
    },
    used(zoneId) {
      const step = steps.find((s) => s.zone === zoneId)
      if (step) complete(step.id)
    },
    practiceFirst() {
      if (p.over || p.done.includes('siege')) return false
      root.hidden = true
      if (!practice.isOpen) openPractice()
      return true
    },
    show(v) {
      on = v
      if (!v) {
        root.hidden = true
        if (practice.isOpen) {
          practice.close()
          props.onPractice?.(false)
        }
      }
    },
    restart() {
      p = newProgress()
      save(p)
      shown = null
      bye = false
      okT = walked = 0
    },
    get active() { return !p.over },
    get step() { return currentStep(steps, p, props.faction() !== null)?.id ?? null },
    get practiceOpen() { return practice.isOpen },
    destroy() {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', size)
      practice.destroy()
      root.remove()
    },
  }
}
