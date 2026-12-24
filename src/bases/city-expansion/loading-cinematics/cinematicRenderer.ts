// Draws a cinematic: one triangle over the whole canvas, one shader, one small noise picture (WebGL2, no Three.js). It
// runs in a worker (`cinematicWorker.ts`) or on the page, and knows nothing of either.
import { makeRng, type FactionId } from '../../core/index.ts'
import { JOINTS, fighterAt, framing } from './choreography.ts'
import { CINEMATIC_SCENES, momentAt, type CinematicScene } from './cinematicScenes.ts'
import { VERTEX, fragmentFor } from './cinematicShaders.ts'

export interface DrawOptions {
  faction: FactionId
  /** a phone or tablet: fewer pixels */
  touch: boolean
  /** the player asked for less motion: slow, with no shake and no flash */
  calm: boolean
  /** hold the scene at this second (pictures, checks) */
  at?: number
}

export interface DrawStats {
  frames: number
  /** milliseconds between frames, lately */
  gap: number
  /** the picture against the canvas (a slow device gives up pixels) */
  scale: number
  /** milliseconds until the shader was ready */
  ready: number
}

/** Pixels drawn at most, and how a slow device gives them up: under `slow` ms a frame it keeps what it has. */
export const PIXELS = { most: { touch: 0.5e6, desktop: 1.1e6 }, dpr: 1.5, floor: 0.4, step: 0.8, slow: 22, count: 24 } as const
const NOISE = 128

/** Shown from this frame on: the ones before it have reached the screen by then (an empty canvas is black). */
export const FIRST_SHOWN = 3

export class CinematicRenderer {
  readonly stats: DrawStats = { frames: 0, gap: 0, scale: 1, ready: 0 }
  private readonly gl: WebGL2RenderingContext
  private readonly scene: CinematicScene
  private readonly options: DrawOptions
  private readonly program: WebGLProgram
  private readonly parallel: { COMPLETION_STATUS_KHR: number } | null
  private readonly hero = new Float32Array(JOINTS * 2)
  private readonly foe = new Float32Array(JOINTS * 2)
  private readonly made = performance.now()
  private at: Record<string, WebGLUniformLocation | null> | null = null
  private css = { width: 1, height: 1, dpr: 1 }
  private time = 0.35
  private shown = 0
  private last = -1
  private slow = { n: 0, sum: 0 }
  /** what a slow device draws into instead of the canvas */
  private small: { fbo: WebGLFramebuffer; color: WebGLRenderbuffer; w: number; h: number } | null = null

