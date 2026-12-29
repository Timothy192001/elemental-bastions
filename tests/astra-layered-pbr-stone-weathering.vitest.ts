// Layered weathered arena stone without a picture: the carved tile (tiling, relief, occlusion, roughness), what each
// arena, weather and hour lay on it, the shader it writes and the materials it finds, how it lets go, and what a frame
// of it leaves for the garbage collector.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { CARVE, carveStone, carver } from '../src/features/astra-layered-pbr-stone-weathering/carve.ts'
import plugin from '../src/features/astra-layered-pbr-stone-weathering/register.ts'
import { ARENAS, KINDS, aimFor, easeTo, kindOf, newLayers, qualityOf, stepLayers, tileSize } from '../src/features/astra-layered-pbr-stone-weathering/rules.ts'
import { FOOT, KEY, dress, fits, weave } from '../src/features/astra-layered-pbr-stone-weathering/shader.ts'
import { StoneWeathering, footHeights } from '../src/features/astra-layered-pbr-stone-weathering/stone.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { currentMap, useMap } from '../src/game/maps.ts'
import { heightAt } from '../src/game/terrain.ts'
import { WET } from '../src/game/weather.ts'

const FOLDER = 'src/features/astra-layered-pbr-stone-weathering'
/** the words this game never uses, spelt so that this file does not use them either */
const UNSAID = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
const firstMap = currentMap().id
afterEach(() => {
  WET.value = 0
  useMap(firstMap)
})

/** A material as the arenas make it: a key of its own and an `onBeforeCompile` that already writes into the shader. */
function arenaStone(key = 'eb-arena-stone'): { m: THREE.MeshStandardMaterial; calls: { n: number } } {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })
  const calls = { n: 0 }
  m.onBeforeCompile = (sh) => {
    calls.n++
    sh.uniforms.uMoss = { value: 0.3 }
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n// own stone')
  }
  m.customProgramCacheKey = () => key
  return { m, calls }
}

/** What three.js hands `onBeforeCompile` for a standard material. */
function standardShader(): { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string } {
  const lib = THREE.ShaderLib.physical
  return { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }
}

function compile(m: THREE.Material): ReturnType<typeof standardShader> {
  const sh = standardShader()
  m.onBeforeCompile(sh as never, {} as never)
  return sh
}

function game(state = { mode: 'duel', phase: 'play', weather: 'clear', hour: 'gold' }) {
  const scene = new THREE.Scene()
  const hooks: Record<string, () => unknown> = {
    weather: () => state.weather,
    timeOfDay: () => state.hour,
    perfInfo: () => ({ tier: 'medium' }),
  }
  const ctx = {
    scene, renderer: null, camera: new THREE.PerspectiveCamera(), element: 'earth', paused: false, player: () => null,
    get mode() { return state.mode }, get phase() { return state.phase },
    hook: (name: string) => {
      const h = hooks[name]
      if (!h) throw new Error(`no hook ${name}`)
      return h()
    },
  } as unknown as FeatureContext
  return { scene, state, ctx }
}

describe('the plugin', () => {
  it('says who it is and runs everywhere', () => {
    expect(plugin.id).toBe('astra-layered-pbr-stone-weathering')
    expect(plugin.label).toBeTruthy()
    expect(plugin.modes).toBeUndefined()
    expect(typeof plugin.mount).toBe('function')
    expect(typeof plugin.update).toBe('function')
  })

  it('uses only its own words and adds nothing to press, no light and no chance', () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile())
    expect(files.length).toBeGreaterThanOrEqual(6)
    for (const f of [...files.map((x) => `${FOLDER}/${x}`), 'tests/astra-layered-pbr-stone-weathering.vitest.ts']) {
      const text = readFileSync(f, 'utf8')
      expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      expect(`${f}\n${text}`).not.toMatch(UNSAID)
      if (f.includes('/lab/') || f.startsWith('tests/')) continue
      expect(text).not.toMatch(/createElement\(|new THREE\.\w*Light\(|Math\.random|Math\.hypot|game\/game\.ts/)
    }
  })
})

