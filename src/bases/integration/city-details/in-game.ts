// "Walk your city" in the running game: the overlay, its own renderer, the hero, the hands and the doors to the base's
// screens. `game.ts` calls `city.init` once, `city.update` each frame and `city.close` when a match starts; while it is
// open the game draws nothing, for the device has one picture to make.
import * as THREE from 'three'
import type { AudioBus } from '../../../game/audio.ts'
import { baseLoad } from '../../../game/loading-screen.ts'
import type { MotionStage } from '../../../game/motion-stage.ts'
import { Plumes } from '../../../game/plume-visuals.ts'
import { plumes, setPlumes } from '../../../game/plumes.ts'
import type { Cue } from '../../../game/element-sfx.ts'
import { getSettings } from '../../../game/settings.ts'
import { steadyRenderer } from '../../../game/steady-renderer.ts'
import type { SiegeCue } from '../../../game/siege-sfx.ts'
import { createCityAudio, type CityAudioEngine } from '../../city-expansion/city-audio/index.ts'
import { createCityNavigation, type CityNavigation } from '../../city-expansion/city-navigation/index.ts'
import { TIMES_OF_DAY, type TimeOfDay } from '../../city-details/lighting-atmosphere/index.ts'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { openFactionPicker } from '../../factions/choice.ts'
import { loadBasesSave } from '../../factions/save/index.ts'
import { createBaseHero, gaugePosture, type BaseHero, type Posture } from '../../hero/index.ts'
import { buildingOf } from '../../hub/index.ts'
import { guidePoints } from '../../onboarding/index.ts'
import { BaseWalker, WALKER, WalkerControls, WalkerPrompt, placeWalker, type BaseCollider, type WalkerInput } from '../../walker/index.ts'
import { CityStand } from '../city-defense/index.ts'
import { stage2 } from '../stage2/index.ts'
import { spawn } from './construction.ts'
import { BuildHud } from './build-hud.ts'
import { CityWorld } from './city.ts'
import { mapOf, soundPlaces, zoneAt } from './map.ts'
import { CITY_QUALITY, CITY_SEED, type CityQuality } from './plan.ts'
import { addCityStyles } from './styles.ts'

export interface CityHost {
  stage: MotionStage
  reduceMotion(): boolean
  /** at the main menu, with nothing starting */
  idle(): boolean
  /** the game's sounds, for the raid on the walls */
  audio?: Pick<AudioBus, 'siege' | 'element' | 'event' | 'bark'>
  /** The game's Ambience bus, once there is sound at all: the sliders and mute hold in the city too. */
  ambience?(): AudioNode | null
  /** Stage 4 comes along on the walk (its guide for new players, its buttons). */
  walk?: CityCompanion
}

export interface CityCompanion {
  /** The gates are open. `root`: the city's own layer on the page. */
  begin(root: HTMLElement, points: () => ReturnType<typeof guidePoints>): void
  /** Every walked frame, seconds. */
  step(dt: number, at: { x: number; z: number; groundY: number; camera: THREE.Camera }): void
  used(zone: string): void
  end(): void
}

const TIME_NAMES: Readonly<Record<TimeOfDay, string>> = { dawn: 'Dawn', midday: 'Midday', goldenHour: 'Golden hour', twilight: 'Twilight', night: 'Night' }
/** Frames slower than this for a while (ms) take pixels away, never under `least` a CSS pixel. */
const PACE = { slow: 25, for: 1.5, step: 0.85, least: 0.7 } as const

const phone = (): boolean => matchMedia('(pointer: coarse)').matches

export function pickQuality(): CityQuality {
  const q = getSettings().quality
  if (phone()) return q === 'high' ? 'medium' : 'low'
  return q === 'auto' ? 'medium' : q
}

let host: CityHost | null = null
let open: Walk | null = null

