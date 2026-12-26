// What a trial looks like: the hero and a sparring partner on a small ring of their own (the walking city keeps its scene
// and hero to itself), the camera beside them and a flash where a blow lands. It only shows; what counts is trials.ts.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { PlayOptions } from '../../audio/combat-audio.ts'
import type { CombatSound } from '../../audio/combat-sounds.ts'
import { applyThemeToCityGroup, createCityThemeKit, disposeThemeKit, markSurface, metricUVs, type CityThemeKit, type SurfaceId } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_COLORS, clamp, toElement, type FactionId } from '../../bases/core/index.ts'
import { createBaseHero, type BaseHero } from '../../bases/hero/index.ts'
import { COMBOS, COMBO_LAST } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import { makeMoveState, resetMove, stepMove } from '../../game/move.ts'
import { easeYaw } from '../../game/smooth.ts'
import { Canyon } from './canyon.ts'
import { FLIP_AIR, isHit, type Judgement, type Run, type TrialId } from './trials.ts'

const STAGE = {
  /** the two stand this far apart (m) */
  gap: 1.35,
  /** a sweep comes this long after the jump's beat (s): the feet are off the ground by then */
  under: 0.17,
  /** seconds a parried partner, and one struck by a finisher or a counter, is out of it */
  parried: 0.5,
  struck: 0.75,
  guard: 0.4,
  turn: 11,
  flashes: 5,
  camera: 6,
  /** the shadow map's side (pixels), and half the box round the ring it covers (m): a centimetre and a half a pixel */
  shadow: { light: 1024, full: 2048, half: 7 },
  /** the canyon's day: a strong low sun from the side and little light from all round, so everything has a dark side */
  sun: { colour: 0xffe2b4, intensity: 4.4, at: [-7, 7.4, 4.2] },
  sky: { colour: 0xb8d2f4, ground: 0x9a7448, intensity: 0.55, env: 0.24 },
  /** milliseconds the ring waits for the ground's pictures */
  patience: 2500,
} as const

export interface StageOptions {
  faction: FactionId
  canvas: HTMLCanvasElement
  /** touch devices and Low: fewer pixels and a smaller shadow map */
  light: boolean
  sound(id: CombatSound, o?: PlayOptions): void
}

const smooth = (u: number): number => {
  const t = clamp(u, 0, 1)
  return t * t * (3 - 2 * t)
}

/** One of the two: where they stand and what they are doing. */
class Figure {
  readonly hero: BaseHero
  x: number
  yaw: number
  step = -1
  t = 0
  guard = 0
  stagger = 0

  constructor(hero: BaseHero, side: 1 | -1) {
    this.hero = hero
    this.x = (side * STAGE.gap) / 2
    this.yaw = (-side * Math.PI) / 2
    Object.assign(hero.state, { calm: false, foeDist: 2 })
  }

  strike(step: number, t = 0): void {
    this.step = step
    this.t = t
    this.guard = 0
  }

  /** `light`: a hit that is shaken off; else out of it for `seconds`. */
  hurt(seconds: number): void {
    const s = this.hero.state
    this.step = -1
    this.guard = 0
    s.hitSide = 'front'
    s.hitWeight = 0.6
    if (seconds > 0) {
      this.stagger = seconds
      s.staggerLen = seconds
      s.staggers++
    } else s.hits++
  }

  pose(dt: number, y: number): void {
    const { state: s, root, look } = this.hero
    this.guard = Math.max(0, this.guard - dt)
    this.stagger = Math.max(0, this.stagger - dt)
    s.blocking = this.guard > 0 && this.step < 0
    s.staggered = this.stagger > 0
    s.comboStep = this.step
    s.comboT = this.t
    if (this.step >= 0) s.comboDur = COMBOS[look.outfit.element][this.step].dur
    root.position.set(this.x, y, 0)
    root.rotation.y = this.yaw
    this.hero.update(dt, 0)
  }
}

