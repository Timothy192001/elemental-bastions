import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import type { Captain, CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { impacts, type ImpactVisuals } from '../../game/impact-visuals.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { daylight } from './daylight.ts'
import { Impacts } from './impacts.ts'
import { Pulse } from './lights.ts'

class Field {
  readonly cast = new Pulse()
  readonly flash: Pulse | null
  readonly marks = new Impacts()
  hero: Captain | null = null
  density = 1
  private calm = false
  private low = false
  private charging = false
  private inMove = false
  private throws = chargeNow.match.throws

  constructor(phone: boolean) {
    // A phone pays for just the shoulder light. Keep the count fixed through Auto tier changes.
    this.flash = phone ? null : new Pulse()
  }

  settings(s: Settings): void {
    this.calm = s.reduceMotion
    this.low = s.quality === 'low'
    if (this.low || this.calm) this.flash?.clear()
    if (this.calm) this.marks.clear()
  }

  pose(cap: Captain, el: ElementId, s: CaptainState, yaw: number): void {
    const at = cap.root.parent?.parent?.position
    if (!at || !s.alive) {
      this.cast.clear()
      return
    }
    const charge = chargeNow.match
    const released = charge.throws !== this.throws
    this.throws = charge.throws
    const held = s.charging || charge.on
    const move = cap.animator.motion
    // Some library moves have their own clock, with no one-frame cast cue.
    const inMove = !!move?.casting && s.comboStep < 0
    const power = this.calm ? 1.5 : this.low ? 3 : 5
    if (released || s.cast || (inMove && !this.inMove && !held)) {
      const f = released ? charge.thrownEl : toFaction(el)
      const lead = s.cast ? Math.min(0.8, Math.max(0.045, s.castLead)) : 0.08
      this.cast.start(f, power * (released ? 1.25 : 1), lead, 0.34)
    } else if (held) {
      const f = charge.on ? charge.el : toFaction(el)
      this.cast.start(f, power * (0.31 + 0.43 * charge.level), 0.16, 0.32)
    } else if (this.charging) {
      // A cancelled hold dies away without a release flash.
      this.cast.start(toFaction(el), this.cast.light.intensity, 0, 0.22)
    }
    this.charging = held
    this.inMove = inMove
    if (this.cast.light.intensity > 0 || s.cast || held || released || inMove) this.cast.follow(at, yaw)
  }

  impact(ctx: FeatureContext, f: FactionId, x: number, y: number, z: number, size: number): void {
    const eye = ctx.camera.position
    const dx = x - eye.x, dz = z - eye.z
    const range = this.low ? 16 : 30
    if (dx*dx + dz*dz > range*range) return
    const ground = surfaceAt(x, z)
    if (Math.abs(y - ground) > 2) return
    const share = this.density * LOAD_SHED.share * (this.low ? 0.35 : this.flash ? 1 : 0.65)
    if (!this.marks.hit(f, x, ground, z, size, share, this.calm)) return
    if (!this.low && !this.calm && this.flash) {
      this.flash.light.position.set(x, ground + 1.1, z)
      // Flame already has a real flash in the game's own pool.
      this.flash.start(f, Math.min(7, 4 * size) * (f === 'flame' ? 0.4 : 1), 0, 0.29)
    }
  }

  step(dt: number): void {
    this.cast.step(dt)
    this.flash?.step(dt)
    this.marks.step(dt)
  }

  clear(): void {
    this.cast.clear()
    this.flash?.clear()
    this.marks.clear()
    this.hero = null
    this.charging = this.inMove = false
    this.throws = chargeNow.match.throws
  }
}

let field: Field | null = null
let phase = ''

const plugin: FeaturePlugin = {
  id: 'astra-ref-vibrant-lighting',
  label: 'Daylight and elemental spell light',
  mount(ctx) {
    const view = new Field(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
    field = view
    const scene = ctx.scene
    // The game's scene compilation follows mount and includes hidden meshes.
    scene.add(view.cast.light, view.marks.mesh)
    if (view.flash) scene.add(view.flash.light)
    view.settings(getSettings())
    const stop = onSettingsChange(s => view.settings(s))
    let unsubscribe: (() => void) | undefined
    void import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ baseSettings, PARTICLE_SHARE }) => {
      if (field !== view) return
      const read = () => { view.density = PARTICLE_SHARE[baseSettings.get().particles] }
      unsubscribe = baseSettings.onChange(read)
      read()
    }).catch(e => console.warn('Particle density unavailable', e))
    const unlight = daylight(scene, () => ctx.phase !== 'menu' && ctx.mode !== 'city' && ctx.mode !== 'visit' && ctx.mode !== 'base')

    // The match identifies the player at the end of every pose pass. Observe the next
    // pass after the animator, without querying snapshots or changing the skeleton.
    const proto = CharacterFlair.prototype
    const { body, frame } = proto
    const identify = proto.frame = function (this: CharacterFlair, dt, clock, player, foe, camera) {
      frame.call(this, dt, clock, player, foe, camera)
      if (field === view && camera === ctx.camera) view.hero = player ?? null
    }
    const observe = proto.body = function (this: CharacterFlair, cap, element, dt, s, yaw) {
      body.call(this, cap, element, dt, s, yaw)
      if (field === view && cap === view.hero && dt > 0 && ctx.phase === 'play' && !ctx.paused)
        view.pose(cap, element, s, yaw)
    }

    const bus = impacts()
    const blast = bus?.blast
    const own = bus && Object.hasOwn(bus, 'blast')
    const hear: ImpactVisuals['blast'] = function (el, x, y, z, size, flash = 1) {
      blast!.call(bus, el, x, y, z, size, flash)
      if (field === view && ctx.phase === 'play' && !ctx.paused && flash >= 1 && size >= 0.35)
        view.impact(ctx, toFaction(el), x, y, z, size)
    }
    if (bus) bus.blast = hear

    return () => {
      if (field === view) field = null
      if (proto.body === observe) proto.body = body
      if (proto.frame === identify) proto.frame = frame
      if (bus?.blast === hear && blast) {
        if (own) bus.blast = blast
        else delete (bus as Partial<ImpactVisuals>).blast
      }
      unlight()
      stop()
      unsubscribe?.()
      view.clear()
      view.cast.light.removeFromParent()
      view.flash?.light.removeFromParent()
      view.marks.dispose()
    }
  },
  onModeChange(ctx) {
    phase = ctx.phase
    field?.clear()
  },
  update(ctx, dt) {
    if (!field) return
    if (phase !== ctx.phase) {
      phase = ctx.phase
      if (phase !== 'play') field.clear()
    }
    if (phase === 'play' && !ctx.paused) field.step(dt)
  },
}

export default plugin