/** One visit, from the veil to the last freed texture. */
class Walk {
  readonly faction: FactionId
  readonly world: CityWorld
  readonly root = document.createElement('div')
  ready = false
  failed = ''
  /** a camera of the test hook's own */
  pin: { from: readonly [number, number, number]; to: readonly [number, number, number] } | null = null
  /** the test hook draws the frames itself */
  held = false
  time: TimeOfDay
  walker: BaseWalker | null = null
  readonly renderer: THREE.WebGLRenderer
  private readonly camera = new THREE.PerspectiveCamera(66, 1, 0.1, 900)
  private readonly controls: WalkerControls
  private readonly prompt: WalkerPrompt
  private readonly menu = document.getElementById('menu')
  private readonly menuWas: boolean
  private readonly focusWas = document.activeElement
  private hero: BaseHero | null = null
  private ratio: number
  private slow = 0
  private walked = 0
  private builder?: BuildHud
  /** the raid, while the walls are defended */
  stand: CityStand | null = null
  private manning = false
  private cards: Plumes | null = null
  private readonly cardsWere = plumes()
  private nav?: CityNavigation
  private sound?: CityAudioEngine
  /** where the pointer last went down: a drag that looks about is no tap */
  private readonly pressed = { x: 0, y: 0 }
  private busy = false
  private padStart = false
  private gone = false
  private stopLoading?: () => void

  constructor(faction: FactionId, time: TimeOfDay, quality: CityQuality) {
    this.faction = faction
    this.time = time
    this.world = new CityWorld({ faction, seed: CITY_SEED, quality, time, calm: host?.reduceMotion() ? 1 : 0 })
    addCityStyles()
    const { root } = this
    root.className = 'ebct-root'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', `Your city: ${this.world.plan.name}`)
    root.style.setProperty('--c', `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`)
    root.innerHTML = `<canvas tabindex="-1"></canvas>
      <div class="ebct-top"><button type="button" data-do="leave">‹ Leave</button><h2></h2>
        <div class="ebct-views" role="group" aria-label="Base view">
          <button data-do="outpost" aria-pressed="true">Military Outpost</button>
          <button data-do="city" aria-pressed="false">Giant City</button>
          <button data-do="defend" aria-pressed="false">Defend</button>
        </div>
        <button data-do="build" aria-pressed="false">Build</button>
        <button type="button" data-do="time" aria-label="Time of day"></button><button type="button" data-do="base">Base menu</button></div>
      <p class="ebct-hint">${phone() ? 'Left thumb walks, right thumb looks. Walk up to a building to go in.' : 'W A S D to walk, Shift to run, drag to look. E at a building to go in, M for the map.'}</p>
      <div class="ebct-veil ebl"></div>`
    root.querySelector('h2')!.textContent = this.world.plan.name
    const canvas = root.querySelector('canvas')!
    // (throws where there is no picture to be had: nothing is on the page yet)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    steadyRenderer(this.renderer)
    const q = CITY_QUALITY[quality]
    this.ratio = Math.min(devicePixelRatio || 1, q.pixels)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.shadowMap.enabled = q.shadows
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    canvas.addEventListener('webglcontextlost', () => {
      if (!this.gone) city.close()
    })
    document.body.append(root)
    this.controls = new WalkerControls(root, { ring: true })
    this.controls.enable(false)
    this.prompt = new WalkerPrompt(root, () => this.walker?.tap())
    root.addEventListener('pointerdown', this.press, true)
    root.addEventListener('click', this.click)
    window.addEventListener('keydown', this.key, true)
    window.addEventListener('resize', this.fit)
    // the main menu is covered whole: it need not draw its fighter meanwhile (src/hub)
    this.menuWas = !!this.menu?.hidden
    if (this.menu) this.menu.hidden = true
    this.paint()
    this.fit()
    root.querySelector<HTMLElement>('[data-do="leave"]')!.focus({ preventScroll: true })
    void this.build()
  }