describe('the carved stone', () => {
  const tile = carveStone(128)
  const at = (data: Uint8Array, x: number, y: number, c: number) => data[(y * tile.size + x) * 4 + c] / 255

  it('is the same stone every time, and another with another seed', () => {
    expect(carveStone(128).colour).toEqual(tile.colour)
    expect(carveStone(128, CARVE.seed + 1).surface).not.toEqual(tile.surface)
  })

  it('carves in slices to the same result', () => {
    const c = carver(128)
    let t = c.next(5)
    expect(t).toBeNull()
    expect(c.progress()).toBeCloseTo(5 / 128)
    while (!t) t = c.next(7)
    expect(t.surface).toEqual(tile.surface)
  })

  it('repeats without a seam', () => {
    // across the tile's edge the stone changes no more than between any two neighbouring pixels
    const step = (x0: number, x1: number) => {
      let d = 0
      for (let y = 0; y < tile.size; y++) for (let c = 0; c < 4; c++) d += Math.abs(at(tile.surface, x0, y, c) - at(tile.surface, x1, y, c)) + Math.abs(at(tile.colour, x0, y, c) - at(tile.colour, x1, y, c))
      return d
    }
    let inside = 0
    for (let x = 0; x < tile.size - 1; x++) inside += step(x, x + 1)
    inside /= tile.size - 1
    expect(step(tile.size - 1, 0)).toBeLessThan(inside * 1.8)
    let rows = 0
    let seam = 0
    for (let x = 0; x < tile.size; x++) for (let c = 0; c < 4; c++) {
      seam += Math.abs(at(tile.surface, x, tile.size - 1, c) - at(tile.surface, x, 0, c))
      rows += Math.abs(at(tile.surface, x, 10, c) - at(tile.surface, x, 11, c))
    }
    expect(seam).toBeLessThan(rows * 1.8)
  })

  it('has crevices, worn rims, dark cracks and a living roughness, on a colour that keeps the stone\'s own', () => {
    const n = tile.size * tile.size
    let crev = 0
    let rim = 0
    let dark = 0
    let lum = 0
    let rough = 0
    let glint = 0
    let flatX = 0
    for (let i = 0; i < n; i++) {
      const rel = tile.surface[i * 4 + 3] / 255 - 0.5
      if (rel < -0.12) crev++
      if (rel > 0.08) rim++
      if (tile.colour[i * 4 + 3] < 180) dark++
      lum += (tile.colour[i * 4] + tile.colour[i * 4 + 1] + tile.colour[i * 4 + 2]) / 765
      const r = tile.surface[i * 4 + 2] / 255
      rough += r
      if (r < 0.55) glint++
      flatX += tile.surface[i * 4] / 255
    }
    expect(crev / n).toBeGreaterThan(0.03)
    expect(crev / n).toBeLessThan(0.3)
    expect(rim / n).toBeGreaterThan(0.03)
    expect(dark / n).toBeGreaterThan(0.02)
    expect(dark / n).toBeLessThan(0.35)
    // stored halved: about 0.5 leaves the stone's colour as it is
    expect(lum / n).toBeGreaterThan(0.42)
    expect(lum / n).toBeLessThan(0.55)
    expect(rough / n).toBeGreaterThan(0.68)
    expect(rough / n).toBeLessThan(0.9)
    expect(glint / n).toBeGreaterThan(0.002)
    expect(flatX / n).toBeCloseTo(0.5, 1)
  })

  it('is warmer in its iron stains than in its cool grey', () => {
    let warm = 0
    for (let i = 0; i < tile.size * tile.size; i++) warm += tile.colour[i * 4] - tile.colour[i * 4 + 2]
    expect(warm).toBeGreaterThan(0)
  })
})

