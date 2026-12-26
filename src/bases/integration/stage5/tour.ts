// One visit on the screen: the way there, the base drawn, the walk, and the other visitors in it. It has a renderer of
// its own, like "Walk your city" (integration/city-details), whose `CityWorld` draws the base here too.
import * as THREE from 'three'
import type { MotionStage } from '../../../game/motion-stage.ts'
import { steadyRenderer } from '../../../game/steady-renderer.ts'
import type { FactionId } from '../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../hero/index.ts'
import { Nameplates, PresenceClient, VisitorFigures, type Visitor } from '../../social/presence/index.ts'
import { VoiceChat, createVoicePanel, mixerSpeaker, type VoicePanel } from '../../social/voice/index.ts'
import { HOME_NOTES, createVisits, type HomeReason, type Visit, type VisitSource, type Visits } from '../../social/visits/index.ts'
import { WALKER, WalkerControls, placeWalker, type BaseCollider } from '../../walker/index.ts'
import { CityWorld } from '../city-details/city.ts'
import { pickQuality } from '../city-details/in-game.ts'
import { CITY_QUALITY } from '../city-details/plan.ts'
import type { SocialClient } from './client.ts'
import type { SocialVisitor } from './protocol.ts'
import { addStyles, button, make } from './styles.ts'

export interface TourHost {
  /** the game's server, '' = none */
  server: string
  stage: MotionStage
  /** where voices are played */
  voiceOut(): AudioNode | null
  name(): string
  faction: FactionId
  source: VisitSource
  atPeace(): boolean
  /** the hub's connection, for a base with other players in it; null for an outpost */
  social: SocialClient | null
  secret: string
  /** ids whose voices are not to be heard */
  blocked(): readonly string[]
  /** a block (or its end) made on the voice panel */
  onVoiceBlock(who: { id: string; name: string }, on: boolean): void
  /** a panel lies over the visit: the walker stands still, and a fight's own screen has the device to itself */
  covered(): boolean
  resting(): boolean
  onPeople(): void
  onArena(): void
  /** there, and ready to be walked in */
  onThere(): void
  /** over: `note` for the player, or null */
  onEnd(note: string | null): void
}

/** Frames slower than this for a while (ms) take pixels away, never under `least` a CSS pixel. */
const PACE = { slow: 25, for: 1.5, step: 0.85, least: 0.7, /** s, before the others are looked for again */ back: 4 } as const
const NOBODY = new THREE.Object3D()
const phone = (): boolean => matchMedia('(pointer: coarse)').matches

export class Tour {
  readonly root = make('div', 'ebso-root')
  readonly visits: Visits
  ready = false
  failed = ''
  /** the test hook draws the frames itself */
  held = false
  presence: PresenceClient | null = null
  voice: VoiceChat | null = null
  private readonly o: TourHost
  private world: CityWorld | null = null
  private renderer: THREE.WebGLRenderer | null = null
  private readonly canvas = make('canvas')
  private readonly camera = new THREE.PerspectiveCamera(66, 1, 0.1, 900)
  private readonly controls: WalkerControls
  private readonly veil = make('div', 'ebso-veil')
  private readonly line = make('p', '', 'Setting out')
  private readonly hint: HTMLElement
  private readonly bar = make('div', 'ebso-bar')
  private readonly people: HTMLButtonElement
  private hero: BaseHero | null = null
  private figures: VisitorFigures | null = null
  private plates: Nameplates | null = null
  private voicePanel: VoicePanel | null = null
  private voiceBlocks = new Map<string, string>()
  private syncing = false
  /** what is shown of each walker: their place, under the name the hub knows them by */
  private readonly shown = new Map<Visitor, Visitor>()
  private seen: Visitor[] = []
  private readonly byId = new Map<string, Visitor>()
  private readonly me = { x: 0, z: 0, yaw: 0 }
  private ratio = 1
  private slow = 0
  private walked = 0
  /** how long the others have been out of sight for want of a connection (s) */
  private alone = 0
  private busy = false
  private padStart = false
  private gone = false

