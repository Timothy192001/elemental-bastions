// Finds the walkable city and keeps its light, shadows and particles as the tokens and the settings drawer say. A feature
// is not given the city's scene or renderer (AGENTS.md), but three.js tells every scene before and after it is drawn
// (`onBeforeRender`, `onAfterRender`), and with whom: while the city is open this listens there.
import * as THREE from 'three'
import type { Plumes } from '../../game/plume-visuals.ts'
import { CityLight, type CityHour } from './city-light.ts'
import { CityParticles, capCards, capShed } from './particles.ts'
import { CityShadows, FieldShadows } from './shadows.ts'

export interface Wishes {
  shadows: boolean
  /** share of the particles, over 0 and at most 1 */
  particles: number
}

export interface CityPort {
  /** Whether this renderer draws the walkable city. */
  owns(renderer: THREE.WebGLRenderer): boolean
  /** What the city's Time button says: cheap enough to read every frame, and another word is another hour. */
  label(): string | null
  hour(): CityHour | null
}

type Hook = THREE.Scene['onBeforeRender']
type Hooked = { onBeforeRender: Hook; onAfterRender: Hook }

export class FactionAtmosphere {
  private wishes: Wishes = { shadows: true, particles: 1 }
  private readonly port: CityPort
  private readonly pool: () => Plumes | null
  private readonly field: FieldShadows
  private readonly offShed: () => void
  private cards: { pool: Plumes; off: () => void } | null = null
  private listening = false
  private readonly was: Partial<Hooked> = {}
  private renderer: THREE.WebGLRenderer | null = null
  private shadows: CityShadows | null = null
  private scene: THREE.Scene | null = null
  private light: CityLight | null = null
  private particles: CityParticles | null = null
  private label: string | null = null

  constructor(field: { scene: THREE.Scene; renderer: THREE.WebGLRenderer }, port: CityPort, pool: () => Plumes | null) {
    this.port = port
    this.pool = pool
    this.field = new FieldShadows(field.scene, field.renderer)
    this.offShed = capShed(this.share)
  }

  private readonly share = (): number => this.wishes.particles

  /** The drawer's two switches, now and at every change. */
  wish(w: Wishes): void {
    this.wishes = w
    this.field.set(w.shadows)
    this.shadows?.set(w.shadows, this.scene)
  }

  /** Another screen. `city`: the walkable base, which its Defend belongs to. */
  enter(city: boolean): void {
    this.leave()
    this.field.set(this.wishes.shadows)
    if (!city) return
    const proto = THREE.Scene.prototype as unknown as Hooked
    for (const k of ['onBeforeRender', 'onAfterRender'] as const) if (Object.hasOwn(proto, k)) this.was[k] = proto[k]
    proto.onBeforeRender = this.before
    proto.onAfterRender = this.after
    this.listening = true
  }

  /** Every frame: the game changes its pool of cards for the raid's. */
  update(): void {
    const pool = this.pool()
    if (pool === (this.cards?.pool ?? null)) return
    this.cards?.off()
    this.cards = pool && { pool, off: capCards(pool, this.share) }
  }

  private readonly before: Hook = (renderer, scene, camera, geometry, material, group) => {
    this.was.onBeforeRender?.call(scene, renderer, scene, camera, geometry, material, group)
    if (!this.listening) return
    if (scene !== this.scene && !this.take(renderer, scene)) return
    const { light, shadows, particles, port } = this
    const label = port.label()
    if (label !== this.label) {
      const hour = port.hour()
      if (hour) {
        this.label = label
        light!.setHour(hour)
      }
    }
    light!.wear(renderer)
    shadows!.before(light!.sun)
    particles!.update()
  }

  private readonly after: Hook = (renderer, scene, camera, geometry, material, group) => {
    if (scene === this.scene) this.bare(renderer)
    this.was.onAfterRender?.call(scene, renderer, scene, camera, geometry, material, group)
  }

  /** The city as it left itself. */
  private bare(renderer: THREE.WebGLRenderer): void {
    if (!this.light) return
    this.light.takeOff(renderer)
    this.shadows?.after(this.light.sun)
  }

  private take(renderer: THREE.WebGLRenderer, scene: THREE.Scene): boolean {
    if (renderer !== this.renderer) {
      if (!this.port.owns(renderer)) return false
      // (first seen as it draws the sky that metal mirrors, before the city is compiled: with shadows off it never has any)
      this.drop()
      this.renderer = renderer
      this.shadows = new CityShadows(renderer)
      this.shadows.set(this.wishes.shadows, null)
    }
    const light = CityLight.of(scene)
    if (!light) return false
    this.particles?.undo()
    this.scene = scene
    this.light = light
    this.particles = new CityParticles(scene, this.share)
    this.label = null
    return true
  }

  private drop(): void {
    if (this.renderer) this.bare(this.renderer)
    this.shadows?.set(true, this.scene)
    this.particles?.undo()
    this.renderer = this.shadows = this.scene = this.light = this.particles = this.label = null
  }

  private leave(): void {
    this.drop()
    if (!this.listening) return
    this.listening = false
    const proto = THREE.Scene.prototype as unknown as Partial<Hooked>
    for (const [k, mine] of [['onBeforeRender', this.before], ['onAfterRender', this.after]] as const) {
      const was = this.was[k]
      delete this.was[k]
      if (proto[k] !== mine) continue
      if (was) proto[k] = was
      else delete proto[k]
    }
  }

  /** For checks. */
  info() {
    return { ...this.wishes, listening: this.listening, city: !!this.light, day: this.light?.hours.day ?? 0, night: this.light?.hours.night ?? 0, shadowsOffered: this.shadows?.offered ?? null }
  }

  dispose(): void {
    this.leave()
    this.field.set(true)
    this.cards?.off()
    this.cards = null
    this.offShed()
  }
}
