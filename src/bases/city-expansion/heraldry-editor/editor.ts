// One city's heraldry while the game runs: the design, its undo steps and storage, and the live materials. Every change is
// painted in a worker and shows on everything that wears the materials.
import { clamp, type FactionId } from '../../core/index.ts'
import {
  colorGap, defaultHeraldry, districtHeraldry, isMetal, normalizeHeraldry, sameHeraldry, type HeraldryDesign,
} from './heraldry.ts'
import { HeraldryPainter, pictureSize, type HeraldryPixels } from './paint.ts'
import { joinPaintPool, type PaintSeat } from './paint-pool.ts'
import { HERALDRY_KINDS, type HeraldryKind } from './shapes.ts'
import { HeraldrySkin } from './skin.ts'
import { loadHeraldry, saveHeraldry, type HeraldryStorage } from './store.ts'
import { TEXTURE_WIDTH, type HeraldryQuality } from './textures.ts'

export interface HeraldryEditorOptions {
  faction: FactionId
  /** The city's seed: what its first design is made from. */
  seed?: number
  /** Which city's design this is, for storage. */
  city?: string
  /** 0 is the city itself; its districts wear the same emblem and dyes on differently cut and divided cloth. */
  district?: number
  quality?: HeraldryQuality
  /** localStorage by default. */
  storage?: HeraldryStorage
  /** False paints on the page's own thread, one picture an `update`. */
  worker?: boolean
}

const UNDO_STEPS = 40
const IRON = 0x86837e

export class HeraldryEditor {
  readonly faction: FactionId
  readonly city: string
  /** The city's materials. Use them on any mesh, or `createHeraldryProps`. */
  readonly skin: HeraldrySkin
  private readonly options: HeraldryEditorOptions
  private current: HeraldryDesign
  private saved: HeraldryDesign
  private past: HeraldryDesign[] = []
  private future: HeraldryDesign[] = []
  /** The last change's name, so a dragged slider is one undo step. */
  private lastTag = ''
  private readonly listeners = new Set<(design: HeraldryDesign) => void>()
  private readonly skins = new Set<HeraldrySkin>()
  private readonly pixels: Record<HeraldryKind, HeraldryPixels>
  private readonly painters = new Map<HeraldryKind, HeraldryPainter>()
  private seat: PaintSeat | null = null
  private stamp = 1
  /** Per kind: the design number on show, and the one being painted (0: none). */
  private readonly shown: Record<HeraldryKind, number> = { banner: 0, flag: 0, shield: 0 }
  private readonly busy: Record<HeraldryKind, number> = { banner: 0, flag: 0, shield: 0 }
  private clock = 0
  private gone = false
  private unfollow: (() => void) | null = null

  constructor(options: HeraldryEditorOptions) {
    this.options = options
    this.faction = options.faction
    this.city = options.city ?? 'home'
    const seed = (options.seed ?? 1) >>> 0
    this.current = this.saved = loadHeraldry(this.city, this.faction, options.storage) ?? defaultHeraldry(this.faction, seed)

    const width = TEXTURE_WIDTH[options.quality ?? 'medium']
    const blank = (kind: HeraldryKind): HeraldryPixels => {
      const size = pictureSize(kind, width[kind])
      const n = size.width * size.height * 4
      const p = { ...size, color: new Uint8Array(n), normal: new Uint8Array(n), orm: new Uint8Array(n) }
      // until the first painting is done: plain cloth in the field's colour
      const { field } = this.worn
      const fill = (to: Uint8Array<ArrayBuffer>, ...rgb: number[]): void => { new Uint32Array(to.buffer).fill(new Uint32Array(Uint8Array.of(...rgb, 255).buffer)[0]) }
      fill(p.color, field >> 16, (field >> 8) & 255, field & 255)
      fill(p.normal, 128, 128, 255)
      fill(p.orm, 255, 230, 0)
      return p
    }
    this.pixels = { banner: blank('banner'), flag: blank('flag'), shield: blank('shield') }
    this.skin = this.createSkin()
    if (options.worker !== false) {
      this.seat = joinPaintPool(() => {
        // it could not be loaded: from here on `update` paints
        this.seat = null
        for (const k of HERALDRY_KINDS) this.busy[k] = 0
      })
    }
    this.paint()
  }

