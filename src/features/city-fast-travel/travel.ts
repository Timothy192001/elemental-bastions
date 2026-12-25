// Fast travel in one walk through the city. The city hands out neither its navigation nor its walker, so both are met where
// they are stepped, on their prototypes, and only that one pair is changed; for anybody else everything only passes on.
import type * as THREE from 'three'
import { CityNavigation } from '../../bases/city-expansion/city-navigation/index.ts'
import { mapRange } from '../../bases/city-expansion/city-minimap-waypoints/rules.ts'
import { FACTION_COLORS } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, Interactions, WALKER, noInput, type InteractionPoint, type WalkerInput } from '../../bases/walker/index.ts'
import { BUTTON } from '../../game/gamepad.ts'
import { Sheet, Veil, openButton, rampartsPin } from './page.ts'
import { Fade, WALL, farTo, offWall, pinAt, pinHit, rails, stopsOf, type Stop } from './rules.ts'
import { TravelSigns } from './signs.ts'

export interface TravelHost {
  /** the walkable city is on the screen */
  here(): boolean
  reduceMotion(): boolean
  /** Stands the city's walker somewhere (the hook `cityWarp`). */
  warp(x: number, z: number, yaw: number): void
  /** The signs on the city's minimap, px from its middle. */
  signs(): readonly { x: number; y: number }[]
}

export const POST_ZONE = 'ramparts-post'
export const LABEL = 'Quick Travel'
const READ = 'Read Signpost'
/** (it reaches further than others, and one arrives within it: it is the way down) */
const UP_POINT: InteractionPoint = { zoneId: POST_ZONE, label: LABEL, x: WALL.post.x, z: WALL.z, range: 5 }
const isPost = (zone: string | undefined): boolean => !!zone && (zone === POST_ZONE || /^signpost-\d+$/.test(zone))
/** Pictures of the pin a second. */
const PIN_RATE = 15
const DISC = '.ebcx-disc'

/** The Giant City's walls are higher than the outpost's. Its views are groups in the scene by these names. */
const wallTop = (scene: THREE.Object3D | null): number => (scene?.children.some((o) => o.name === 'city' && o.visible) ? WALL.high : WALL.low)

export class CityTravel {
  private readonly host: TravelHost
  private readonly undo: (() => void)[] = []
  private nav: CityNavigation | null = null
  private walker: BaseWalker | null = null
  /** the walker's points as the city and other features gave them */
  private given: readonly InteractionPoint[] = []
  private signs: TravelSigns | null = null
  private version = -1
  private button: HTMLButtonElement | null = null
  private pin: HTMLElement | null = null
  private pinned = { x: 0, y: 0 }
  private pinKey = ''
  private since = 0
  private sheet: Sheet | null = null
  private pad = 0
  private fade: Fade | null = null
  private veil: Veil | null = null
  /** on the wall walk: how high it is, where one was last, and the ground the walker knew before */
  private up: { height: number; x: number; z: number; ground: BaseWalker['groundAt'] } | null = null
  /** a click on the minimap is being answered */
  private tapping = false

  constructor(host: TravelHost) {
    this.host = host
    const me = this
    const n = CityNavigation.prototype
    this.wrap(n, 'update', (was) => function (this: CityNavigation, dt: number) {
      was.call(this, dt)
      if (me.host.here()) me.nav = this
    })
    this.wrap(n, 'dispose', (was) => function (this: CityNavigation) {
      if (this === me.nav) me.leave()
      was.call(this)
    })
    // a tap on a sign of the minimap asks for a waypoint on its place: go there instead
    this.wrap(n, 'setWaypoint', (was) => function (this: CityNavigation, to) {
      if (me.tapping && this === me.nav) {
        const id = typeof to === 'string' ? to : to === null ? this.waypoint?.placeId : null
        const stop = id ? me.stops.find((s) => s.place === id) : undefined
        if (stop && me.go(stop)) return false
      }
      return was.call(this, to)
    })
    // "Travel" on the city's own map, through the same dark
    this.wrap(n, 'travel', (was) => function (this: CityNavigation, placeId?: string) {
      const to = placeId === undefined ? this.waypoint : this.places.find((p) => p.id === placeId)
      if (this !== me.nav || !to || !me.host.here()) return was.call(this, placeId)
      return me.through(to.name, () => {
        me.comeDown()
        was.call(this, placeId)
      })
    })
    const w = BaseWalker.prototype
    this.wrap(w, 'update', (was) => function (this: BaseWalker, dt: number, input: WalkerInput) {
      if (me.host.here()) me.meet(this)
      const mine = this === me.walker
      was.call(this, dt, mine && (me.sheet || me.fade?.phase === 'black') ? noInput() : input)
      if (mine && me.up) {
        me.up.x = this.state.x
        me.up.z = this.state.z
      }
    })
    this.wrap(w, 'setColliders', (was) => function (this: BaseWalker, list) {
      was.call(this, this === me.walker && me.stays(this) ? rails(WALKER.radius) : list)
    })
    const i = Interactions.prototype
    this.wrap(i, 'setPoints', (was) => function (this: Interactions, list) {
      was.call(this, me.walker?.interactions === this ? me.offered(list) : list)
    })
    this.wrap(i, 'tap', (was) => function (this: Interactions) {
      if (me.walker?.interactions !== this || !isPost(this.prompt?.zoneId)) return was.call(this)
      me.open()
      return true
    })
    this.wrap(BaseHero.prototype, 'update', (was) => function (this: BaseHero, dt: number, level?: number) {
      const { up } = me
      // (the city has just told the boots of the street far below)
      if (up && me.nav && this.root.parent === me.nav.group.parent) this.state.groundAt = () => up.height
      was.call(this, dt, level)
    })
    addEventListener('keydown', this.key, true)
    addEventListener('click', this.click, true)
    this.undo.push(() => removeEventListener('keydown', this.key, true), () => removeEventListener('click', this.click, true))
  }

