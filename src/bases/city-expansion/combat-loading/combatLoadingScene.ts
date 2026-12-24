// The animated fight behind the loading bar: a small WebGL2 renderer of its own (no Three.js, no files), so it starts
// in a few milliseconds and can run inside a worker (`sceneWorker.ts`), where it keeps moving while the page is busy
// building the city. What happens when is `choreography.ts`; shapes `sceneGeometry.ts`; looks `sceneShaders.ts`.
import { FIGHT, PARTS_N, WARRIORS, fightAt, figureAt, type V3, type Warrior } from './choreography.ts'
import { NOISE_SIZE, fortressMesh, noisePixels, splinterMesh, splinters, warriorMesh, type Mesh } from './sceneGeometry.ts'
import * as GLSL from './sceneShaders.ts'

export interface SceneOptions {
  /** a phone or tablet: fewer pixels and particles */
  touch: boolean
  /** the player asked for less motion: slow, with no shake, shock or lightning */
  calm: boolean
}

export interface SceneStats {
  frames: number
  /** milliseconds between frames, lately */
  gap: number
  /** milliseconds a frame takes to describe to the graphics card */
  cost: number
  /** the picture's size against the screen's */
  scale: number
  /** milliseconds from nothing to ready */
  startup: number
}

/** Pixels: how sharp at most, and what a slow device may give up. */
export const PIXELS = { dpr: { touch: 1.5, desktop: 1.5 }, most: { touch: 1.1e6, desktop: 2.4e6 }, floor: 0.55, step: 0.82, slow: 20, settle: 45 } as const
const MOTES = { desktop: [230, 210, 190, 210, 26, 26, 26], touch: [130, 120, 110, 130, 16, 16, 14] } as const

const LOOK: Record<Warrior, { cloth: V3; cloak: V3; trim: V3; seed: number }> = {
  flame: { cloth: [0.3, 0.032, 0.024], cloak: [0.13, 0.018, 0.018], trim: [0.75, 0.4, 0.12], seed: 0.13 },
  tide: { cloth: [0.035, 0.12, 0.3], cloak: [0.016, 0.045, 0.13], trim: [0.55, 0.68, 0.76], seed: 0.42 },
  stone: { cloth: [0.075, 0.13, 0.05], cloak: [0.05, 0.065, 0.03], trim: [0.55, 0.42, 0.17], seed: 0.67 },
  gale: { cloth: [0.34, 0.27, 0.17], cloak: [0.2, 0.13, 0.06], trim: [0.72, 0.6, 0.34], seed: 0.91 },
}