  /** Throws where there is no WebGL2. */
  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, options: DrawOptions) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('no WebGL2')
    this.gl = gl
    this.options = options
    this.scene = CINEMATIC_SCENES[options.faction]
    if (options.at !== undefined) this.time = options.at
    this.parallel = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null
    const p = (this.program = gl.createProgram() as WebGLProgram)
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragmentFor(options.faction)]] as const) {
      const s = gl.createShader(type) as WebGLShader
      gl.shaderSource(s, code)
      gl.compileShader(s)
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    const rng = makeRng(60)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NOISE, NOISE, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.from({ length: NOISE * NOISE * 4 }, () => rng() * 256))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.bindVertexArray(gl.createVertexArray())
  }

  get lost(): boolean {
    return this.gl.isContextLost()
  }

  resize(width: number, height: number, dpr: number): void {
    this.css = { width: Math.max(1, width), height: Math.max(1, height), dpr: Math.min(dpr || 1, PIXELS.dpr) }
    this.fit()
  }

  private fit(): void {
    const { width, height, dpr } = this.css
    const most = PIXELS.most[this.options.touch ? 'touch' : 'desktop']
    const k = Math.min(dpr, Math.sqrt(most / (width * height)))
    const { canvas } = this.gl
    const w = Math.max(2, Math.round(width * k))
    const h = Math.max(2, Math.round(height * k))
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    this.shrink()
  }

  /** Fewer pixels, drawn aside and stretched over the canvas. The canvas keeps its size: a worker's canvas that changes
   *  size is black until the page's own thread has a moment. */
  private shrink(): void {
    const { gl } = this
    const { scale } = this.stats
    if (scale === 1) return
    const w = Math.max(2, Math.round(gl.canvas.width * scale))
    const h = Math.max(2, Math.round(gl.canvas.height * scale))
    this.small ??= { fbo: gl.createFramebuffer() as WebGLFramebuffer, color: gl.createRenderbuffer() as WebGLRenderbuffer, w, h }
    Object.assign(this.small, { w, h })
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.small.color)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGB8, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.small.fbo)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.small.color)
  }

  /** The next frame (`now` in ms). False while the graphics card is still getting the shader ready. Throws if it cannot. */
  frame(now: number): boolean {
    const { gl, program, options } = this
    if (!this.at) {
      if (this.parallel && !gl.getProgramParameter(program, this.parallel.COMPLETION_STATUS_KHR)) return false
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const log = (gl.getAttachedShaders(program) ?? []).map((s) => gl.getShaderInfoLog(s)).join(' ')
        throw new Error(`cinematic shader: ${log} ${gl.getProgramInfoLog(program)}`)
      }
      gl.useProgram(program)
      this.at = Object.fromEntries(['uView', 'uClock', 'uFoeBlow', 'uBlow', 'uHero', 'uFoe'].map((n) => [n, gl.getUniformLocation(program, n)]))
      this.stats.ready = performance.now() - this.made
    }
    const gap = this.last < 0 ? 16 : now - this.last
    this.last = now
    if (options.at === undefined) this.time += Math.min(0.05, gap / 1000) * (options.calm ? 0.35 : 1)
    this.shown = options.at === undefined ? Math.min(1, this.shown + gap / 300) : 1
    this.pace(gap)

    const { width, height } = this.css
    const look = framing(width, height)
    const m = momentAt(this.scene, this.time)
    if (options.calm) m.shake = m.hit = 0
    const t = this.time
    const zoom = look.zoom * (1 + 0.012 * Math.sin(t * 0.4) - 0.035 * m.hit)
    const y = look.y + m.shake * 0.012 * Math.sin(t * 71)
    fighterAt(this.scene, 'hero', t, look.spread, this.hero)
    fighterAt(this.scene, 'foe', t, look.spread, this.foe)
    const at = this.at
    const { small } = this
    const into = small ?? { w: gl.canvas.width, h: gl.canvas.height }
    gl.bindFramebuffer(gl.FRAMEBUFFER, small?.fbo ?? null)
    gl.viewport(0, 0, into.w, into.h)
    gl.uniform4f(at.uView, look.aspect, zoom, y, look.spread)
    gl.uniform3f(at.uClock, t, this.shown, (2 * zoom) / into.h)
    gl.uniform4f(at.uFoeBlow, m.foeHead, m.foePower, m.ward, m.gather)
    gl.uniform4f(at.uBlow, m.head, m.power, m.hit, m.hitAge)
    gl.uniform2fv(at.uHero, this.hero)
    gl.uniform2fv(at.uFoe, this.foe)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (small) {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
      gl.blitFramebuffer(0, 0, small.w, small.h, 0, 0, gl.canvas.width, gl.canvas.height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
    }
    this.stats.frames++
    return true
  }

  /** Slow frames cost pixels, never a second shader. */
  private pace(gap: number): void {
    // (a long gap is the page being busy, not the picture being too big)
    if (gap > 400 || this.stats.frames < 6) return
    this.stats.gap += (gap - this.stats.gap) * 0.1
    this.slow.sum += gap
    if (++this.slow.n < PIXELS.count) return
    const mean = this.slow.sum / this.slow.n
    this.slow = { n: 0, sum: 0 }
    if (mean < PIXELS.slow || this.stats.scale * PIXELS.step < PIXELS.floor) return
    this.stats.scale *= PIXELS.step
    this.shrink()
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
