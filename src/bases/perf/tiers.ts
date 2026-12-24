// What a large siege may cost on each quality tier, and which tier a device starts on. Pure.
//
// The game's own PerfGovernor (src/game/perf.ts) keeps owning the pixel ratio, the shadows and the tier in a match, and
// frame-budget.ts what a phone gives up when frames are late. This only says what a siege adds on top: how many bodies,
// how many of them in full detail, how often the rules run. The names are the governor's, so its tier can be passed in.

export type SiegeTier = 'low' | 'medium' | 'high'

export interface SiegeLimits {
  /** soldiers on the field at once, both sides, the fallen included */
  soldiers: number
  /** soldiers in the crowd's near level at once (~4,600 triangles and a shadow each; the far one ~1,800 and none) */
  near: number
  /** the near level ends between these distances from the camera (m), wherever `near` is reached */
  nearFrom: readonly [number, number]
  /** shots in the air at once */
  shots: number
  /** steps of the crowd's rules a second; drawing stays smooth in between (smooth-view.ts) */
  simHz: number
  /** script time a frame the siege may take before `SiegeLoad` steps in (ms) */
  scriptMs: number
  /** what the picture should stay under, as `renderer.info.render` counts it: without the shadow pass. Medium's is
   * what the game's own cap of 300 soldiers on a phone costs today (tools/shots/horde-bench.cjs: 823k), a little less */
  drawCalls: number
  triangles: number
}

export const SIEGE_LIMITS: Record<SiegeTier, SiegeLimits> = {
  low: { soldiers: 200, near: 8, nearFrom: [5, 14], shots: 32, simHz: 30, scriptMs: 6, drawCalls: 220, triangles: 450_000 },
  medium: { soldiers: 300, near: 28, nearFrom: [7, 20], shots: 64, simHz: 30, scriptMs: 7, drawCalls: 300, triangles: 800_000 },
  high: { soldiers: 520, near: 140, nearFrom: [16, 40], shots: 96, simHz: 60, scriptMs: 7, drawCalls: 600, triangles: 2_500_000 },
}

export interface DeviceHints {
  touch: boolean
  /** navigator.hardwareConcurrency; 0 when the browser does not say */
  cores: number
  /** navigator.deviceMemory (GB, Chrome only); 0 when the browser does not say */
  memory: number
  /** the graphics card's name; '' when the browser hides it */
  gpu: string
}

/** Drawn by the processor: nothing is slower. */
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i
/** Phone chips from before about 2019. */
const OLD_PHONE = /adreno \(tm\) [2-5]\d\d\b|mali-(4\d\d|t\d+|g31|g51|g52)\b|powervr (sgx|rogue|ge)|apple a([7-9]|10)\b/i
/** Graphics built into older laptops. */
const SMALL_LAPTOP = /intel.*\b(hd|uhd) graphics/i

/** The tier to start on, and why (shown by the HUD). A phone never starts on High: the governor never climbs there either. */
export function detectTier(d: DeviceHints): { tier: SiegeTier; why: string } {
  if (SOFTWARE.test(d.gpu)) return { tier: 'low', why: 'no graphics card' }
  if (d.touch) {
    if (OLD_PHONE.test(d.gpu)) return { tier: 'low', why: 'older phone graphics' }
    if (d.memory > 0 && d.memory <= 3) return { tier: 'low', why: 'little memory' }
    if (d.cores > 0 && d.cores <= 4 && d.memory > 0 && d.memory <= 4) return { tier: 'low', why: 'few cores' }
    return { tier: 'medium', why: 'phone or tablet' }
  }
  if (SMALL_LAPTOP.test(d.gpu)) return { tier: 'medium', why: 'built-in graphics' }
  if (d.cores > 0 && d.cores <= 2) return { tier: 'medium', why: 'few cores' }
  return { tier: 'high', why: 'computer' }
}

/** Asks the browser. `gl`: the game's own context (a second one would cost a phone memory). */
export function deviceHints(gl?: WebGLRenderingContext | WebGL2RenderingContext): DeviceHints {
  const none: DeviceHints = { touch: false, cores: 0, memory: 0, gpu: '' }
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return none
  const nav = navigator as Navigator & { deviceMemory?: number }
  let gpu = ''
  try {
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '')
  } catch {
    // (a lost context: no name)
  }
  return {
    // (the same three questions perf.ts asks, so the two never disagree about what a phone is)
    touch: (nav.maxTouchPoints ?? 0) > 0 || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window,
    cores: nav.hardwareConcurrency ?? 0,
    memory: nav.deviceMemory ?? 0,
    gpu,
  }
}

/** The lower of two tiers: what the device can do, and what the player or the governor picked. */
export function lowerTier(a: SiegeTier, b: SiegeTier): SiegeTier {
  const rank = { low: 0, medium: 1, high: 2 }
  return rank[a] <= rank[b] ? a : b
}
