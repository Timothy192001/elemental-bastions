// Photo mode while it is open. The free camera, the hands on it, the cleared page and the saved file are the photo tour's
// (`city-expansion/base-photo-tour`); this lends it a camera of its own to move, puts the filters in its bar, and keeps the
// keys from everybody else.
import * as THREE from 'three'
import { createPhotoTour, type PhotoTour } from '../../bases/city-expansion/base-photo-tour/index.ts'
import { getSettings } from '../../game/settings.ts'
import { Film } from './film.ts'
import { LOOKS, lookFilter, lookOf, lookSheet, nextLook, type LookId } from './looks.ts'
import type { PhotoScene } from './scenes.ts'

type Keys = (e: KeyboardEvent) => void

/** Runs `open` and gives back the key listeners it puts on the window. They stay there; but the city's own was there first,
 *  and Escape would leave the city, so the keys are handed to them from a listener that comes before it. */
function listenersOf(open: () => void): Keys[] {
  const own = Object.getOwnPropertyDescriptor(window, 'addEventListener')
  const add = window.addEventListener
  const found: Keys[] = []
  window.addEventListener = ((type: string, l: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions): void => {
    if (type === 'keydown' && typeof l === 'function') found.push(l as unknown as Keys)
    add.call(window, type, l as EventListener, o)
  }) as typeof window.addEventListener
  try {
    open()
  } finally {
    if (own) Object.defineProperty(window, 'addEventListener', own)
    else delete (window as Partial<Window>).addEventListener
  }
  return found
}

export class PhotoSession {
  look: LookId
  private readonly scene: PhotoScene
  private readonly film: Film
  private readonly tour: PhotoTour
  private readonly camera: THREE.PerspectiveCamera
  private readonly keys: Keys[]
  private readonly filterWas: string
  private sheet: HTMLElement | null = null
  private readonly chips = new Map<LookId, HTMLButtonElement>()
  private open = true

  /** `closed`: it is over, whoever ended it. */
  constructor(scene: PhotoScene, look: LookId, closed: () => void) {
    this.scene = scene
    this.look = look
    const { canvas } = scene
    this.filterWas = canvas.style.filter
    this.camera = new THREE.PerspectiveCamera(66, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 900)
    scene.start(this.camera)
    this.camera.updateMatrixWorld()
    this.film = new Film(canvas)
    this.tour = createPhotoTour({
      camera: this.camera,
      canvas: this.film.canvas,
      keep: [canvas],
      render: () => {
        this.scene.look(this.camera)
        this.film.expose(() => this.scene.draw(), lookOf(this.look))
      },
      site: () => scene.site,
      reduceMotion: () => getSettings().reduceMotion,
      onExit: () => {
        this.open = false
        canvas.style.filter = this.filterWas
        this.film.dispose()
        scene.leave()
        closed()
      },
    })
    // No tour here (its way through a city knows nothing of what players build): its key and button step the filters.
    this.tour.playTour = () => this.wear(nextLook(this.look))
    this.keys = listenersOf(() => this.tour.enter())
    try {
      this.dress()
      this.wear(look)
    } catch (e) {
      this.tour.dispose() // (nobody would be left to close it)
      throw e
    }
  }

  /** The filters, in the photo bar. */
  private dress(): void {
    const root = document.querySelector<HTMLElement>('.ebpt-root')
    const bar = root?.querySelector('.ebpt-bar')
    if (!root || !bar) throw new Error('photo mode: the photo bar is not there')
    root.classList.add('ebsn-on')
    bar.querySelector('.ebpt-btn:not(.ebpt-main)')?.remove() // "Play tour", the first
    const save = bar.querySelector('.ebpt-main')
    if (save) save.textContent = 'Save image'
    this.sheet = document.createElement('div')
    this.sheet.className = 'ebsn-sheet'
    root.prepend(this.sheet)
    const row = document.createElement('div')
    row.className = 'ebsn-looks'
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', 'Filter')
    for (const l of LOOKS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = l.label
      b.title = `${l.label} filter (T for the next)`
      b.style.setProperty('--dot', l.color)
      b.addEventListener('click', () => this.wear(l.id))
      this.chips.set(l.id, b)
      row.append(b)
    }
    bar.prepend(row)
  }

  wear(id: LookId): void {
    this.look = id
    const l = lookOf(id)
    this.scene.canvas.style.filter = lookFilter(l) || this.filterWas
    if (this.sheet) this.sheet.style.background = lookSheet(l)
    for (const [k, b] of this.chips) b.setAttribute('aria-pressed', String(k === id))
  }

  /** Before the frame is drawn. */
  update(dt: number): void {
    if (!this.scene.here()) return this.close()
    this.film.fit()
    this.tour.update(dt)
    if (this.open) this.scene.look(this.camera)
  }

  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    for (const k of this.keys) k(e)
  }

  snapshot(): ReturnType<PhotoTour['snapshot']> {
    return this.tour.snapshot()
  }

  close(): void {
    this.tour.dispose()
  }

  /** For checks. */
  info() {
    const { x, y, z } = this.camera.position
    return { look: this.look, at: [x, y, z] as const, size: [this.film.canvas.width, this.film.canvas.height] as const, blocks: this.scene.site.blocks.length }
  }
}