  private wrap<T extends object, K extends keyof T>(proto: T, name: K, by: (was: T[K]) => T[K]): void {
    const was = proto[name]
    const mine = by(was)
    proto[name] = mine
    // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
    this.undo.push(() => {
      if (proto[name] === mine) proto[name] = was
    })
  }

  get stops(): Stop[] {
    return this.nav ? stopsOf(this.nav.places) : []
  }

  private get root(): HTMLElement | null {
    return this.button?.closest<HTMLElement>('.ebct-root') ?? null
  }

  // ---------- the walker ----------

  private meet(w: BaseWalker): void {
    if (w === this.walker) return
    this.part()
    this.walker = w
    this.given = []
    w.interactions.setPoints(w.interactions['points'])
  }

  private part(): void {
    const { walker } = this
    if (!walker) return
    this.comeDown()
    this.walker = null
    walker.interactions.setPoints(this.given)
  }

  /** What this walker is offered out of what it was given: a signpost travels, and up on the wall there is only the post. */
  private offered(list: readonly InteractionPoint[]): InteractionPoint[] {
    // (another feature may hand back what we made of it, with its own added)
    const theirs = list.filter((p) => p.zoneId !== POST_ZONE).map((p) => (p.label === LABEL ? { ...p, label: READ } : p))
    this.given = theirs.length === list.length ? theirs : [...this.given.filter((p) => !theirs.some((q) => q.zoneId === p.zoneId)), ...theirs]
    return this.up ? [UP_POINT] : this.given.map((p) => (isPost(p.zoneId) ? { ...p, label: LABEL } : p))
  }

  /** The city lays its walls out anew: still up there? A small push is undone, for its solids are those of the street. */
  private stays(w: BaseWalker): boolean {
    const { up } = this
    if (!up) return false
    if (offWall(w.state) > WALL.gone) {
      this.comeDown()
      return false
    }
    w.state.x = up.x
    w.state.z = up.z
    up.height = wallTop(this.nav?.group.parent ?? null)
    this.signs?.up(up.height)
    return true
  }

  private climb(): void {
    const { walker } = this
    if (!walker) return
    const height = wallTop(this.nav?.group.parent ?? null)
    if (!this.up) {
      const up = (this.up = { height, x: WALL.x, z: WALL.z, ground: walker['groundAt'] })
      Object.assign(walker, { groundAt: () => up.height })
    }
    Object.assign(this.up, { height, x: WALL.x, z: WALL.z })
    Object.assign(walker.state, { x: WALL.x, z: WALL.z, yaw: 0 })
    walker.orbit.yaw = 0
    walker.setColliders([])
    walker.interactions.setPoints(this.given)
    this.signs?.up(height)
  }

  /** Off the wall walk; whoever calls it puts the walker somewhere. */
  private comeDown(): void {
    const { up, walker } = this
    if (!up || !walker) return
    this.up = null
    Object.assign(walker, { groundAt: up.ground })
    walker.interactions.setPoints(this.given)
    this.signs?.up(null)
  }

  // ---------- going ----------

  /** To a stop, through the dark. False: one stands there already, or it is not possible now. */
  go(stop: Stop): boolean {
    const { walker } = this
    if (!walker || farTo(stop, walker.state, !!this.up) === null) return false
    return this.through(stop.name, () => {
      if (!stop.place) return this.climb()
      this.comeDown()
      this.host.warp(stop.x, stop.z, stop.yaw)
    })
  }

  private through(name: string, move: () => void): boolean {
    const { root, nav } = this
    if (this.fade || !root || !nav || !this.host.here() || root.matches('.ebct-defend,.ebct-manning')) return false
    this.close()
    // (a run that was on its way has nowhere to be now)
    nav.walk(false)
    const calm = this.host.reduceMotion()
    this.fade = new Fade(() => {
      // (up on the walls for a raid meanwhile: leave everybody where they are)
      if (this.nav !== nav || root.matches('.ebct-defend,.ebct-manning')) return
      move()
      // (the camera is there already, not still drifting back from the last place's walls)
      const orbit = this.walker?.orbit
      if (orbit) Object.assign(orbit, { reach: orbit.dist, leftYaw: 0, leftPitch: 0 })
    }, calm)
    this.veil = new Veil(root, name, this.fade.times)
    return true
  }