describe('what the arena and the weather lay on it', () => {
  it('knows the arenas\' stone and nothing else', () => {
    expect(kindOf('eb-arena-stone', 'arena-stone')).toBe('dressed')
    expect(kindOf('anything', 'arena-stone')).toBe('dressed')
    expect(kindOf('eb-arena-stone', 'trial-dressing')).toBe('small')
    expect(kindOf('eb-ruin-stone', '')).toBe('rubble')
    expect(kindOf('eb-ruin-stone|astra-combat-masonry', '')).toBe('rubble')
    expect(kindOf('eb-ruin-plaster', '')).toBeNull()
    expect(kindOf('eb-arena-stone' + KEY, 'arena-stone')).toBeNull()
    expect(kindOf('eb-ground-court', 'ground')).toBeNull()
    for (const k of Object.values(KINDS)) expect(k.tile).toBeGreaterThan(0.2)
  })

  it('gives each arena its own: dust and soot on the plain, moss and damp at the shrine, sand in the canyon', () => {
    const a = newLayers()
    aimFor(a, 'ruined-plain', 'clear', 'gold', null)
    expect(a.dust).toBeGreaterThan(0.6)
    expect(a.scorch).toBeGreaterThan(0.3)
    expect(a.wet).toBe(0)
    aimFor(a, 'drowned-field', 'clear', 'noon', null)
    expect(a.moss).toBeGreaterThan(0.7)
    expect(a.wet).toBeGreaterThan(0.1)
    expect(a.foot).toBeGreaterThan(0.5)
    aimFor(a, 'tide-meadow', 'clear', 'canyon', null)
    expect(a.dust).toBeGreaterThan(0.5)
    expect(a.snow).toBe(0)
    aimFor(a, 'somewhere-new', 'clear', 'gold', { moss: 0.66, dust: 0.11 })
    expect([a.moss, a.dust]).toEqual([0.66, 0.11])
    for (const id of Object.keys(ARENAS)) expect(() => useMap(id)).not.toThrow()
  })

  it('soaks it in rain, washes its dust to mud and melts the frost; frosts it at dawn, less on burnt stone', () => {
    const a = newLayers()
    aimFor(a, 'tide-meadow', 'clear', 'dawn', null)
    const frost = a.snow
    expect(frost).toBeGreaterThan(0.3)
    aimFor(a, 'ruined-plain', 'clear', 'dawn', null)
    expect(a.snow).toBeLessThan(frost)
    expect(a.snow).toBeGreaterThan(0)
    aimFor(a, 'tide-meadow', 'rain', 'dawn', null)
    expect(a.wet).toBe(1)
    expect(a.snow).toBe(0)
    expect(a.dust).toBeLessThan(0.62 * 0.5)
    aimFor(a, 'tide-meadow', 'mist', 'gold', null)
    expect(a.wet).toBeGreaterThan(0.3)
    expect(a.wet).toBeLessThan(1)
  })

  it('wets quickly and dries slowly, never past its aim', () => {
    let w = 0
    for (let i = 0; i < 60 * 5; i++) w = easeTo(w, 1, 0.35, 0.045, 1 / 60)
    expect(w).toBeGreaterThan(0.75)
    for (let i = 0; i < 60 * 5; i++) w = easeTo(w, 0, 0.35, 0.045, 1 / 60)
    expect(w).toBeGreaterThan(0.6)
    const now = newLayers()
    const aim = newLayers()
    aim.dust = 0.5
    for (let i = 0; i < 2000; i++) stepLayers(now, aim, 0, 1 / 60)
    expect(now.dust).toBe(0.5)
    stepLayers(now, aim, 1, 2)
    expect(now.wet).toBeGreaterThan(0.4)
  })

  it('works at the quality asked for', () => {
    expect(tileSize('low', false)).toBe(256)
    expect(tileSize('auto', true)).toBe(512)
    expect(tileSize('auto', false)).toBe(1024)
    expect(qualityOf('low', 'high').tri).toBe(0)
    expect(qualityOf('auto', 'low').tri).toBe(0)
    expect(qualityOf('auto', undefined).tri).toBe(1)
    expect(qualityOf('high', 'low').far).toBeGreaterThan(qualityOf('medium', undefined).far)
  })
})