  private async build(): Promise<void> {
    const veil = this.root.querySelector<HTMLElement>('.ebct-veil')!
    const load = baseLoad(veil, this.world.plan.name)
    this.stopLoading = load.stop
    try {
      const hero = createBaseHero(this.faction, null, { stage: host?.stage })
      const whole = await this.world.build((done, what) => {
        load.update(done * 0.85, what)
        return new Promise((go) => setTimeout(go, 16))
      })
      if (!whole) return
      const walker = new BaseWalker({
        colliders: this.world.colliders(), points: this.world.plan.points, spawn, groundAt: this.world.floor.body,
        onPrompt: (p) => this.prompt.show(p),
        onInteract: (zoneId) => this.enter(zoneId),
      })
      this.world.onColliders = () => walker.setColliders(this.colliders())
      load.update(0.87, 'Equipping your hero')
      const got = await hero
      if (this.gone) return void got?.dispose()
      this.hero = got
      if (got) {
        this.world.rim(got.root)
        this.world.scene.add(got.root)
      }
      walker.orbit.pitch = 0.11
      this.walker = walker
      this.builder = new BuildHud(this.root, this.world, walker)
      load.update(0.9, 'Drawing the map')
      await new Promise((go) => setTimeout(go, 16))
      if (this.gone) return
      const { quality, plan, scene } = this.world
      const nav = this.nav = createCityNavigation({
        faction: this.faction, seed: plan.seed, city: this.map(), parent: this.root, quality: quality === 'high' ? 'high' : 'low',
        shadows: CITY_QUALITY[quality].shadows, reduceMotion: host?.reduceMotion(),
        onOpen: () => this.hands(),
        onTravel: (to) => {
          Object.assign(walker.state, { x: to.x, z: to.z, yaw: to.yaw })
          walker.orbit.yaw = to.yaw
          walker.setColliders(this.colliders())
        },
      })
      nav.setVisible(false)
      scene.add(nav.group)
      this.surveyed()
      this.sound = createCityAudio({ faction: this.faction, seed: plan.seed, places: soundPlaces(plan, this.ground), output: () => host?.ambience?.() ?? null })
      this.step(1 / 60, false)
      load.update(0.95, 'Opening the gates')
      await this.renderer.compileAsync(this.world.scene, this.camera)
      if (this.gone) return
      this.ready = true
      nav.setVisible(true)
      this.controls.enable(true)
      load.update(1, 'Ready')
      load.stop()
      veil.classList.add('gone')
      const cityPoints = guidePoints(this.world.plan.layout)
      const campPoints = [
        ...cityPoints.filter((p) => p.zoneId !== 'marketplace'),
        ...[-1, 1].flatMap((s) => [-1, 1].map((a) => ({ zoneId: 'marketplace', label: 'Market', x: s * 3.6, z: a * 4 }))),
      ]
      host?.walk?.begin(this.root, () => this.world.view === 'city' ? cityPoints : campPoints)
      setTimeout(() => veil.remove(), 600)
    } catch (e) {
      console.error('city', e)
      if (this.gone) return
      this.failed = String(e)
      load.fail()
    }
  }

  private colliders(): BaseCollider[] {
    return [...this.world.colliders(), ...(this.nav?.colliders() ?? [])]
  }

  /** What the map and the sounds go by: the yard that is defended is the outpost's. */
  private get ground(): 'outpost' | 'city' {
    return this.world.view === 'city' ? 'city' : 'outpost'
  }

  private map() {
    return mapOf(this.world.plan, this.ground, this.world.colliders(), stage2.info().profile.levels['citadel-vault'])
  }

  /** Another view, or another building: map, signposts and sounds are laid out again. */
  private survey(): void {
    if (!this.nav) return
    this.nav.setCity(this.map())
    this.surveyed()
    this.sound?.setPlaces(soundPlaces(this.world.plan, this.ground))
  }

  /** Dial, map and signposts belong to the walk, not to the raid on the walls. */
  private guideShown(on: boolean): void {
    if (!this.nav) return
    if (!on) this.nav.setWaypoint(null)
    this.nav.setVisible(on)
    this.nav.group.visible = on
  }