/** The ring, two gate posts with the faction's banners and the training posts, merged by surface. */
function buildYard(kit: CityThemeKit): THREE.Group {
  const parts = new Map<SurfaceId, THREE.BufferGeometry[]>()
  const add = (s: SurfaceId, g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0): void => {
    const flat = g.index ? g.toNonIndexed() : g
    metricUVs(flat, s)
    flat.rotateY(yaw).translate(x, y, z)
    parts.set(s, [...(parts.get(s) ?? []), flat])
  }
  add('timber', new THREE.BoxGeometry(8.4, 0.16, 6.4), 0, -0.08, 0)
  for (const x of [-4.2, 4.2]) add('basalt', new THREE.BoxGeometry(0.22, 0.4, 6.8), x, -0.14, 0)
  for (const z of [-3.2, 3.2]) add('basalt', new THREE.BoxGeometry(8.6, 0.4, 0.22), 0, -0.14, z)
  for (const x of [-4.3, 4.3]) {
    add('masonry', new THREE.BoxGeometry(1.1, 1, 1.1), x, 0.1, -7.6)
    add('masonry', new THREE.BoxGeometry(0.8, 3.6, 0.8), x, 1.9, -7.6)
    add('roofTile', new THREE.ConeGeometry(0.86, 0.5, 4).rotateY(Math.PI / 4), x, 3.95, -7.6)
    add('timber', new THREE.CylinderGeometry(0.05, 0.05, 1.3, 8).rotateZ(Math.PI / 2), x, 3.25, -7.1)
    add('cloth', new THREE.BoxGeometry(1, 2.1, 0.03), x, 2.2, -7.08)
  }
  // training posts behind the ring: a foot, a trunk with two arms, and a padded chest
  for (const x of [-6.4, -2.2, 2.2, 6.4]) {
    add('masonry', new THREE.CylinderGeometry(0.36, 0.42, 0.5, 12), x, -0.14, -5.6)
    add('timber', new THREE.CylinderGeometry(0.1, 0.12, 1.8, 10), x, 0.86, -5.6)
    add('timber', new THREE.CylinderGeometry(0.045, 0.045, 1.2, 8).rotateZ(Math.PI / 2), x, 1.42, -5.6)
    add('cloth', new THREE.CapsuleGeometry(0.22, 0.42, 5, 14), x, 1.15, -5.6)
  }
  const group = new THREE.Group()
  for (const [surface, list] of parts) {
    const mesh = markSurface(new THREE.Mesh(mergeGeometries(list)), surface)
    for (const g of list) g.dispose()
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  applyThemeToCityGroup(group, kit)
  return group
}

/** A soft round spot for the flashes. */
function spot(): THREE.DataTexture {
  const n = 32
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const d = Math.hypot(((i % n) + 0.5) / n - 0.5, (Math.floor(i / n) + 0.5) / n - 0.5) * 2
    data.set([255, 255, 255, 255 * smooth(1 - d) ** 2], i * 4)
  }
  const t = new THREE.DataTexture(data, n, n)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** Haze at the wall, clear above it. */
function sky(): THREE.DataTexture {
  const n = 64
  const data = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    const k = smooth((i / n - 0.45) / 0.55)
    data.set([201 - 90 * k, 183 - 32 * k, 154 + 34 * k, 255], i * 4)
  }
  const t = new THREE.DataTexture(data, 1, n)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** The hero's fighter or its movements could not be had: null. Throws where there is no picture. */
export async function makeStage(o: StageOptions): Promise<Stage | null> {
  const hero = await createBaseHero(o.faction, null)
  const partner = hero && (await createBaseHero(o.faction, { accent: 'slate', hair: 'ash' }))
  if (!hero || !partner) {
    hero?.dispose()
    return null
  }
  let stage: Stage
  try {
    stage = new Stage(o, hero, partner)
  } catch (e) {
    hero.dispose()
    partner.dispose()
    throw e
  }
  await stage.compile()
  return stage
}

export class Stage {
  private readonly o: StageOptions
  private readonly el: ElementId
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80)
  private readonly kit: CityThemeKit
  private readonly yard: THREE.Group
  private readonly canyon: Canyon
  private readonly sun = new THREE.DirectionalLight(STAGE.sun.colour, STAGE.sun.intensity)
  private readonly env: THREE.WebGLRenderTarget
  private readonly me: Figure
  private readonly foe: Figure
  private readonly mv = makeMoveState()
  private readonly map = spot()
  private readonly sky = sky()
  /** under the player's feet: after a flip the two have changed sides */
  private readonly mark: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private readonly flashes: { sprite: THREE.Sprite; t: number; size: number }[]
  private readonly eye = new THREE.Vector3()
  private readonly aim = new THREE.Vector3()
  private readonly wantEye = new THREE.Vector3()
  private readonly wantAim = new THREE.Vector3()
  private run: Run | null = null
  private trial: TrialId = 'parry'
  /** the attack of the partner's that is under way: its beat, when it lands, and how it was answered */
  private swing: { beat: number; at: number; ok: boolean | null } | null = null
  /** the last attack begun, so that none comes twice */
  private swung = -1
  private leap = false
  /** the way over the partner: seconds into it (-1 none), and from where */
  private over = -1
  private from = 0
  private hitDone = true
  private gone = false

  constructor(o: StageOptions, hero: BaseHero, partner: BaseHero) {
    this.o = o
    this.el = toElement(o.faction)
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true })
    const { renderer, scene, sun } = this
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    this.env = pmrem.fromScene(room, 0.04)
    room.dispose()
    pmrem.dispose()
    scene.environment = this.env.texture
    scene.environmentIntensity = STAGE.sky.env
    scene.background = this.sky
    scene.fog = new THREE.Fog(0xd9c4a4, 14, 62)
    const { accent } = FACTION_COLORS[o.faction]
    this.kit = createCityThemeKit(o.faction)
    this.yard = buildYard(this.kit)
    this.canyon = new Canyon(o.light ? 4 : 8)
    const { half } = STAGE.shadow
    sun.position.set(...STAGE.sun.at)
    // (on phones too: two fighters on one small ring are what a shadow map is for)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(o.light ? STAGE.shadow.light : STAGE.shadow.full)
    sun.shadow.normalBias = 0.02
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 26 })
    this.me = new Figure(hero, -1)
    this.foe = new Figure(partner, 1)
    this.mark = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.46, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.85, depthWrite: false }),
    )
    this.flashes = Array.from({ length: STAGE.flashes }, () => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, color: accent, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
      sprite.visible = false
      return { sprite, t: 1, size: 1 }
    })
    scene.add(this.yard, this.canyon.group, sun, new THREE.HemisphereLight(STAGE.sky.colour, STAGE.sky.ground, STAGE.sky.intensity), hero.root, partner.root, this.mark, ...this.flashes.map((f) => f.sprite))
    this.look(0)
    this.fit()
  }

  async compile(): Promise<void> {
    await Promise.all([this.kit.warm(), Promise.race([this.canyon.ready, new Promise((r) => setTimeout(r, STAGE.patience))])])
    this.update(1 / 60)
    if (!this.gone) await this.renderer.compileAsync(this.scene, this.camera)
  }

  fit(): void {
    const w = innerWidth
    const h = Math.max(1, innerHeight)
    this.renderer.setPixelRatio(Math.min(this.o.light ? 1.25 : 2, devicePixelRatio || 1))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** A run begins (or null: the two only stand there). */
  set(run: Run | null, trial: TrialId = this.trial): void {
    this.run = run
    this.trial = trial
    this.swing = null
    this.swung = -1
    this.leap = false
    this.over = -1
    this.hitDone = true
    resetMove(this.mv)
    for (const f of [this.me, this.foe]) {
      f.step = -1
      f.guard = f.stagger = 0
    }
    if (!run) return
    // (from the left again, whatever the last flip left behind)
    this.me.x = -STAGE.gap / 2
    this.foe.x = STAGE.gap / 2
    this.me.yaw = Math.PI / 2
    this.foe.yaw = -Math.PI / 2
  }

  celebrate(): void {
    this.me.hero.strike('victory')
  }

  /** A press or a beat that went by, as it was judged. */
  judged(run: Run, j: Judgement, pressed: boolean): void {
    const b = run.beats[j.beat]
    const ok = isHit(j.verdict)
    const { sound } = this.o
    if (this.swing?.beat === j.beat) this.swing.ok = ok
    if (b.act === 'block') {
      if (pressed) this.me.guard = STAGE.guard
    } else if (b.act === 'strike' && pressed) {
      const step = this.trial === 'flip' ? COMBO_LAST : b.step
      this.me.strike(step)
      this.hitDone = !ok
      sound(COMBOS[this.el][step].limb === 'foot' ? 'kick-swish' : 'punch-swish')
    } else if (b.act === 'jump' && ok) this.leap = true
  }

  // ---- once a frame ----

  update(dt: number): void {
    if (this.gone || !(dt > 0)) return
    if (this.run) this.partner(this.run)
    this.blows(dt)
    const air = this.jump(dt)
    // the two face each other; nobody turns in the air
    const { me, foe } = this
    if (!air) {
      const side = foe.x >= me.x ? 1 : -1
      me.yaw = easeYaw(me.yaw, (side * Math.PI) / 2, dt, STAGE.turn)
      if (foe.step < 0) foe.yaw = easeYaw(foe.yaw, (-side * Math.PI) / 2, dt, STAGE.turn * 0.6)
    }
    me.pose(dt, this.mv.y)
    foe.pose(dt, 0)
    this.mark.position.set(me.x, 0.015, 0)
    for (const f of this.flashes) {
      if (!f.sprite.visible) continue
      f.t += dt / 0.24
      f.sprite.visible = f.t < 1
      f.sprite.scale.setScalar(f.size * (0.5 + f.t))
      f.sprite.material.opacity = 1 - f.t
    }
    this.look(dt)
  }

  draw(): void {
    if (!this.gone) this.renderer.render(this.scene, this.camera)
  }

  /** The partner's attacks are drawn from the run's own clock: the blow lands on its beat whatever the frame rate. */
  private partner(run: Run): void {
    const { foe, me } = this
    const { sound } = this.o
    if (this.trial === 'flow') {
      const next = run.beats[run.next]
      if (next && next.at - run.t < 0.9 && !foe.stagger) foe.guard = Math.max(foe.guard, 0.2)
      return
    }
    const sweep = this.trial === 'flip'
    if (!this.swing) {
      const i = run.beats.findIndex((b, n) => n > this.swung && n >= run.next && (!sweep || b.step === 0))
      const b = run.beats[i]
      const at = b ? b.at + (sweep ? STAGE.under : 0) : Infinity
      if (at - run.t > (sweep ? 0.9 : (b?.show ?? 0))) return
      this.swing = { beat: i, at, ok: null }
      this.swung = i
      foe.strike(sweep ? 2 : b.step)
      sound('punch-swish', { gain: 0.35, size: 1.3 })
    }
    const w = this.swing
    const beat = run.beats[w.beat]
    const h = COMBOS[this.el][foe.step < 0 ? 0 : foe.step]
    const left = w.at - run.t
    if (left > 0) {
      foe.t = h.hitAt * (1 - left / (sweep ? 0.9 : beat.show))
      return
    }
    foe.t = h.hitAt - left
    if (w.ok !== null) {
      if (w.ok && !sweep) {
        me.hero.state.parries++
        foe.hurt(STAGE.parried)
        sound(`parry-${this.el}`)
        this.flash(me.x + (foe.x - me.x) * 0.45, 1.35, 1.5)
      } else if (!w.ok) {
        me.hurt(0)
        sound('hit-heavy', { gain: 0.8 })
        this.flash(me.x, 1.25, 0.8)
      }
      w.ok = null
      w.beat = -1
      if (foe.step < 0) this.swing = null
    }
    if (foe.t >= h.dur || foe.step < 0) {
      foe.step = -1
      this.swing = null
    }
  }

  private blows(dt: number): void {
    const { me, foe } = this
    if (me.step < 0) return
    const h = COMBOS[this.el][me.step]
    me.t += dt
    if (!this.hitDone && me.t >= h.hitAt) {
      this.hitDone = true
      const last = me.step === COMBO_LAST
      if (last) foe.hurt(STAGE.struck)
      else foe.hero.state.guardHits++
      this.o.sound(last ? `finish-${this.el}` : h.limb === 'foot' ? 'hit-heavy' : 'hit-thud')
      this.flash(foe.x + (me.x - foe.x) * 0.3, h.limb === 'foot' ? 1.15 : 1.35, last ? 2.6 : 1.2)
    }
    if (me.t >= h.dur) me.step = -1
  }

  /** The game's own jump, boost and flip; the flip carries the hero over the partner. True while in the air. */
  private jump(dt: number): boolean {
    const { mv, me, foe } = this
    const { sound } = this.o
    const side = foe.x >= me.x ? 1 : -1
    stepMove(mv, { wantX: 0, wantZ: 0, jump: this.leap, dodge: false, faceX: side, faceZ: 0, flip: 'front', flight: null }, dt)
    this.leap = false
    if (mv.doubleJumped) {
      sound(`boost-${this.el}`)
      this.flash(me.x, mv.y + 0.1, 1.8)
    }
    if (mv.flipped) {
      this.over = 0
      this.from = me.x
      sound(`flip-${this.el}`)
      sound('flip-whip', { whip: 'front' })
    }
    if (this.over >= 0) {
      this.over += dt
      const k = smooth(this.over / (FLIP_AIR * 0.92))
      me.x = this.from + (foe.x + Math.sign(foe.x - this.from) * STAGE.gap - this.from) * k
      if (mv.landed || k >= 1) this.over = -1
    }
    if (mv.landed) sound('hit-thud', { size: 0.6, gain: 0.5 })
    Object.assign(me.hero.state, {
      grounded: mv.grounded, vy: mv.vy, height: mv.y, jumped: mv.jumped, doubleJumped: mv.doubleJumped, flipped: mv.flipped, flipDir: mv.flipDir,
      landed: mv.landed, heavyLanding: mv.landImpact >= 1, crouching: mv.crouchT >= 0, landImpact: mv.landImpact, landKind: mv.landKind, landFall: mv.landFall,
    })
    return !mv.grounded
  }

  private flash(x: number, y: number, size: number): void {
    const f = this.flashes.reduce((a, b) => (b.t > a.t ? b : a))
    f.t = 0
    f.size = size
    f.sprite.position.set(x, y, 0.35)
    f.sprite.visible = true
  }

  private look(dt: number): void {
    const { me, foe, camera } = this
    const mid = (me.x + foe.x) / 2
    const flip = this.trial === 'flip' && !!this.run
    // (upright the picture is narrow: further back)
    const back = clamp(1.25 / camera.aspect, 1, 2)
    // (a flip tops out near 4 m: feet and head stay in the picture, under the track)
    this.wantEye.set(mid - 0.9, flip ? 2.4 : 1.65, (flip ? 9.2 : 4.6) * back)
    this.wantAim.set(mid, flip ? 3 : 1.05, 0)
    const k = dt > 0 ? 1 - Math.exp(-STAGE.camera * dt) : 1
    this.eye.lerp(this.wantEye, k)
    this.aim.lerp(this.wantAim, k)
    camera.position.copy(this.eye)
    camera.lookAt(this.aim)
  }

  /** For checks. */
  info() {
    const { me, foe, mv } = this
    return { me: { x: me.x, y: mv.y, step: me.step, guard: me.guard > 0, hits: me.hero.state.hits, parries: me.hero.state.parries }, foe: { x: foe.x, step: foe.step, t: foe.t, staggers: foe.hero.state.staggers, guardHits: foe.hero.state.guardHits }, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.me.hero.dispose()
    this.foe.hero.dispose()
    this.yard.traverse((o) => {
      ;(o as THREE.Mesh).geometry?.dispose()
    })
    this.canyon.dispose()
    disposeThemeKit(this.kit)
    for (const f of this.flashes) f.sprite.material.dispose()
    this.map.dispose()
    this.sky.dispose()
    this.mark.geometry.dispose()
    this.mark.material.dispose()
    this.sun.shadow.map?.dispose()
    this.env.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