describe('the shader', () => {
  it('writes into every place it needs, and leaves a shader it does not fit alone', () => {
    const sh = standardShader()
    expect(fits(sh.vertexShader, sh.fragmentShader)).toBe(true)
    expect(weave(sh)).toBe(true)
    for (const s of ['attribute float aLpsFoot', 'vLpsW', 'vLpsN']) expect(sh.vertexShader).toContain(s)
    for (const s of ['uniform sampler2D tLpsA', 'gLpsSnow', 'roughnessFactor = clamp(r', 'reflectedLight.indirectDiffuse *= lpsAo', 'normal = dot(lpsNn']) expect(sh.fragmentShader).toContain(s)
    // the stone after the colour, its roughness after the material's own, its relief after the normal maps
    const f = sh.fragmentShader
    expect(f.indexOf('gLpsWear = edge')).toBeGreaterThan(f.indexOf('#include <color_fragment>'))
    expect(f.indexOf('gLpsWear = edge')).toBeLessThan(f.indexOf('#include <roughnessmap_fragment>'))
    expect(f.indexOf('roughnessFactor = clamp(r')).toBeGreaterThan(f.indexOf('#include <roughnessmap_fragment>'))
    expect(f.indexOf('normal = dot(lpsNn')).toBeGreaterThan(f.indexOf('#include <normal_fragment_maps>'))
    expect(f.indexOf('lpsAo')).toBeGreaterThan(f.indexOf('#include <aomap_fragment>'))
    // braces balanced, no reserved words of GLSL ES 3 used as names
    for (const src of [sh.vertexShader, f]) expect(src.split('{').length).toBe(src.split('}').length)
    expect(f).not.toMatch(/\b(float|vec3|vec2|vec4) (flat|sample|smooth|input|output|filter|active)\b/)
    const odd = { vertexShader: 'void main() {}', fragmentShader: 'void main() {}' }
    expect(weave(odd)).toBe(false)
    expect(odd.fragmentShader).toBe('void main() {}')
  })

  it('chains onto the material\'s own part, under a key of its own, and steps aside again', () => {
    const { m, calls } = arenaStone()
    const shared = new StoneWeathering(game().ctx as never).shared
    const kind = { value: new THREE.Vector4(0.4, 1, 1, 1) }
    const undo = dress(m, shared, kind)
    expect(m.customProgramCacheKey()).toBe('eb-arena-stone' + KEY)
    const sh = compile(m)
    expect(calls.n).toBe(1)
    expect(sh.uniforms.uMoss).toBeTruthy()
    expect(sh.fragmentShader).toContain('// own stone')
    expect(sh.uniforms.tLpsA).toBe(shared.tLpsA)
    expect(sh.uniforms.uLpsKind).toBe(kind)
    // a finish chained on after it stays whole when this one lets go
    const later = m.onBeforeCompile
    m.onBeforeCompile = function (sh2, r) { later.call(this, sh2, r); sh2.fragmentShader += '\n// later' }
    undo()
    expect(m.customProgramCacheKey()).toBe('eb-arena-stone')
    const again = compile(m)
    expect(again.fragmentShader).toContain('// later')
    expect(again.fragmentShader).not.toContain('gLpsSnow')
    // with nothing on top it is the material it was
    const second = arenaStone('eb-ruin-stone')
    const before = second.m.onBeforeCompile
    dress(second.m, shared, kind)()
    expect(second.m.onBeforeCompile).toBe(before)
  })
})