  /** The map has been drawn anew: its signposts are solid, and can be read. */
  private surveyed(): void {
    const { walker, nav, world } = this
    if (!walker || !nav) return
    walker.setColliders(this.colliders())
    walker.interactions.setPoints([...world.plan.points, ...nav.interactions()])
  }

  private hands(): void {
    this.controls.enable(!stage2.isOpen && !this.nav?.isOpen)
  }

  /** Once a frame. */
  update(dt: number): void {
    if (!this.ready || this.gone || this.manning) return
    const covered = stage2.isOpen
    if (covered !== this.busy) {
      this.busy = covered
      this.nav?.setVisible(!covered && !this.stand)
      this.hands()
      if (!covered) this.root.querySelector('canvas')!.focus({ preventScroll: true })
    }
    if (this.walker && !document.hidden) {
      const { state: { x, z }, orbit } = this.stand?.walker ?? this.walker
      this.sound?.setZone(zoneAt(this.world.plan, this.ground, x, z))
      this.sound?.update(dt, { x, z, yaw: orbit.yaw })
    }
    if (covered || document.hidden || this.held) return
    this.step(Math.min(0.05, dt), true)
    this.draw()
    // too slow for a while: fewer pixels (the counts and the shaders stay as they are)
    this.slow = dt * 1000 > PACE.slow && dt < 0.5 ? this.slow + dt : Math.max(0, this.slow - dt * 2)
    if (this.slow > PACE.for && this.ratio > PACE.least) {
      this.slow = 0
      this.ratio = Math.max(PACE.least, this.ratio * PACE.step)
      this.fit()
    }
  }

  draw(): void {
    this.renderer.render(this.world.scene, this.camera)
  }

  step(dt: number, hands: boolean): void {
    const { walker, hero, world } = this
    if (!walker) return
    const input = this.controls.read(dt)
    if (this.stand) return this.stepStand(this.stand, dt, input, hands)
    if (this.builder?.open) input.interact = false
    if (hands && this.startPressed()) return void city.close()
    this.nav?.steer(input, walker.orbit.yaw, dt)
    walker.update(dt, input)
    if (this.gone) return
    const s = walker.state
    // nobody walks through the townsfolk: a step aside, a little a frame, and the walls have the last word
    for (const c of world.people()) {
      const dx = s.x - c.x
      const dz = s.z - c.z
      const d = Math.hypot(dx, dz)
      const over = c.radius + WALKER.radius - d
      if (over <= 0 || d < 1e-3) continue
      const k = Math.min(over, dt * 6) / d
      s.x += dx * k
      s.z += dz * k
    }
    this.walked += s.speed * dt
    if (this.walked > 5) this.root.querySelector('.ebct-hint')!.classList.add('gone')
    placeWalker(walker, hero?.root ?? NOBODY, this.camera)
    if (hero) {
      walker.locomotion(hero.state)
      hero.state.groundAt = world.floor.drawn
      hero.update(dt, 0)
    }
    this.look()
    this.builder?.update(this.camera)
    this.nav?.updatePlayerPose({ x: s.x, z: s.z, yaw: s.yaw, camYaw: walker.orbit.yaw })
    this.nav?.update(dt)
    if (this.ready) host?.walk?.step(dt, { x: s.x, z: s.z, groundY: walker.groundY, camera: this.camera })
    world.update(dt, s, this.camera, this.renderer)
  }

  /** Start on a controller went down. */
  private startPressed(): boolean {
    const start = !!navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')?.buttons[9]?.pressed
    const now = start && !this.padStart
    this.padStart = start
    return now
  }

  private look(): void {
    if (this.pin) {
      this.camera.position.set(...this.pin.from)
      this.camera.lookAt(...this.pin.to)
    }
    this.camera.updateMatrixWorld()
  }

  private stepStand(stand: CityStand, dt: number, input: WalkerInput, hands: boolean): void {
    if (hands && this.startPressed()) return void this.leaveWalls()
    stand.step(dt, input, this.hero, this.camera, !!this.pin)
    this.look()
    this.world.update(dt, stand.walker.state, this.camera, this.renderer)
  }