  open(): void {
    const { root, walker } = this
    if (this.sheet || this.fade || !root || !walker || !this.host.here()) return
    if (document.pointerLockElement) document.exitPointerLock()
    this.nav?.walk(false)
    this.pad = ~0 // (the press that opened it is not one on the list)
    this.sheet = new Sheet(root, {
      stops: this.stops.map((stop) => ({ stop, far: farTo(stop, walker.state, !!this.up) })),
      go: (stop) => void this.go(stop),
      map: () => {
        this.close()
        this.nav?.openMap()
      },
      close: () => this.close(),
    })
  }

  close(): void {
    const { sheet } = this
    if (!sheet) return
    this.sheet = null
    sheet.dispose()
    this.root?.querySelector('canvas')?.focus({ preventScroll: true })
  }

  private readonly key = (e: KeyboardEvent): void => this.sheet?.key(e)

  /** A click on the minimap, before the minimap hears of it. */
  private readonly click = (e: MouseEvent): void => {
    this.tapping = false
    const disc = e.target instanceof Element ? e.target.closest(DISC) : null
    // (Enter on the focused map opens the whole one)
    if (!disc || e.detail === 0 || !this.nav || !this.host.here()) return
    const r = disc.getBoundingClientRect()
    const others = this.host.signs()
    if (this.pin?.isConnected && !this.up && pinHit(this.pinned, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, others)) {
      const stop = this.stops.find((s) => !s.place)
      if (stop) this.go(stop)
      e.stopPropagation()
      return
    }
    this.tapping = true
    // (a microtask would run before the map's own listener does)
    setTimeout(() => { this.tapping = false }, 0)
  }

  // ---------- once a frame ----------

  update(dt: number): void {
    const { nav } = this
    if (!nav) return
    if (this.fade?.step(dt)) {
      const { phase } = this.fade
      this.veil?.show(phase)
      if (phase === 'over') this.fade = this.veil = null
    }
    this.dress(nav)
    this.signs?.update(dt, this.host.reduceMotion())
    if (this.sheet) this.readPad(this.sheet)
    if ((this.since += dt) >= 1 / PIN_RATE) {
      this.since = 0
      this.drawPin(nav)
    }
  }

  private dress(nav: CityNavigation): void {
    const layer = nav.hud?.root
    if (layer && this.button?.parentElement !== layer) {
      this.button?.remove()
      layer.append((this.button = openButton(() => this.open())))
    }
    if (!this.signs) {
      this.signs = new TravelSigns(FACTION_COLORS[nav.navigator.faction].accent)
      nav.group.add(this.signs.group)
    }
    if (this.version === nav.navigator.version) return
    this.version = nav.navigator.version
    this.signs.place(nav.navigator.posts)
  }

  /** The Ramparts' sign, kept off the signs the map draws itself. */
  private drawPin(nav: CityNavigation): void {
    const disc = nav.hud?.root.querySelector<HTMLElement>(DISC)
    if (!disc) return this.pin?.remove()
    this.pin ??= rampartsPin()
    if (this.pin.parentElement !== disc) {
      disc.append(this.pin)
      disc.setAttribute('aria-label', 'City minimap: tap a sign to travel there, or the ground to set your waypoint')
      this.pinKey = ''
    }
    // (up there one stands on it)
    this.pin.hidden = !!this.up
    const { pose } = nav.navigator
    const size = disc.clientWidth
    const key = `${pose.x.toFixed(1)},${pose.z.toFixed(1)},${pose.camYaw.toFixed(2)},${size}`
    if (!size || key === this.pinKey) return
    this.pinKey = key
    this.pinned = pinAt(pose, pose.camYaw, mapRange(nav.navigator.map.half), size / 2, this.host.signs())
    this.pin.style.transform = `translate(${this.pinned.x.toFixed(1)}px,${this.pinned.y.toFixed(1)}px)`
  }

  private readPad(sheet: Sheet): void {
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')
    if (!pad) return
    let now = 0
    for (let i = 0; i < pad.buttons.length; i++) if (pad.buttons[i].pressed) now |= 1 << i
    const down = now & ~this.pad
    this.pad = now
    const hit = (b: number): boolean => (down & (1 << b)) !== 0
    if (hit(BUTTON.b)) this.close()
    else if (hit(BUTTON.a)) sheet.act()
    else if (hit(BUTTON.right) || hit(BUTTON.down)) sheet.step(1)
    else if (hit(BUTTON.left) || hit(BUTTON.up)) sheet.step(-1)
  }

  info() {
    return { up: this.up?.height ?? null, open: !!this.sheet, fading: this.fade?.phase ?? null, pin: this.pinned, stops: this.stops }
  }

  /** The walk is over, or something lies over the city: nothing of ours stays on the page. */
  leave(): void {
    this.sheet?.dispose()
    this.veil?.dispose()
    this.sheet = this.fade = this.veil = null
    this.part()
    this.signs?.dispose()
    this.button?.remove()
    this.pin?.remove()
    this.nav = this.signs = this.button = this.pin = null
    this.version = -1
  }

  dispose(): void {
    this.leave()
    for (const off of this.undo.reverse()) off()
  }
}