/** How the fight is framed on a screen: how far back, how much drawn together, and how far up (to clear the bar). */
export function framing(width: number, height: number) {
  const aspect = width / Math.max(1, height)
  const wide = Math.max(0, Math.min(1, (aspect - 0.5) / 0.75))
  const tan = 0.32
  const need = 3.75 + wide * 2.05
  return {
    aspect,
    tan,
    spread: 0.66 + 0.34 * wide,
    back: Math.max(12.6, need / (aspect * tan)),
    up: 0.1 + Math.min(0.2, 58 / Math.max(200, height)),
  }
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

interface Program {
  use(): void
  f(name: string, ...v: number[]): void
  m(name: string, v: Float32Array): void
  v4(name: string, v: Float32Array): void
  gl: WebGLProgram
}

interface Target {
  fbo: WebGLFramebuffer
  tex: WebGLTexture
  w: number
  h: number
}

interface Shape {
  vao: WebGLVertexArrayObject
  count: number
}

export class CombatScene {
  readonly stats: SceneStats = { frames: 0, gap: 0, cost: 0, scale: 1, startup: 0 }
  private gl: WebGL2RenderingContext
  private opt: SceneOptions
  private programs: Record<'sky' | 'stone' | 'warrior' | 'shard' | 'flow' | 'mote' | 'bright' | 'blur' | 'composite', Program>
  private shapes: Record<'stone' | 'warrior' | 'shard' | 'flow' | 'none', Shape>
  private shardData: WebGLBuffer
  private shardCount = 0
  private spread = -1
  private noise: WebGLTexture
  private hdr: boolean
  private msaa: { fbo: WebGLFramebuffer; color: WebGLRenderbuffer; depth: WebGLRenderbuffer } | null = null
  private scene: Target | null = null
  private quarter: Target[] = []
  private size = { w: 0, h: 0 }
  private time: number = FIGHT.open
  private began = -1
  private last = -1
  private slow = { n: 0, sum: 0, before: 0, locked: false }
  private bodies = WARRIORS.map(() => new Float32Array(PARTS_N * 12))
  private view = new Float32Array(16)
  private proj = new Float32Array(16)

  /** Throws when the device has no WebGL2. */
  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, opt: SceneOptions) {
    const t0 = performance.now()
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('no WebGL2')
    this.gl = gl
    this.opt = opt
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'))
    this.programs = this.build({
      sky: [GLSL.SKY_VS, GLSL.SKY_FS],
      stone: [GLSL.STONE_VS, GLSL.STONE_FS],
      warrior: [GLSL.WARRIOR_VS, GLSL.WARRIOR_FS],
      shard: [GLSL.SHARD_VS, GLSL.SHARD_FS],
      flow: [GLSL.FLOW_VS, GLSL.FLOW_FS],
      mote: [GLSL.MOTE_VS, GLSL.MOTE_FS],
      bright: [GLSL.SKY_VS, GLSL.BRIGHT_FS],
      blur: [GLSL.SKY_VS, GLSL.BLUR_FS],
      composite: [GLSL.SKY_VS, GLSL.COMPOSITE_FS],
    })
    this.noise = this.texture(gl.REPEAT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels())
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    this.shapes = {
      stone: this.shape(fortressMesh()),
      warrior: this.shape(warriorMesh()),
      shard: this.shape(splinterMesh()),
      flow: this.shape(ribbon(opt.touch ? 56 : 88)),
      none: { vao: gl.createVertexArray() as WebGLVertexArrayObject, count: 0 },
    }
    // the splinters: one shape, drawn once for each entry
    this.shardData = gl.createBuffer() as WebGLBuffer
    gl.bindVertexArray(this.shapes.shard.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shardData)
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i + 1)
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, 48, i * 16)
      gl.vertexAttribDivisor(i + 1, 1)
    }
    gl.bindVertexArray(null)
    this.stats.startup = performance.now() - t0
  }

  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void {
    const o = this.opt.touch ? 'touch' : 'desktop'
    const dpr = Math.min(devicePixelRatio || 1, PIXELS.dpr[o])
    const fit = Math.min(1, Math.sqrt(PIXELS.most[o] / Math.max(1, cssWidth * cssHeight * dpr * dpr)))
    const w = Math.max(2, Math.round(cssWidth * dpr * fit))
    const h = Math.max(2, Math.round(cssHeight * dpr * fit))
    if (w === this.size.w && h === this.size.h) return
    this.size = { w, h }
    this.css = [cssWidth, cssHeight]
    this.gl.canvas.width = w
    this.gl.canvas.height = h
    this.makeTargets()
  }

  /** What the fight is drawn into, at the size the device can manage. The canvas itself keeps its size: a worker's
   *  canvas that changes size shows nothing new until the page's own thread has a moment. */
  private makeTargets(): void {
    const gl = this.gl
    const w = Math.max(2, Math.round(this.size.w * this.stats.scale))
    const h = Math.max(2, Math.round(this.size.h * this.stats.scale))
    this.dropTargets()
    const format = this.hdr ? gl.RGBA16F : gl.RGBA8
    this.scene = this.target(w, h)
    const q = [Math.max(2, w >> 2), Math.max(2, h >> 2)]
    this.quarter = [this.target(q[0], q[1]), this.target(q[0], q[1])]
    const most = (gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0
    const samples = Math.min(4, most)
    const fbo = gl.createFramebuffer() as WebGLFramebuffer
    const color = gl.createRenderbuffer() as WebGLRenderbuffer
    const depth = gl.createRenderbuffer() as WebGLRenderbuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.bindRenderbuffer(gl.RENDERBUFFER, color)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color)
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
    this.msaa = { fbo, color, depth }
  }
  private css: [number, number] = [1, 1]

  /** Draw the next frame; `now` in milliseconds. `at` holds the fight at one moment (pictures, tests). */
  frame(now: number, at?: number): void {
    if (this.began < 0) this.began = now
    const gap = this.last < 0 ? 16 : now - this.last
    this.last = now
    this.time = at ?? this.time + Math.min(0.05, gap / 1000) * (this.opt.calm ? 0.3 : 1)
    this.govern(gap)
    const t0 = performance.now()
    this.draw(this.time, at === undefined ? Math.min(1, (now - this.began) / 260 + 0.02) : 1)
    this.stats.cost += (performance.now() - t0 - this.stats.cost) * 0.1
    this.stats.frames++
  }

  dispose(): void {
    this.dropTargets()
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }

  get lost(): boolean {
    return this.gl.isContextLost()
  }

  /** Slow frames cost pixels, never a shader: smaller until it runs smoothly, and back if pixels were not the trouble. */
  private govern(gap: number): void {
    const s = this.slow
    if (gap > 250 || this.stats.frames < 10) return
    this.stats.gap += (gap - this.stats.gap) * 0.08
    if (s.locked) return
    s.sum += gap
    if (++s.n < PIXELS.settle) return
    const mean = s.sum / s.n
    s.n = s.sum = 0
    let to = this.stats.scale
    if (s.before > 0 && mean > s.before * 0.93) {
      to = Math.min(1, to / PIXELS.step)
      s.locked = true
    } else if (mean > PIXELS.slow && to * PIXELS.step >= PIXELS.floor) {
      s.before = mean
      to *= PIXELS.step
    } else s.before = 0
    if (to === this.stats.scale) return
    this.stats.scale = to
    this.makeTargets()
  }

  private draw(time: number, shown: number): void {
    const gl = this.gl
    const { scene, msaa } = this
    if (!scene || !msaa || gl.isContextLost()) return
    const calm = this.opt.calm
    const look = framing(this.css[0], this.css[1])
    const fight = fightAt(time)
    if (calm) fight.bolt = fight.shake = fight.shock = 0
    if (look.spread !== this.spread) {
      this.spread = look.spread
      const data = splinters(look.spread)
      this.shardCount = data.length / 12
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shardData)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    }

    // the camera: a slow drift across the rampart, a push in towards the clash, a jolt when it lands
    const drift = Math.sin(time * 0.13 - 0.5)
    const jolt = fight.shake * fight.shake * 0.085
    const eye: V3 = [
      drift * 1.7 + jolt * Math.sin(time * 71),
      2.05 + 0.35 * Math.sin(time * 0.17) + jolt * Math.sin(time * 83 + 1),
      look.back - 0.45 * Math.sin(time * 0.21) - (calm ? 0 : 0.5 * fight.hit),
    ]
    const aim: V3 = [drift * 0.35, 2.15, 0]
    const back = unit([eye[0] - aim[0], eye[1] - aim[1], eye[2] - aim[2]])
    const tilt = 0.012 * Math.sin(time * 0.23) + jolt * 0.12 * Math.sin(time * 61)
    const right = unit(cross([Math.sin(tilt), Math.cos(tilt), 0], back))
    const top = cross(back, right)
    const at = (a: V3) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2])
    this.view.set([right[0], top[0], back[0], 0, right[1], top[1], back[1], 0, right[2], top[2], back[2], 0, at(right), at(top), at(back), 1])
    const near = 0.5
    const far = 140
    const [hw, hh] = [look.tan * look.aspect, look.tan]
    this.proj.set([1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, 0, -look.up, -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0])
    const onPicture = (p: V3, w = 1): [number, number] => {
      const v = [right, top, back].map((a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2] + at(a) * w)
      return [(v[0] / -v[2] / hw) * 0.5 + 0.5, (v[1] / -v[2] / hh + look.up) * 0.5 + 0.5]
    }

    const figures = WARRIORS.map((who, i) => figureAt(who, time, look.spread, this.bodies[i]))
    const [flame, tide] = figures
    const hit: V3 = lerp3(flame.hands, tide.hands, 0.49 + 0.04 * Math.sin(time * 2.7))
    hit[1] += 0.12
    const fireTip = fight.flame.head
    const flameMid: V3 = [flame.hands[0] * 0.55 + hit[0] * 0.45, Math.max(flame.hands[1], hit[1]) + 0.55, hit[2] + 0.5]
    const tideMid: V3 = [tide.hands[0] * 0.5 + hit[0] * 0.5, Math.min(tide.hands[1], hit[1]) - 0.75, hit[2] + 0.35]
    const flick = 0.85 + 0.15 * Math.sin(time * 23) * Math.sin(time * 14.3)
    const gather = (k: number) => Math.max(k, 0.2 + 0.12 * Math.sin(time * 4))
    const fp = lerp3(flame.hands, hit, fireTip * 0.6)
    const tp = lerp3(tide.hands, hit, fight.tide.head * 0.55)

    const wind = fight.gale.power
    const common = (p: Program) => {
      p.use()
      p.m('uView', this.view)
      p.m('uProj', this.proj)
      p.f('uCam', ...eye)
      p.f('uTime', time)
      const f = gather(fight.flame.power) * flick
      p.f('uFireP', ...fp)
      p.f('uFireC', 4.6 * f, 1.5 * f, 0.3 * f)
      const w = gather(fight.tide.power)
      p.f('uTideP', ...tp)
      p.f('uTideC', 0.25 * w, 1.15 * w, 2.3 * w)
      p.f('uHitP', ...hit)
      p.f('uHitC', 7.5 * fight.hit, 5 * fight.hit, 3.6 * fight.hit)
      p.f('uBolt', fight.bolt)
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa.fbo)
    gl.viewport(0, 0, scene.w, scene.h)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.noise)
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.clear(gl.DEPTH_BUFFER_BIT)

    const P = this.programs
    common(P.sky)
    P.sky.f('uLens', hw, hh, look.up, 0.3 * look.aspect * 0.5)
    P.sky.m('uBasis', new Float32Array([...right, ...top, ...back]))
    this.fill()

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    common(P.stone)
    this.mesh(this.shapes.stone)

    common(P.shard)
    P.shard.f('uGrow', fight.erupt, fight.tide.power, fight.burstAge, wind)
    P.shard.f('uTa', ...tide.hands)
    P.shard.f('uTb', ...tideMid)
    P.shard.f('uTc', ...hit)
    P.shard.f('uIceHead', fight.tide.head)
    this.mesh(this.shapes.shard, this.shardCount)

    common(P.warrior)
    WARRIORS.forEach((who, i) => {
      const l = LOOK[who]
      P.warrior.v4('uJ', this.bodies[i])
      P.warrior.f('uSide', ...figures[i].side)
      P.warrior.f('uSeed', l.seed)
      P.warrior.f('uCloth', ...l.cloth)
      P.warrior.f('uCloak', ...l.cloak)
      P.warrior.f('uTrim', ...l.trim)
      this.mesh(this.shapes.warrior)
    })

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    const counts = MOTES[this.opt.touch ? 'touch' : 'desktop']
    const motes = (kind: number, a: V3, b: V3, c: V3, head: number, power: number) => {
      if (power <= 0.01) return
      common(P.mote)
      P.mote.f('uA', ...a)
      P.mote.f('uB', ...b)
      P.mote.f('uC', ...c)
      P.mote.f('uMote', kind, head, power, wind)
      gl.bindVertexArray(this.shapes.none.vao)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, counts[kind])
    }
    const flow = (kind: number, a: V3, b: V3, c: V3, head: number, power: number, width: number, strands: number) => {
      if (power <= 0.01) return
      common(P.flow)
      P.flow.f('uA', ...a)
      P.flow.f('uB', ...b)
      P.flow.f('uC', ...c)
      P.flow.f('uFlow', kind, head, power, width)
      this.mesh(this.shapes.flow, strands)
    }
    motes(4, hit, hit, hit, 1, 1)
    // the surge under Tide: a wave that climbs out of the breach, over the rampart's lip, and feeds the stream
    const deep: V3 = [0.9, -4.2, 3.4]
    const crest: V3 = [5.6 * look.spread, 0.1, 3]
    const curl: V3 = [tide.hands[0] + 0.35, tide.hands[1] + 0.85, tide.hands[2] - 1.6]
    flow(1, deep, crest, curl, Math.min(1.05, fight.tide.head * 1.25), fight.tide.power * 0.95, 0.34, 7)
    motes(2, deep, crest, curl, fight.tide.head, fight.tide.power)
    flow(1, tide.hands, tideMid, hit, fight.tide.head, fight.tide.power, 0.27, 6)
    motes(2, tide.hands, tideMid, hit, fight.tide.head, fight.tide.power)
    // Flame's arc: a crescent swung up from behind, and the jet out of the hand
    const heel: V3 = [flame.hands[0] - 1.9 * look.spread, flame.hands[1] - 1.35, flame.hands[2] - 0.7]
    const over: V3 = [flame.hands[0] - 0.9 * look.spread, flame.hands[1] + 1.75, flame.hands[2] - 0.2]
    flow(0, heel, over, hit, fireTip, fight.flame.power * 0.9, 0.42, 5)
    flow(0, flame.hands, flameMid, hit, fireTip, fight.flame.power, 0.36, 7)
    motes(1, flame.hands, flameMid, hit, fireTip, fight.flame.power)
    motes(5, hit, hit, hit, 1, fight.hit)
    motes(3, hit, hit, hit, 1, Math.min(1.3, fight.hit))
    // Gale's spiral runs from its hands across the whole field
    const g = figures[3].hands
    flow(2, [g[0] + 0.6, g[1], g[2]], [1.2, 0.9, 1.6], [-8 * look.spread, 3.9, -0.6], fight.gale.cross, wind, 0.13, this.opt.touch ? 14 : 22)
    motes(0, hit, hit, hit, 1, 1)
    motes(6, hit, hit, hit, 1, 1)
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fbo)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.fbo)
    gl.blitFramebuffer(0, 0, scene.w, scene.h, 0, 0, scene.w, scene.h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT])

    // the glow and the god-rays, at a quarter of the size
    const sun = onPicture([0.1, 0.13, -1], 0)
    const [q0, q1] = this.quarter
    const pass = (p: Program, from: Target, to: Target | null, set: () => void) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fbo ?? null)
      gl.viewport(0, 0, to?.w ?? this.size.w, to?.h ?? this.size.h)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, from.tex)
      p.use()
      set()
      this.fill()
    }
    pass(P.bright, scene, q0, () => {})
    pass(P.blur, q0, q1, () => {
      P.blur.f('uDir', 1 / q0.w, 0, ...sun)
      P.blur.f('uRays', 1)
    })
    pass(P.blur, q1, q0, () => {
      P.blur.f('uDir', 0, 1 / q0.h, ...sun)
      P.blur.f('uRays', 0)
    })
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, q0.tex)
    const mid = onPicture(hit)
    const shock = fight.shock * Math.exp(-fight.shockAge * 2.6)
    pass(P.composite, scene, null, () => {
      P.composite.f('uShock', ...mid, fight.shockAge * 1.05 * (12.6 / look.back), shock)
      P.composite.f('uFlare', ...mid, fight.hit * (calm ? 0.2 : 0.45), look.aspect)
      P.composite.f('uSunAt', ...sun, shown, (time * 61) % 17)
    })
  }

  private fill(): void {
    this.gl.bindVertexArray(this.shapes.none.vao)
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3)
  }

  private mesh(s: Shape, copies = 0): void {
    const gl = this.gl
    gl.bindVertexArray(s.vao)
    if (copies > 0) gl.drawElementsInstanced(gl.TRIANGLES, s.count, gl.UNSIGNED_SHORT, 0, copies)
    else gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_SHORT, 0)
  }

  /** All programs are handed over before any is asked about, so the driver may compile them side by side. */
  private build<K extends string>(src: Record<K, [string, string]>): Record<K, Program> {
    const gl = this.gl
    const made = Object.entries<[string, string]>(src).map(([name, [vs, fs]]) => {
      const p = gl.createProgram() as WebGLProgram
      const parts = ([[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const).map(([type, code]) => {
        const s = gl.createShader(type) as WebGLShader
        gl.shaderSource(s, code)
        gl.compileShader(s)
        gl.attachShader(p, s)
        return s
      })
      gl.linkProgram(p)
      return { name, p, parts }
    })
    const out = {} as Record<K, Program>
    for (const { name, p, parts } of made) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${parts.map((s) => gl.getShaderInfoLog(s)).join(' ')} ${gl.getProgramInfoLog(p)}`)
      parts.forEach((s) => gl.deleteShader(s))
      const where = new Map<string, WebGLUniformLocation | null>()
      const at = (n: string) => {
        let l = where.get(n)
        if (l === undefined) where.set(n, (l = gl.getUniformLocation(p, n)))
        return l
      }
      gl.useProgram(p)
      gl.uniform1i(at('uGlow'), 1)
      out[name as K] = {
        gl: p,
        use: () => gl.useProgram(p),
        f: (n, ...v) => {
          const l = at(n)
          if (!l) return
          if (v.length === 1) gl.uniform1f(l, v[0])
          else if (v.length === 2) gl.uniform2f(l, v[0], v[1])
          else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2])
          else gl.uniform4f(l, v[0], v[1], v[2], v[3])
        },
        m: (n, v) => (v.length === 9 ? gl.uniformMatrix3fv(at(n), false, v) : gl.uniformMatrix4fv(at(n), false, v)),
        v4: (n, v) => gl.uniform4fv(at(n), v),
      }
    }
    return out
  }

  private shape(m: Mesh): Shape {
    const gl = this.gl
    const vao = gl.createVertexArray() as WebGLVertexArrayObject
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, m.data, gl.STATIC_DRAW)
    const stride = m.sizes.reduce((a, b) => a + b, 0) * 4
    let at = 0
    m.sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at)
      at += n * 4
    })
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.index, gl.STATIC_DRAW)
    gl.bindVertexArray(null)
    return { vao, count: m.index.length }
  }

  private texture(wrap: number): WebGLTexture {
    const gl = this.gl
    const tex = gl.createTexture() as WebGLTexture
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return tex
  }

  private target(w: number, h: number): Target {
    const gl = this.gl
    const tex = this.texture(gl.CLAMP_TO_EDGE)
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.hdr ? gl.RGBA16F : gl.RGBA8, w, h)
    const fbo = gl.createFramebuffer() as WebGLFramebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return { fbo, tex, w, h }
  }

  private dropTargets(): void {
    const gl = this.gl
    for (const t of [this.scene, ...this.quarter]) {
      if (!t) continue
      gl.deleteFramebuffer(t.fbo)
      gl.deleteTexture(t.tex)
    }
    if (this.msaa) {
      gl.deleteFramebuffer(this.msaa.fbo)
      gl.deleteRenderbuffer(this.msaa.color)
      gl.deleteRenderbuffer(this.msaa.depth)
    }
    this.scene = this.msaa = null
    this.quarter = []
  }
}

/** A strip of `n` steps for the streams: place along (0..1) and across (-1..1). */
function ribbon(n: number): Mesh {
  const data = new Float32Array((n + 1) * 4)
  const index = new Uint16Array(n * 6)
  for (let i = 0; i <= n; i++) data.set([i / n, -1, i / n, 1], i * 4)
  for (let i = 0; i < n; i++) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6)
  return { data, index, sizes: [2] }
}
