// The title and modes share a portrait stage. The game gets the device
// back when a match starts (hub.ts, hubUp).

import * as THREE from 'three'
import type { Captain } from '../game/captain.ts'
import { getDesign, isPlain, plainDesign, type CharacterDesign } from '../game/character-design.ts'
import type { ElementId } from '../game/elements.ts'
import { FxBus } from '../game/fx.ts'
import { wearGear } from '../game/gear.ts'
import type { MotionStage } from '../game/motion-stage.ts'
import type { RoleId } from '../game/motion-roles.ts'
import { roomLight } from '../game/room-light.ts'
import { itemOf, type ShopItem, type Slot } from '../shop/catalog.ts'
import { Trail, dyeBody } from '../shop/looks.ts'
import { getShop } from '../shop/store.ts'
import { Standing } from './standing.ts'
import { Finishes, pinClasp, stoneMaterial, TRIM } from './finish.ts'

export const SHOT = {
  fov: 38,
  /** where it stands, how far off, and how high it looks */
  dist: 3.32, eye: 1.12, look: 0.95,
  /** the camera's slow sway (radians, seconds) */
  sway: 0.022, period: 17,
  turn: 0.48,
  /** a tap: what each element shows when no stance is worn */
  tap: { fire: 'fire.arc.l', water: 'water.whip.1', earth: 'earth.gauntlets.hook', air: 'air.push' } satisfies Record<ElementId, RoleId>,
}

export class Showcase {
  readonly ok: boolean
  drawn = 0
  private readonly renderer: THREE.WebGLRenderer | null
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(SHOT.fov, 1, 0.05, 40)
  private readonly glow: FxBus
  private readonly solid: FxBus
  private readonly key = new THREE.DirectionalLight(0xffe0bc, 3.1)
  private readonly finishes = new Finishes()
  private readonly contacts = [contact(), contact()]
  private standing: Standing | null = null
  private portrait = false
  private unpin?: () => void
  private unlight?: () => void
  private heroScale = 1
  private readonly halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly ring: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>
  private readonly table = new THREE.Group()
  private readonly trail = new Trail()
  private readonly coarse = matchMedia('(pointer: coarse)').matches
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private cap: Captain | null = null
  private capEl: ElementId = 'fire'
  private el: ElementId = 'fire'
  private tried: ShopItem | null = null
  private turn = 0
  private yaw = SHOT.turn
  private spin = 0
  private t = 0
  private owed = 0
  private slow = 0
  private w = 0
  private h = 0
  private gone = false