  /** "Defend": up on the walls, and the raid sets out. */
  async defend(): Promise<void> {
    const { world, root } = this
    if (this.stand || this.manning || !this.ready) return
    this.manning = true
    this.builder?.show(false)
    this.prompt.show(null)
    this.guideShown(false)
    root.classList.add('ebct-manning')
    // (a frame for the word on the page, before the yard is made)
    await new Promise((go) => setTimeout(go, 40))
    if (this.gone) return
    try {
      this.cards ??= new Plumes(world.scene)
      setPlumes(this.cards)
      this.cards.setTier(world.quality)
      world.switchView('defend', this.walker!.state)
      this.stand = this.man()
      this.fit()
      this.step(1 / 60, false)
      await this.renderer.compileAsync(world.scene, this.camera)
    } catch (e) {
      console.error('city defense', e)
      if (!this.gone) this.leaveWalls()
    }
    this.manning = false
    if (this.gone) return
    root.classList.remove('ebct-manning')
    this.views()
  }

  private man(): CityStand {
    const { world } = this
    const audio = host?.audio
    const stand = new CityStand({
      root: this.root, faction: this.faction, layout: world.plan.layout, seed: CITY_SEED, quality: world.quality, shadows: CITY_QUALITY[world.quality].shadows,
      colliders: world.colliders(), materials: world.wallMaterials(), kit: world.themeKit, cards: this.cards!,
      active: () => !stage2.isOpen && !this.stand?.defense.raid.over,
      sound: (by, cue, size) => (by === 'siege' ? audio?.siege(cue as SiegeCue, size) : audio?.element(cue as Cue, size)),
      onShout: (line) => void audio?.bark(line, { kind: 'hero', seed: 1 }),
      onPhase: (phase) => {
        if (phase === 'wave') audio?.event('horn')
        else if (phase === 'held') audio?.event('cheer')
        else if (phase === 'lost') audio?.event('groan')
      },
      again: () => {
        this.stand?.dispose()
        this.stand = this.man()
        this.root.querySelector('canvas')!.focus({ preventScroll: true })
      },
      leave: () => this.leaveWalls(),
    })
    world.scene.add(stand.defense.group)
    return stand
  }

  /** Down from the walls: the outpost as it was, whatever became of its gate. */
  leaveWalls(next: 'outpost' | 'city' = 'outpost'): void {
    if (!this.walker) return
    this.stand?.dispose()
    this.stand = null
    setPlumes(this.cardsWere)
    this.root.classList.remove('ebct-manning')
    if (this.world.view === 'defend') {
      Object.assign(this.walker.state, { x: spawn.x, z: spawn.z, yaw: spawn.yaw })
      this.walker.orbit.yaw = spawn.yaw
      this.world.switchView(next, this.walker.state)
      this.survey()
    }
    this.guideShown(!stage2.isOpen)
    this.fit()
    this.views()
    this.root.querySelector('canvas')!.focus({ preventScroll: true })
  }

  /** The buttons at the top say where the player is. */
  private views(): void {
    const { view } = this.world
    this.root.classList.toggle('ebct-defend', view === 'defend')
    for (const b of this.root.querySelectorAll<HTMLElement>('.ebct-views button')) b.setAttribute('aria-pressed', String(b.dataset.do === view))
    this.root.querySelector<HTMLElement>('[data-do="build"]')!.hidden = view !== 'outpost'
  }

  private enter(zone: string): void {
    if (this.nav?.interact(zone)) return
    host?.walk?.used(zone)
    // (the Citadel is the base's own screen: upgrades, skills, gear and looks)
    stage2.open(zone === 'citadel' ? 'base' : (buildingOf(zone) ?? 'base'))
  }

  setTime(time: TimeOfDay, seconds?: number): void {
    this.time = time
    this.world.setTime(time, seconds)
    this.paint()
  }

  private paint(): void {
    this.root.querySelector('[data-do="time"]')!.textContent = TIME_NAMES[this.time]
  }

