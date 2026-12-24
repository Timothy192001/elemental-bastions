// One city on the screen, guarded: its renderer draws with as many pixels, shadows and particles as the frames can pay
// for. Everything is put on round a draw and taken off after it, or answered in the renderer's place, so whoever else sets
// these (the city itself, the settings drawer) goes on as before. Numbers only: no step compiles a shader.
import * as THREE from 'three'
import { BUDGET, budgetStep, newBudget, restBudget, stepBudget, type Budget, type BudgetTier } from '../../game/frame-budget.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { Thinner, pixelsFor, type Reading } from './rules.ts'
import type { CityView } from './watch.ts'

/** Cards drawn as many as `instanceCount` says: the drifting motes and the chimneys' smoke. */
const AIR = ['city-motes', 'city-smoke']
/** The kind of card (plume-visuals.ts) that is a light and no particle. */
const GLOW = 4

type Write = (kind: number, ...rest: number[]) => void

export class CityGuard {
  readonly budget: Budget
  readonly view: CityView
  private readonly real: Pick<THREE.WebGLRenderer, 'render' | 'setPixelRatio' | 'setSize'>
  private readonly mine: Pick<THREE.WebGLRenderer, 'render' | 'setPixelRatio' | 'setSize'>
  private readonly undo: (() => void)[] = []
  private readonly size = new THREE.Vector2()
  /** the sharpest the city has asked for, and what it asked for last */
  private top: number
  private asked: number
  private frames = 0
  private drawn = 0
  private wasDrawn = false
  private pool: Plumes | null = null
  private poolOff: (() => void) | null = null

  constructor(view: CityView, quality: BudgetTier) {
    this.view = view
    const { renderer } = view
    this.budget = newBudget(quality)
    this.top = this.asked = renderer.getPixelRatio()
    const real = (this.real = { render: renderer.render, setPixelRatio: renderer.setPixelRatio, setSize: renderer.setSize })
    this.mine = {
      // the city only ever asks for less, and never for it back: heard, and given when the guard lets go
      setPixelRatio: (v) => {
        this.asked = v
        this.top = Math.max(this.top, v)
      },
      // the same size again would only wipe the picture that was just drawn
      setSize: (w, h, style) => {
        const { width, height } = renderer.domElement
        const k = renderer.getPixelRatio()
        renderer.getSize(this.size)
        if (this.size.x === w && this.size.y === h && width === Math.floor(w * k) && height === Math.floor(h * k)) return
        real.setSize.call(renderer, w, h, style)
      },
      render: (scene, camera) => this.draw(scene, camera),
    }
    Object.assign(renderer, this.mine)
    view.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && AIR.includes(o.name)) this.thinAir(o)
    })
  }

  /** False once this city is off the page. */
  get standing(): boolean {
    return this.view.renderer.domElement.isConnected
  }

  /** Once a frame, before or after its draw. `dt`: seconds since the last. `cards`: the raid's pool, null without a raid. */
  frame(dt: number, cards: Plumes | null): void {
    if (cards !== this.pool) this.thinCards(cards)
    const drew = this.frames !== this.drawn
    this.drawn = this.frames
    // (covered by a building's screen, held or being made: such frames say nothing about the device)
    if (drew && this.wasDrawn) stepBudget(this.budget, dt)
    else if (drew) restBudget(this.budget)
    this.wasDrawn = drew
  }

  reading(): Reading {
    const { budget, view } = this
    const s = budgetStep(budget)
    return { by: 'guard', tier: budget.tier, step: budget.step, steps: BUDGET.steps[budget.tier].length, pixels: view.renderer.getPixelRatio(), shadowEvery: this.shadowed ? s.shadowEvery : 0, particles: budget.share, capped: budget.capped > 0 }
  }

  /** The city as it would be without a guard. */
  dispose(): void {
    const { renderer } = this.view
    for (const off of this.undo) off()
    this.poolOff?.()
    this.poolOff = this.pool = null
    for (const k of ['render', 'setPixelRatio', 'setSize'] as const) if (renderer[k] === this.mine[k]) Object.assign(renderer, { [k]: this.real[k] })
    if (this.standing) renderer.setPixelRatio(this.asked)
  }

  private draw(scene: THREE.Object3D, camera: THREE.Camera): void {
    const { real, budget, view: { renderer, sun } } = this
    if (scene !== this.view.scene) return real.render.call(renderer, scene, camera)
    // here, for a new size empties the canvas: between two draws nobody sees that
    const pixels = pixelsFor(budget, this.top)
    if (Math.abs(pixels - renderer.getPixelRatio()) > 1e-3) real.setPixelRatio.call(renderer, pixels)
    const maps = renderer.shadowMap
    // (the map keeps its own view of the sun meanwhile, so shadows lie still; one that was thrown away is drawn at once)
    const skip = maps.autoUpdate && !!sun.shadow.map && this.frames % budgetStep(budget).shadowEvery !== 0
    this.frames++
    if (skip) maps.autoUpdate = false
    try {
      real.render.call(renderer, scene, camera)
    } finally {
      if (skip) maps.autoUpdate = true
    }
  }

  private get shadowed(): boolean {
    const { renderer: { shadowMap }, sun } = this.view
    return shadowMap.enabled && shadowMap.autoUpdate && sun.castShadow && sun.shadow.intensity > 0
  }

  private thinAir(mesh: THREE.Mesh): void {
    const g = mesh.geometry
    if (!(g instanceof THREE.InstancedBufferGeometry) || !Number.isFinite(g.instanceCount)) return
    const { onBeforeRender, onAfterRender } = mesh
    let full = 0
    const before: THREE.Mesh['onBeforeRender'] = (...a) => {
      onBeforeRender.apply(mesh, a)
      full = g.instanceCount
      g.instanceCount = Math.ceil(full * this.budget.share)
    }
    const after: THREE.Mesh['onAfterRender'] = (...a) => {
      g.instanceCount = full
      onAfterRender.apply(mesh, a)
    }
    mesh.onBeforeRender = before
    mesh.onAfterRender = after
    this.undo.push(() => {
      if (mesh.onBeforeRender === before) mesh.onBeforeRender = onBeforeRender
      if (mesh.onAfterRender === after) mesh.onAfterRender = onAfterRender
    })
  }

  /** All of the pool's cards go through its `write`. */
  private thinCards(pool: Plumes | null): void {
    this.poolOff?.()
    this.poolOff = null
    this.pool = pool
    const own = pool as unknown as { write?: Write } | null
    const was = own?.write
    if (!own || !was) return
    const thin = new Thinner()
    const mine: Write = (kind, ...rest) => {
      if (kind === GLOW || thin.pass(this.budget.share)) was.call(pool, kind, ...rest)
    }
    own.write = mine
    this.poolOff = () => {
      // (the class's own shows again)
      if (own.write === mine) delete own.write
    }
  }
}
