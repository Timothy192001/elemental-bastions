// The arenas' clear day. The sky, the sun, the haze and the light of a match come from one look, put on by the game's own
// hook (`timeOfDay`): it is asked for the midday, and finds this feature's look there for the length of that one call. So
// every part of the game that follows the hour follows this one too, and nothing of the game's own is changed for good.
import * as THREE from 'three'
import { toFaction } from '../../bases/core/types.ts'
import { FACTION_SKIES } from '../../game/faction-sky.ts'
import { GRADES } from '../../game/grade.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import { mapDefById } from '../../game/map-defs.ts'
import { getSettings } from '../../game/settings.ts'
import { SKIES, type TimeOfDay } from '../../game/sky.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { skyOf, type Sky } from '../city-skyline-vistas/vista.ts'
import type { FeatureContext } from '../types.ts'
import { Backdrop } from './backdrop.ts'
import { DAY, DAY_GRADE, TURF, tierOf, wantsDay } from './rules.ts'
import { Turf, findPatches } from './turf.ts'

/** Asks the game for its midday with this feature's look in the midday's place. */
export function askForDay(ctx: Pick<FeatureContext, 'hook' | 'element'>): void {
  const f = toFaction(ctx.element)
  const { [f]: themed } = FACTION_SKIES
  const { noon } = SKIES
  const grade = GRADES.noon
  FACTION_SKIES[f] = SKIES.noon = DAY
  GRADES.noon = DAY_GRADE
  try {
    ctx.hook('timeOfDay', 'noon')
  } finally {
    FACTION_SKIES[f] = themed
    SKIES.noon = noon
    GRADES.noon = grade
  }
}

/** On the page's body while it is day in an arena: the page's own dark corners (`#vignette`) step back. */
const CLEAR = 'ebva-day'
const STYLE = `body.${CLEAR} #vignette{opacity:.25}`

/** Seconds between two looks at whether somebody has set the sky anew. */
const EVERY = 0.5

export class FieldDay {
  readonly sky: Sky | null
  readonly backdrop: Backdrop | null = null
  readonly turf: Turf
  private readonly scene: THREE.Scene
  private readonly style: HTMLStyleElement | null = null
  private far: THREE.Mesh[] = []
  private on = false
  private wait = 0
  private laid = ''

  constructor(ctx: FeatureContext) {
    const { scene } = ctx
    this.scene = scene
    this.sky = skyOf(scene)
    if (this.sky && scene.fog) {
      this.backdrop = new Backdrop(this.sky, scene.fog.color, tierOf(ctx.hook<{ tier: string } | null>('perfInfo')?.tier), 5)
      scene.add(this.backdrop.group)
    }
    this.turf = new Turf(scene)
    if (typeof document !== 'undefined') {
      this.style = document.createElement('style')
      this.style.textContent = STYLE
      document.head.append(this.style)
    }
    this.put(false)
  }

  get live(): boolean {
    return this.on
  }

  /** Another screen, another match or another part of one: behind the loading screen, or between two rounds. */
  enter(ctx: FeatureContext): void {
    const field = ctx.hook<{ map: string; built: number } | null>('mapInfo')
    const day = wantsDay(ctx.mode, getSettings().timeOfDay, ctx.hook<string>('weather'))
    if (!day || !field) return this.leave(ctx)
    const { map, built } = field
    this.on = true
    this.wait = 0
    this.keep(ctx)
    this.clear()
    if (this.laid !== `${map} ${built}`) {
      this.laid = `${map} ${built}`
      this.lay(map)
    }
    this.put(true)
  }

  /** A frame: a changed setting or weather sets the sky anew, and then this has to be asked for again. */
  frame(ctx: FeatureContext, dt: number): void {
    if (!this.on || (this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!wantsDay(ctx.mode, getSettings().timeOfDay, ctx.hook<string>('weather'))) this.leave(ctx)
    else this.keep(ctx)
  }

  private keep(ctx: FeatureContext): void {
    const { sky } = this
    if (!sky || (sky.uZenith.value.y === DAY.zenith[1] && sky.uMid.value.x === DAY.mid[0])) return
    askForDay(ctx)
    // no ash, no polar light in this air, whichever side is fought for; a little wind
    const climate = (sky as unknown as { uClimate?: { value: THREE.Vector3 } }).uClimate
    climate?.value.set(0, 0, 0.25)
  }

  /** The game's own plain mountains make room for the green ones. */
  private clear(): void {
    for (const m of this.far) m.visible = true
    this.far = []
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && m.visible && !Array.isArray(m.material) && m.material.customProgramCacheKey() === 'eb-far-surface') this.far.push(m)
    })
    for (const m of this.far) m.visible = false
  }

  private lay(map: string): void {
    const t = TURF[map]
    const clear = GroundDecals.clearAt
    this.turf.lay(!t ? [] : findPatches({
      n: t.n, tries: t.n * 8, size: t.size, seed: 11,
      // round the ring, thicker outward: the middle stays the floor that is fought on
      spot: (rng) => {
        const a = rng() * Math.PI * 2
        const r = t.from + (t.to - t.from) * Math.sqrt(rng())
        return { x: Math.sin(a) * r, z: Math.cos(a) * r }
      },
      room: (x, z, r) => clear(x, z) > r * 0.7,
    }), surfaceAt, 11)
  }

  private put(on: boolean): void {
    if (typeof document !== 'undefined') document.body.classList.toggle(CLEAR, on)
    this.backdrop && (this.backdrop.group.visible = on)
    this.turf.mesh.visible = on && this.laid !== ''
  }

  /** The hour that was there before. */
  leave(ctx: FeatureContext): void {
    if (!this.on) return
    this.on = false
    this.put(false)
    for (const m of this.far) m.visible = true
    this.far = []
    const own = getSettings().timeOfDay as TimeOfDay
    ctx.hook('timeOfDay', mapDefById(ctx.hook<{ map: string } | null>('mapInfo')?.map).look?.time ?? own)
  }

  dispose(ctx: FeatureContext): void {
    this.leave(ctx)
    this.backdrop?.dispose()
    this.turf.dispose()
    this.style?.remove()
  }
}