  private readonly click = (e: MouseEvent): void => {
    const button = (e.target as Element).closest<HTMLElement>('[data-do]')
    const what = button?.dataset.do
    if (what === 'leave') city.close()
    else if (!this.ready) return
    else if (what === 'defend') void this.defend()
    else if (this.manning) return
    else if (this.stand && (what === 'outpost' || what === 'city')) this.leaveWalls(what)
    else if (what === 'base') stage2.open('base')
    else if (what === 'time') this.setTime(TIMES_OF_DAY[(TIMES_OF_DAY.indexOf(this.time) + 1) % TIMES_OF_DAY.length], host?.reduceMotion() ? 0 : 4)
    else if (button) {
      this.builder?.click(button)
      if (['outpost', 'city', 'place', 'remove'].includes(what!)) this.survey()
    } else if (!this.stand && (e.target === this.root || e.target instanceof HTMLCanvasElement) && Math.hypot(e.clientX - this.pressed.x, e.clientY - this.pressed.y) < 8) {
      this.nav?.tap(e.clientX, e.clientY, this.camera, this.renderer.domElement.getBoundingClientRect())
    }
    // (Enter and Space belong to the walk again, not to the button that was clicked)
    if (what && !this.gone) (document.activeElement as HTMLElement | null)?.blur()
  }

  private readonly press = (e: PointerEvent): void => {
    this.pressed.x = e.clientX
    this.pressed.y = e.clientY
  }