  constructor(o: TourHost) {
    this.o = o
    addStyles()
    const { root } = this
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Visiting a base')
    this.canvas.tabIndex = -1
    this.hint = make('p', 'ebso-hint', phone() ? 'Left thumb walks, right thumb looks. The gate leads home.' : 'W A S D to walk, Shift to run, drag to look. The gate leads home.')
    this.people = button('Players 1', () => o.onPeople())
    this.bar.append(this.people, button('Arena', () => o.onArena()))
    this.bar.hidden = true
    this.veil.setAttribute('role', 'status')
    this.veil.append(make('b', '', 'Visiting'), make('i'), this.line)
    root.append(this.canvas, this.bar, this.hint, this.veil)
    document.body.append(root)
    this.controls = new WalkerControls(root, { ring: true })
    this.controls.enable(false)
    this.visits = createVisits({
      source: o.source, atPeace: o.atPeace, parent: root,
      onArrive: (v) => void this.build(v),
      onHome: (why) => this.end(why === 'returned' ? null : HOME_NOTES[why as Exclude<HomeReason, 'returned'>]),
    })
    window.addEventListener('keydown', this.key, true)
    window.addEventListener('resize', this.fit)
  }

  begin(id: string): void {
    void this.visits.start(id)
  }

  private async build(v: Visit): Promise<void> {
    const { o, veil, line } = this
    veil.querySelector('b')!.textContent = v.base.owner
    this.root.setAttribute('aria-label', `Visiting ${v.base.owner}`)
    try {
      const quality = pickQuality()
      const q = CITY_QUALITY[quality]
      const world = (this.world = new CityWorld({ faction: v.base.faction, seed: v.base.seed, quality, time: 'goldenHour' }))
      // (throws where there is no picture to be had)
      const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' }))
      steadyRenderer(renderer)
      this.ratio = Math.min(devicePixelRatio || 1, q.pixels)
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.shadowMap.enabled = q.shadows
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      this.canvas.addEventListener('webglcontextlost', () => {
        if (!this.gone) this.leave()
      })
      this.fit()
      const hero = createBaseHero(o.faction, null, { stage: o.stage })
      const whole = await world.build((done, what) => {
        veil.style.setProperty('--done', String(done * 0.85))
        line.textContent = what
        return new Promise((go) => setTimeout(go, 16))
      })
      if (!whole || this.gone) return
      // the base as it is drawn, and the gate shut behind the visitor
      const gate: BaseCollider = { kind: 'box', ...v.layout.walls.gateOpening, height: v.layout.walls.height }
      const solid = (): void => v.walker.setColliders([...world.colliders(), gate])
      world.onColliders = solid
      // Visitors walk the Giant City. The outpost holds what this device's player has built there, which is not the owner's.
      world.switchView('city', v.walker.state)
      solid()
      line.textContent = 'Your hero is getting dressed'
      const got = await hero
      if (this.gone) return void got?.dispose()
      this.hero = got
      if (got) world.scene.add(got.root)
      this.step(1 / 60, false)
      veil.style.setProperty('--done', '0.95')
      line.textContent = 'Opening the gate'
      await renderer.compileAsync(world.scene, this.camera)
      if (this.gone) return
      // (only now: making ready can hold a slow phone up for longer than the server waits for somebody)
      this.draw()
      if (o.social) this.meet(o.social, v)
      this.ready = true
      this.controls.enable(!o.covered())
      this.bar.hidden = !o.social
      veil.classList.add('gone')
      setTimeout(() => veil.remove(), 600)
      o.onThere()
    } catch (e) {
      console.error('visit', e)
      if (this.gone) return
      this.failed = String(e)
      this.end('That base could not be drawn here.')
    }
  }