  /** The city's design. A copy: change it with `set`. */
  get design(): HeraldryDesign { return { ...this.current } }
  /** What this district really wears. */
  get worn(): HeraldryDesign { return districtHeraldry(this.current, this.options.district ?? 0) }
  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }
  /** Has it changed since it was last saved? */
  get dirty(): boolean { return !sameHeraldry(this.current, this.saved) }
  /** Is everything on show up to date? */
  get settled(): boolean { return HERALDRY_KINDS.every((k) => this.shown[k] === this.stamp) }

  /** Changes part of the design. Calls in a row with the same `tag` (a slider being dragged) undo as one. */
  set(patch: Partial<HeraldryDesign>, tag = ''): void {
    const next = normalizeHeraldry({ ...this.current, ...patch, faction: this.faction }, this.faction, this.current.seed)
    if (sameHeraldry(next, this.current)) return
    if (!tag || tag !== this.lastTag) this.past = [...this.past, this.current].slice(-UNDO_STEPS)
    this.lastTag = tag
    this.future = []
    this.show(next)
  }

  undo(): void {
    const back = this.past.pop()
    if (!back) return
    this.future.push(this.current)
    this.lastTag = ''
    this.show(back)
  }

  redo(): void {
    const next = this.future.pop()
    if (!next) return
    this.past.push(this.current)
    this.lastTag = ''
    this.show(next)
  }

  /** Another design in the faction's own style. */
  shuffle(seed = Math.floor(Math.random() * 4294967296)): void {
    this.set(defaultHeraldry(this.faction, seed))
  }

  /** Back to the design last saved, as one more step that can be undone. */
  revert(): void {
    this.set(this.saved)
  }

  /** Keeps the design on this device. False if it could not be stored; the city wears it until the page closes. */
  save(): boolean {
    this.saved = this.current
    this.lastTag = ''
    return saveHeraldry(this.city, this.current, this.options.storage)
  }

  /** Hears every change until the returned function is called. */
  onChange(listener: (design: HeraldryDesign) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** An editor for one of this city's districts: it follows this one's design, saved or not. Whoever asks for it disposes of it. */
  createDistrict(district: number, quality = this.options.quality): HeraldryEditor {
    const child = new HeraldryEditor({ ...this.options, district, quality })
    child.follow(this.current)
    child.unfollow = this.onChange((d) => child.follow(d))
    return child
  }

  private follow(design: HeraldryDesign): void {
    this.saved = design
    if (!sameHeraldry(design, this.current)) this.show(design)
  }

  /** Another set of materials over the same pictures, for a second renderer. Whoever asks for it disposes of it. */
  createSkin(): HeraldrySkin {
    const skin = new HeraldrySkin(this.pixels)
    skin.setMetal(this.metalColor())
    this.skins.add(skin)
    const { dispose } = skin
    skin.dispose = () => {
      this.skins.delete(skin)
      dispose.call(skin)
    }
    return skin
  }

  /** Once a frame: the cloth moves in the wind (0 still, 1 a breeze, 1.5 a storm); without a worker, one picture is painted. */
  update(dt: number, wind = 1): void {
    if (this.gone) return
    this.clock += clamp(dt, 0, 0.1)
    this.skin.setWind(this.clock, wind)
    this.work()
  }

  /** Without a worker, paints one picture that is out of date. `update` calls it; the editor's screen does while the game is held. */
  work(): void {
    if (!this.seat && !this.gone) this.paintNext()
  }

  /** Paints whatever is out of date now, on this thread. */
  flush(): void {
    while (!this.gone && this.paintNext()) { /* the next kind */ }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.unfollow?.()
    this.seat?.leave()
    this.seat = null
    this.listeners.clear()
    this.painters.clear()
    for (const s of [...this.skins]) s.dispose()
  }

  private show(design: HeraldryDesign): void {
    if (this.gone) return
    this.current = design
    this.stamp++
    for (const s of this.skins) s.setMetal(this.metalColor())
    this.paint()
    for (const l of [...this.listeners]) l(this.design)
  }

  /** Fittings follow a metal trim, unless it is so like dark iron that they would be lost. */
  private metalColor(): number {
    const { trim } = this.current
    return isMetal(trim) && colorGap(trim, 0x000000) > 40 ? trim : IRON
  }

  /** One job at a time per kind: while a slider is dragged the pictures between are skipped, not queued. */
  private paint(): void {
    for (const kind of HERALDRY_KINDS) {
      if (!this.seat || this.busy[kind] || this.shown[kind] === this.stamp) continue
      const stamp = (this.busy[kind] = this.stamp)
      const p = this.pixels[kind]
      this.seat.send({ kind, width: p.width, design: this.worn }, ({ color, normal, orm }) => {
        this.busy[kind] = 0
        // `flush` may have been quicker
        if (stamp > this.shown[kind]) {
          p.color.set(color)
          p.normal.set(normal)
          p.orm.set(orm)
          this.done(kind, stamp)
        }
        this.paint()
      })
    }
  }

  private paintNext(): boolean {
    const kind = HERALDRY_KINDS.find((k) => this.shown[k] !== this.stamp)
    if (!kind) return false
    let painter = this.painters.get(kind)
    if (!painter) this.painters.set(kind, (painter = new HeraldryPainter(kind, this.pixels[kind].width)))
    const from = painter.paint(this.worn)
    const to = this.pixels[kind]
    to.color.set(from.color)
    to.normal.set(from.normal)
    to.orm.set(from.orm)
    this.done(kind, this.stamp)
    return true
  }

  private done(kind: HeraldryKind, stamp: number): void {
    this.shown[kind] = stamp
    for (const s of this.skins) s.refresh(kind)
  }
}