  /** Escape leaves; the number keys pick a mode in the menu underneath, which nobody sees. */
  private readonly key = (e: KeyboardEvent): void => {
    // (the open map has the keys to itself)
    if (stage2.isOpen || this.nav?.isOpen || e.ctrlKey || e.metaKey || e.altKey) return
    const own = this.stand?.key(e)
    if (own === 'pass') return
    if (own === 'mine') {
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (e.key === 'Escape') {
      if (e.target instanceof HTMLSelectElement) return
      if (!e.repeat) {
        if (this.stand) this.leaveWalls()
        else if (this.builder?.open) this.builder.show(false)
        else city.close()
      }
    } else if (!/^Digit/.test(e.code)) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  readonly fit = (): void => {
    const w = innerWidth
    const h = Math.max(1, innerHeight)
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(w, h, false)
    // Leave room for the skyline above the hero while preserving the walker's orbit.
    this.camera.aspect = w / h
    // (on the walls the look goes down at the road, and a throw goes where the middle of the picture is)
    if (this.stand) this.camera.clearViewOffset()
    else this.camera.setViewOffset(w, h, 0, -h * 0.16, w, h)
    this.camera.updateProjectionMatrix()
  }

  info() {
    const { walker, renderer } = this
    return {
      faction: this.faction, name: this.world.plan.name, quality: this.world.quality, time: this.time, ready: this.ready, failed: this.failed, hero: !!this.hero,
      at: walker ? { x: walker.state.x, z: walker.state.z, y: walker.groundY, yaw: walker.state.yaw } : null, prompt: walker?.prompt?.label ?? null, ratio: this.ratio,
      map: this.nav && { places: this.nav.places.map((p) => ({ id: p.id, far: Math.round(this.nav!.navigator.distanceTo(p)) })), posts: this.nav.navigator.posts.map((p) => ({ x: p.x, z: p.z, boards: p.boards.length })), waypoint: this.nav.waypoint?.placeId ?? null, walking: this.nav.navigator.walking, open: this.nav.isOpen },
      sound: this.sound?.info() ?? null,
      ...this.world.info(), defense: this.stand ? { ...this.stand.defense.report(), on: { ...this.stand.walker.state, mv: undefined }, order: this.stand.defense.walls.order, manning: this.stand.defense.walls.manning?.id ?? null, felled: this.stand.defense.raid.felled, doors: this.stand.defense.walls.space.gateOpen } : null, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length ?? 0,
    }
  }

  posture(): Posture | null {
    return this.hero && gaugePosture(this.hero.root, this.world.floor.drawn)
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.stopLoading?.()
    if (this.ready) host?.walk?.end()
    window.removeEventListener('keydown', this.key, true)
    window.removeEventListener('resize', this.fit)
    this.controls.dispose()
    this.prompt.dispose()
    this.builder?.dispose()
    this.stand?.dispose()
    this.stand = null
    setPlumes(this.cardsWere)
    this.nav?.dispose()
    this.sound?.dispose()
    this.hero?.dispose()
    this.world.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.root.remove()
    if (this.menu) this.menu.hidden = this.menuWas
    if (this.focusWas instanceof HTMLElement && this.focusWas.isConnected) this.focusWas.focus({ preventScroll: true })
  }
}

const NOBODY = new THREE.Object3D()

export const city = {
  init(h: CityHost): void {
    host = h
    // its door in the main menu, beside "Your Base"
    const foot = document.querySelector('.ebhub-foot')
    if (!foot || foot.querySelector('[data-do="city"]')) return
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.do = 'city'
    b.textContent = 'Walk your city'
    b.addEventListener('click', () => void city.open())
    ;(foot.querySelector('[data-do="base"]') ?? foot.querySelector('.ebhub-els'))?.after(b)
  },

  /** False if it did not open: no faction chosen yet (then the picker comes), a match on, or no picture to be had. */
  open(faction?: FactionId, o: { time?: TimeOfDay; quality?: CityQuality } = {}): boolean {
    if (open || !host?.idle() || stage2.isOpen) return false
    const f = faction ?? loadBasesSave().faction
    if (!f) {
      openFactionPicker({ reduceMotion: host.reduceMotion() })
      return false
    }
    if (document.pointerLockElement) document.exitPointerLock()
    try {
      open = new Walk(f, o.time ?? 'goldenHour', o.quality ?? pickQuality())
    } catch (e) {
      console.error('city', e)
      return false
    }
    return true
  },

  /** Every frame, seconds. */
  update(dt: number): void {
    open?.update(dt)
  },

  close(): void {
    const was = open
    open = null
    was?.dispose()
  },

  get isOpen(): boolean {
    return !!open
  },

  // ---- for the test hooks and tools/shots/city-details.cjs
  info: () => open?.info() ?? null,
  time: (t: TimeOfDay): void => open?.setTime(t, 0),
  /** Looks from one place at another; null gives the camera back to the walk. */
  view(from: [number, number, number] | null, to: [number, number, number] = [0, 1, 0]): void {
    if (open) open.pin = from && { from, to }
  },
  /** Up on the walls (or down from them, false). */
  defend(on = true): Promise<void> {
    if (!open) return Promise.resolve()
    if (on) return open.defend()
    open.leaveWalls()
    return Promise.resolve()
  },
  /** The raid itself, for the checks. */
  raid: () => open?.stand?.defense ?? null,
  /** Stands the hero somewhere. */
  warp(x: number, z: number, yaw = 0, y = 0): void {
    const s = open?.stand?.walker
    if (s) {
      Object.assign(s.state, { x, y: s.space.floorAt(x, z, y), z, yaw })
      s.orbit.yaw = yaw
      return
    }
    const w = open?.walker
    if (!w) return
    Object.assign(w.state, { x, z, yaw })
    w.orbit.yaw = yaw
    open!.world.onColliders?.()
  },
  /** Every door: what its prompt says, and where. */
  points: (): [string, number, number][] => open?.world.plan.points.map((p) => [p.label, p.x, p.z]) ?? [],
  /** How the hero holds themselves, over the floor that is drawn under them. */
  posture: (): Posture | null => open?.posture() ?? null,
  /** Draws nothing by itself until told otherwise: a software renderer takes seconds a frame. */
  hold(on: boolean): void {
    if (open) open.held = on
  },
  /** Lets time pass at once; draws one frame at its end if asked. */
  run(seconds: number, draw = false): void {
    for (let t = 0; t < seconds && open; t += 1 / 30) open.step(1 / 30, false)
    if (draw) open?.draw()
  },
}