describe('in a scene', () => {
  it('dresses the arena stone as it comes, also into a group filled later, and nothing else', () => {
    const { scene, ctx } = game()
    const off = plugin.mount!(ctx) as () => void
    try {
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 4, 12).translate(0, 2, 0), arenaStone().m)
      column.name = 'arena-stone'
      const plaster = new THREE.Mesh(new THREE.BoxGeometry(), arenaStone('eb-arena-plaster').m)
      plaster.name = 'arena-plaster'
      scene.add(column, plaster)
      expect(column.material.customProgramCacheKey()).toBe('eb-arena-stone' + KEY)
      expect(plaster.material.customProgramCacheKey()).toBe('eb-arena-plaster')
      // the Trial's field is added first and filled after
      const field = new THREE.Group()
      field.name = 'trial-field'
      scene.add(field)
      const lanterns = new THREE.Mesh(new THREE.BoxGeometry(), arenaStone().m)
      lanterns.name = 'trial-dressing'
      field.add(lanterns)
      expect(lanterns.material.customProgramCacheKey()).toContain(KEY)
      // rubble: instanced, no foot heights
      const bricks = new THREE.InstancedMesh(new THREE.BoxGeometry(), arenaStone('eb-ruin-stone').m, 4)
      scene.add(bricks)
      expect(bricks.material.customProgramCacheKey()).toBe('eb-ruin-stone' + KEY)
      expect(bricks.geometry.getAttribute(FOOT)).toBeUndefined()
      // the column knows how high each vertex stands
      const foot = column.geometry.getAttribute(FOOT)
      expect(foot.count).toBe(column.geometry.getAttribute('position').count)
      let lowest = 0
      let highest = 1
      for (let i = 0; i < foot.count; i++) {
        lowest = Math.max(lowest, foot.getX(i))
        highest = Math.min(highest, foot.getX(i))
      }
      expect(highest).toBeLessThan(lowest)
    } finally {
      off()
    }
  })

  it('takes the stone off everything when it goes, and forgets disposed materials', () => {
    const { scene, ctx } = game()
    const off = plugin.mount!(ctx) as () => void
    const a = new THREE.Mesh(new THREE.BoxGeometry(), arenaStone().m)
    a.name = 'arena-stone'
    const b = new THREE.Mesh(new THREE.BoxGeometry(), arenaStone('eb-ruin-stone').m)
    scene.add(a, b)
    b.material.dispose()
    off()
    expect(a.material.customProgramCacheKey()).toBe('eb-arena-stone')
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), arenaStone('eb-ruin-stone').m))
    expect((scene.children[2] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.customProgramCacheKey()).toBe('eb-ruin-stone')
  })

  it('lays the arena, the weather and the hour on the stone, the game\'s rain at once', () => {
    useMap('ruined-plain')
    const { state, ctx } = game()
    const s = new StoneWeathering(ctx as never)
    try {
      s.frame(1 / 60)
      const u = s.shared.uLpsLayer.value
      expect(u.w).toBeCloseTo(ARENAS['ruined-plain'].dust)
      expect(u.z).toBeCloseTo(ARENAS['ruined-plain'].scorch)
      expect(u.x).toBe(0)
      state.weather = 'rain'
      WET.value = 1
      for (let i = 0; i < 60 * 8; i++) s.frame(1 / 60)
      expect(u.x).toBeGreaterThan(0.9)
      expect(u.w).toBeLessThan(ARENAS['ruined-plain'].dust * 0.5)
      state.weather = 'clear'
      WET.value = 0
      for (let i = 0; i < 60 * 8; i++) s.frame(1 / 60)
      expect(u.x).toBeGreaterThan(0.5) // still drying
      state.mode = 'trial'
      useMap('drowned-field')
      s.frame(1 / 60)
      expect(s.shared.uLpsLife.value.x).toBeCloseTo(ARENAS['drowned-field'].moss) // a new arena at once
      expect(s.shared.uLpsLife.value.w).toBe(1)
    } finally {
      s.dispose()
    }
  })

  it('carves the tile at the size asked for and puts it in the shader', () => {
    const { ctx } = game()
    const s = new StoneWeathering(ctx as never)
    try {
      expect(s.ready).toBe(false)
      expect((s.shared.tLpsA.value as THREE.DataTexture).image.width).toBe(1)
      s.finishNow()
      expect(s.ready).toBe(true)
      const a = s.shared.tLpsA.value as THREE.DataTexture
      expect(a.image.width).toBe(s.size)
      expect(a.generateMipmaps).toBe(true)
      expect(a.minFilter).toBe(THREE.LinearMipmapLinearFilter)
      expect(a.wrapS).toBe(THREE.RepeatWrapping)
      expect(a.colorSpace).toBe(THREE.NoColorSpace)
    } finally {
      s.dispose()
    }
  })

  it('measures a vertex\'s height above the ground', () => {
    useMap('ruined-plain')
    const g = new THREE.BufferGeometry()
    const x = 6
    const z = -4
    const y = heightAt(x, z)
    g.setAttribute('position', new THREE.Float32BufferAttribute([x, y, z, x, y + 1, z, x, y + 3, z], 3))
    const m = new THREE.Mesh(g)
    footHeights(m)
    const f = g.getAttribute(FOOT)
    expect(f.getX(0)).toBeCloseTo(1)
    expect(f.getX(1)).toBeCloseTo(0.5)
    expect(f.getX(2)).toBeCloseTo(0.25)
  })
})

describe('a frame', () => {
  it('leaves less than 2,000 bytes a tick for the garbage collector', () => {
    useMap('ruined-plain')
    const { scene, state, ctx } = game()
    const s = new StoneWeathering(ctx as never)
    try {
      for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(), arenaStone().m)
        m.name = 'arena-stone'
        scene.add(m)
      }
      s.finishNow()
      let t = 0
      const tick = (): void => {
        t++
        WET.value = (t >> 9) & 1
        state.weather = WET.value ? 'rain' : 'clear'
        s.frame(1 / 60)
      }
      for (let i = 0; i < 6000; i++) tick()
      const samples: number[] = []
      for (let attempt = 0; samples.length < 9 && attempt < 30; attempt++) {
        const start = process.memoryUsage().heapUsed
        for (let i = 0; i < 1200; i++) tick()
        const bytes = process.memoryUsage().heapUsed - start
        if (bytes >= 0) samples.push(bytes / 1200)
      }
      expect(samples.length).toBe(9)
      const median = samples.sort((a, b) => a - b)[4]
      console.log(`stone weathering: ${median.toFixed(1)} bytes a tick (median of ${samples.length})`)
      expect(median).toBeLessThan(2000)
    } finally {
      s.dispose()
    }
  })
})