  /** The other visitors: their walk, their figures and names, and voice (joined only when the player asks for it). */
  private meet(social: SocialClient, v: Visit): void {
    const { o } = this
    const { id } = v.base
    social.enter(id)
    this.presence = new PresenceClient({
      server: o.server, base: id, name: o.name(), faction: o.faction, key: o.secret,
      socket: (url) => {
        const ws = new WebSocket(url)
        // our own number there, for the hub: that is how a figure and a player are known to be the same
        ws.addEventListener('message', (e) => {
          const m = JSON.parse(String(e.data)) as { t?: string; id?: number }
          if (m.t === 'welcome' && m.id) social.known(m.id)
        })
        return ws as unknown as ReturnType<NonNullable<ConstructorParameters<typeof PresenceClient>[0]['socket']>>
      },
    })
    this.presence.enter(v.walker.state)
    const { world } = this
    this.figures = new VisitorFigures({
      parent: world!.scene, make: (x) => createBaseHero(x.faction, x.look as Parameters<typeof createBaseHero>[1], { stage: o.stage }),
      most: phone() ? 4 : 8, groundAt: world!.plan.heightAt,
    })
    this.plates = new Nameplates(this.root)
    const voice = (this.voice = new VoiceChat({
      server: o.server, room: id, who: social.id, name: o.name(), pass: o.secret,
      speaker: mixerSpeaker(() => o.voiceOut()), store: storage(),
    }))
    this.hush()
    voice.onchange = () => this.voiceBlocked()
    this.voicePanel = createVoicePanel(voice, { parent: this.root })
  }

  /** The one list of blocked players is safety's: voice follows it. */
  hush(): void {
    const { voice } = this
    if (!voice) return
    this.syncing = true
    const want = new Set(this.o.blocked())
    for (const { who } of voice.blocked()) if (!want.has(who)) voice.block(who, false)
    for (const who of want) voice.block(who, true)
    this.voiceBlocks = new Map(voice.blocked().map((b) => [b.who, b.name]))
    this.syncing = false
  }
  private voiceBlocked(): void {
    const { voice } = this
    if (!voice || this.syncing) return
    const now = new Map(voice.blocked().map((b) => [b.who, b.name]))
    const was = this.voiceBlocks
    this.voiceBlocks = now
    for (const [id, name] of now) if (!was.has(id)) this.o.onVoiceBlock({ id, name }, true)
    for (const [id, name] of was) if (!now.has(id)) this.o.onVoiceBlock({ id, name }, false)
  }

  /** Who is here, by the hub: only they are drawn, and only they are heard. */
  roster(here: readonly SocialVisitor[]): void {
    this.people.textContent = `Players ${here.length + 1}`
  }

  private match(): void {
    const { presence, o } = this
    this.seen.length = 0
    this.byId.clear()
    if (!presence || !o.social) return
    for (const p of o.social.here) {
      const v = p.pid ? presence.visitors.find((x) => x.id === p.pid) : undefined
      if (!v) continue
      let as = this.shown.get(v)
      if (!as) this.shown.set(v, (as = Object.create(v, { name: { value: p.name, enumerable: true } }) as Visitor))
      this.seen.push(as)
      this.byId.set(p.id, v)
    }
    for (const v of this.shown.keys()) if (!presence.visitors.includes(v)) this.shown.delete(v)
  }

  private readonly whereIs = (who: string, at: { x: number; z: number }): boolean => {
    const v = this.byId.get(who)
    if (!v) return false
    at.x = v.x
    at.z = v.z
    return true
  }

  /** Once a frame. */
  update(dt: number): void {
    if (this.gone) return
    if (!this.ready) return void this.visits.update(0, this.controls.read(0))
    const covered = this.o.covered() || !!this.voicePanel?.isOpen
    if (covered !== this.busy) {
      this.busy = covered
      this.controls.enable(!covered)
      if (!covered) this.canvas.focus({ preventScroll: true })
    }
    if (this.held) return
    this.step(Math.min(0.05, dt), !covered)
    if (this.gone || document.hidden || this.o.resting()) return
    this.draw()
    this.slow = dt * 1000 > PACE.slow && dt < 0.5 ? this.slow + dt : Math.max(0, this.slow - dt * 2)
    if (this.slow > PACE.for && this.ratio > PACE.least) {
      this.slow = 0
      this.ratio = Math.max(PACE.least, this.ratio * PACE.step)
      this.fit()
    }
  }

  draw(): void {
    if (this.renderer && this.world) this.renderer.render(this.world.scene, this.camera)
  }