  constructor(private readonly canvas: HTMLCanvasElement, private readonly stage: MotionStage, private readonly wait: (text: string) => void) {
    let r: THREE.WebGLRenderer | null = null
    try {
      r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      /* no second drawing context: the menu works without its fighter */
    }
    this.renderer = r
    this.ok = !!r
    if (r) {
      r.toneMapping = THREE.ACESFilmicToneMapping
      r.shadowMap.enabled = true
      r.shadowMap.type = THREE.PCFSoftShadowMap
      r.setPixelRatio(Math.min(this.coarse ? 1.5 : 2, devicePixelRatio || 1))
      this.unlight = roomLight(r, this.scene)
      this.scene.environmentIntensity = 0.3
    }
    const sun = this.key
    sun.position.set(3.2, 3.45, 3.65)
    sun.target.position.y = 1
    sun.castShadow = true
    const resolution = this.coarse ? 512 : 1024
    sun.shadow.mapSize.set(resolution, resolution)
    sun.shadow.normalBias = 0.006
    sun.shadow.bias = -0.00025
    Object.assign(sun.shadow.camera, { left: -1.18, right: 1.18, top: 1.25, bottom: -1.25, near: 2, far: 9 })
    sun.shadow.camera.updateProjectionMatrix()
    const rim = new THREE.DirectionalLight(0x97caff, 4.2)
    rim.position.set(-2.7, 2.1, -3.6)
    const bounce = new THREE.PointLight(0xffeee0, 0.64, 1.85, 2)
    bounce.position.set(-0.32, 1.72, 0.92)
    this.scene.add(sun, sun.target, rim, bounce, new THREE.HemisphereLight(0xdbe7ff, 0x8b6d54, 0.68))

    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.77, 0.83, 0.12, 80).translate(0, -0.06, 0), stoneMaterial())
    stone.receiveShadow = true
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.71, 0.004, 8, 96).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.65 }))
    this.table.add(stone, this.ring, ...this.contacts)
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), new THREE.MeshBasicMaterial({ map: haloTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.23 }))
    this.halo.position.set(0, 1.15, -1.9)
    this.scene.add(this.table, this.halo)
    this.solid = new FxBus(this.scene, { size: 120, blend: 'normal' })
    this.glow = new FxBus(this.scene, { size: 220 })
  }

  /** Show this element's fighter as it is now; `tried`: with this item on, owned or not. */
  async show(el: ElementId, tried: ShopItem | null = null): Promise<void> {
    this.el = el
    this.tried = tried && tried.el === el ? tried : null
    if (!this.renderer) return
    const mine = ++this.turn
    const d = this.design()
    if (this.capEl !== el || !this.cap) this.wait('Your fighter is on the way…')
    // The title uses the hood-up athlete for the default robes. The shop,
    // designer and custom kits keep their own faction-specific models.
    const portrait = isPlain(d) && !!this.canvas.closest('.ebmn-on')
    const got = await this.stage.model(portrait ? 'earth' : el, d.outfit).catch(() => null)
    if (this.gone || mine !== this.turn) return
    if (got) await this.stage.gear(this.stage.whose(got.cap), d)
    if (this.gone || mine !== this.turn) return
    if (!got) {
      this.drop()
      this.wait('Your fighter could not be loaded. You can still play.')
      return
    }
    this.drop()
    this.cap = got.cap
    this.capEl = el
    this.portrait = portrait
    wearGear(got.cap, d, el, { plates: !got.outfit, kit: this.stage.gearNow(got.cap) })
    if (portrait) this.unpin = pinClasp(got.cap, el)
    this.finishes.apply(got.cap, el)
    this.light()
    this.dye()
    this.standing = new Standing(got.cap)
    this.heroScale = this.standing.height / 1.9
    for (const { side, ankle, yaw } of this.standing.feet) {
      const patch = this.contacts[side]
      patch.rotation.y = yaw
      patch.position.set(ankle.x, 0.001, ankle.z)
      patch.translateZ(0.065 * this.heroScale)
    }
    this.table.add(got.cap.root)
    this.wait('')
  }

  /** Something was bought, put on, taken off or tried: the colours at once, another body only when it takes one. */
  async restyle(tried: ShopItem | null): Promise<void> {
    const was = this.design().outfit
    this.tried = tried && tried.el === this.el ? tried : null
    if (this.cap && this.capEl === this.el && this.design().outfit === was) this.dye()
    else await this.show(this.el, tried)
    if (tried?.stance) this.play(tried.stance)
  }

  /** An armour finish needs armour to be seen on: it is tried on the samurai's when the fighter wears robes. */
  private design(): CharacterDesign {
    const d = getDesign(this.el)
    return this.tried?.slot === 'armor' && d.outfit === 'robes' ? { ...d, outfit: 'samurai' } : d
  }

  private item(slot: Slot): ShopItem | null {
    return this.tried?.slot === slot ? this.tried : itemOf(getShop().worn[this.el][slot])
  }

  private dye(): void {
    const base = this.portrait
      ? { coat: 0x414955, under: 0x302f32, wrap: 0x543832 } : undefined
    if (this.cap) dyeBody(this.cap, [base, this.item('outfit')?.dye, this.item('armor')?.dye])
  }

  private light(): void {
    const c = new THREE.Color(TRIM[this.el])
    this.halo.material.color.copy(c)
    this.ring.material.color.copy(c)
  }

  /** The phone has taken its picture (it may yet give it back). */
  get taken(): boolean {
    return !!this.renderer?.getContext().isContextLost()
  }

  play(role: RoleId): void {
    this.standing?.play(role)
  }

  tap(): void {
    this.play(this.item('stance')?.stance ?? SHOT.tap[this.el])
  }

  rotate(by: number): void {
    this.yaw += this.spin = by
  }

  frame(took: number, held: boolean): void {
    const r = this.renderer
    if (!r || this.gone) return
    const dt = Math.min(0.05, Math.max(0.001, took))
    this.t += dt
    // (a device that cannot keep up gets a coarser picture, not a jerky one)
    this.slow = took > 0.045 && this.cap ? this.slow + 1 : 0
    if (this.slow > 5 && r.getPixelRatio() > 0.6) {
      r.setPixelRatio(Math.max(0.6, r.getPixelRatio() * 0.75))
      this.slow = 0
    }
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (w !== this.w || h !== this.h) {
      this.w = w
      this.h = h
      r.setSize(w, h, false)
      this.camera.aspect = w / Math.max(1, h)
      this.camera.updateProjectionMatrix()
    }
    if (!w || !h) return
    if (!held && Math.abs(this.spin) > 1e-4) this.yaw += this.spin *= Math.exp(-6 * dt)
    this.table.rotation.y = this.yaw
    this.standing?.update(this.calm ? 0 : this.t, dt)
    for (const patch of this.contacts) patch.visible = !!this.standing && !this.standing.playing
    this.air(dt)
    const a = this.calm ? 0 : Math.sin((this.t / SHOT.period) * Math.PI * 2) * SHOT.sway
    const d = SHOT.dist * this.heroScale * Math.max(1, 0.5 / this.camera.aspect)
    this.camera.position.set(Math.sin(a) * d, SHOT.eye * this.heroScale, Math.cos(a) * d)
    this.camera.lookAt(0, SHOT.look * this.heroScale, 0)
    this.halo.lookAt(this.camera.position)
    for (const f of [this.glow, this.solid]) {
      f.syncScale(r, this.camera)
      f.update(dt)
    }
    r.render(this.scene, this.camera)
    this.drawn++
  }

  /** The element behind the fighter, and the trail as if they ran on the spot. */
  private air(dt: number): void {
    const kind = this.item('trail')?.trail
    // (away from where the fighter faces)
    if (kind) this.trail.step(dt, kind, 1, this.glow, this.solid, { x: -Math.sin(this.yaw) * 0.45, y: 0, z: -Math.cos(this.yaw) * 0.45, ground: 0, vx: -Math.sin(this.yaw) * 5, vz: -Math.cos(this.yaw) * 5 })
    if (this.calm) return
    this.owed = Math.min(3, this.owed + dt * 4)
    for (; this.owed >= 1; this.owed--) {
      const x = (Math.random() - 0.5) * 3.2, z = -0.7 - Math.random() * 1.1, y = Math.random() * 1.6
      if (this.el === 'fire') this.glow.swirl('ember', x, y, z, x + 0.4, z, 1.2, 0.05, 0.45, 2.2, 2 + Math.random() * 3)
      else if (this.el === 'water') this.glow.glint(x, y + 0.2, z, 0.05, 0.12, 0, 1.8, 3 + Math.random() * 3)
      else if (this.el === 'earth') this.solid.swirl('grit', x, y * 0.6, z, 0, z, 0.5, 0.02, 0.22, 2.4, 4 + Math.random() * 4, 0x9a8064)
      else if (Math.random() < 0.6) this.glow.trail('air', x, y + 0.3, z, 1.8, 0.1, 0)
      else this.solid.swirl('leaf', x, y, z, 0, z, 0.9, 0.05, 0.25, 2.4, 6, 0xd8c49a)
    }
  }

  /** The body goes back as it came: what it shares with the game stays. */
  private drop(): void {
    if (!this.cap) return
    this.unpin?.()
    this.unpin = undefined
    dyeBody(this.cap, [])
    wearGear(this.cap, plainDesign(), this.capEl)
    this.cap.root.removeFromParent()
    for (const { mesh } of this.cap.lod.parts()) {
      if (!Array.isArray(mesh.material)) mesh.material.dispose()
      mesh.skeleton.dispose()
    }
    this.standing = null
    this.cap = null
  }

  info() {
    const clip = this.standing && !this.standing.playing ? 'Standing idle' : this.cap?.animator.motion?.shown.clip?.clip.name ?? null
    return { el: this.el, ready: !!this.cap && this.capEl === this.el, clip, tried: this.tried?.id ?? null, drawn: this.drawn, yaw: +this.yaw.toFixed(2) }
  }

  dispose(): void {
    this.gone = true
    this.drop()
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.geometry) return
      m.geometry.dispose()
      for (const x of [m.material].flat()) {
        const map = (x as THREE.MeshBasicMaterial).map ?? ((x as THREE.ShaderMaterial).uniforms?.uMap?.value as THREE.Texture | undefined)
        map?.dispose()
        x.dispose()
      }
    })
    this.key.shadow.dispose()
    this.finishes.dispose()
    this.unlight?.()
    this.renderer?.dispose()
    this.renderer?.forceContextLoss()
  }
}

// Soft occlusion directly underneath each sole, including the unlit foot.
function contact() {
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.53).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: haloTexture(true), color: 0x100b09, transparent: true, depthWrite: false }))
  patch.visible = false
  return patch
}

function haloTexture(shadow = false): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const f = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  f.addColorStop(0, shadow ? '#fff' : 'rgba(255,255,255,.62)')
  f.addColorStop(0.35, shadow ? 'rgba(255,255,255,.88)' : 'rgba(255,255,255,.24)')
  f.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = f
  g.fillRect(0, 0, 256, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