  step(dt: number, hands: boolean): void {
    const { world, hero, renderer } = this
    const walker = this.visits.visit?.walker
    if (!walker || !world || !renderer) return
    const input = this.controls.read(dt)
    if (hands) {
      const start = !!navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')?.buttons[9]?.pressed
      if (start && !this.padStart) return this.leave()
      this.padStart = start
    }
    this.visits.update(dt, input)
    if (this.gone) return
    const s = walker.state
    // nobody walks through the townsfolk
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
    if (this.walked > 5) this.hint.classList.add('gone')
    const body = hero?.root ?? NOBODY
    placeWalker(walker, body, this.camera)
    if (hero) {
      walker.locomotion(hero.state)
      hero.update(dt, 0)
    }
    this.camera.updateMatrixWorld()
    const { presence, camera } = this
    if (presence) {
      if (presence.state !== 'failed') this.alone = 0
      else if (presence.trouble !== 'replaced' && (this.alone += dt) > PACE.back) {
        this.alone = 0
        presence.enter(s)
      }
      presence.update(dt, s)
      this.match()
      this.figures!.update(dt, this.seen, camera.position.x, camera.position.z)
      this.plates!.update(this.seen, camera, innerWidth, innerHeight, world.plan.heightAt)
      this.me.x = s.x
      this.me.z = s.z
      this.me.yaw = walker.orbit.yaw
      this.voice!.update(this.me, this.whereIs)
    }
    world.update(dt, s, camera, renderer)
  }

  /** Home, by the player's own will. */
  leave(): void {
    this.visits.returnHome()
  }

  /** Escape goes home; the number keys pick a mode in the menu underneath, which nobody sees. */
  private readonly key = (e: KeyboardEvent): void => {
    if (this.o.covered() || this.voicePanel?.isOpen || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape') {
      if (!e.repeat) this.leave()
    } else if (!/^Digit/.test(e.code)) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  private readonly fit = (): void => {
    const w = innerWidth
    const h = Math.max(1, innerHeight)
    this.renderer?.setPixelRatio(this.ratio)
    this.renderer?.setSize(w, h, false)
    // (the same framing as "Walk your city")
    this.camera.setViewOffset(w, h, 0, -h * 0.16, w, h)
    this.camera.updateProjectionMatrix()
  }

  info() {
    const s = this.visits.visit?.walker.state
    return {
      phase: this.visits.state.phase, base: this.visits.visit?.base ?? null, ready: this.ready, failed: this.failed, hero: !!this.hero,
      at: s ? { x: s.x, z: s.z, yaw: s.yaw } : null, prompt: this.visits.visit?.walker.prompt?.label ?? null,
      seen: this.seen.map((v) => ({ name: v.name, x: v.x, z: v.z, host: v.host })), bodies: this.figures?.bodies ?? 0, presence: this.presence?.state ?? null,
      voice: this.voice && { state: this.voice.state, trouble: this.voice.trouble, muted: this.voice.muted, people: this.voice.people(), blocked: this.voice.blocked() },
      calls: this.renderer?.info.render.calls ?? 0,
    }
  }

  /** Stands the hero somewhere (test hook). */
  warp(x: number, z: number, yaw: number): void {
    const w = this.visits.visit?.walker
    if (!w) return
    Object.assign(w.state, { x, z, yaw })
    w.orbit.yaw = yaw
  }

  private end(why: string | null): void {
    if (this.gone) return
    this.dispose()
    this.o.onEnd(why)
  }

  /** Everything off the page, without a word to the host. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.visits.destroy()
    window.removeEventListener('keydown', this.key, true)
    window.removeEventListener('resize', this.fit)
    this.controls.dispose()
    this.voicePanel?.destroy()
    this.voice?.leave()
    this.presence?.leave()
    this.o.social?.leave()
    this.plates?.dispose()
    this.figures?.dispose()
    this.hero?.dispose()
    this.world?.dispose()
    this.renderer?.dispose()
    this.renderer?.forceContextLoss()
    this.root.remove()
  }
}

function storage(): Storage | undefined {
  try {
    return localStorage
  } catch {
    return undefined
  }
}
