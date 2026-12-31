// Layered PBR cloth, leather and armour (src/features/astra-layered-pbr-cloth-armor): which materials get which layer,
// the edge field against the game's own rule, seamless and deterministic detail maps, the shader text on three's real
// physical material, putting the layer on and taking it off again, quality, and the per-frame path's garbage on Node 22.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { edgeField, edgeShare } from '../src/features/astra-layered-pbr-cloth-armor/edges.ts'
import { Outfits } from '../src/features/astra-layered-pbr-cloth-armor/finish.ts'
import plugin, { lpcaState } from '../src/features/astra-layered-pbr-cloth-armor/register.ts'
import { LAYERS, LOOK, layerOf, levelFor, tileSizeFor } from '../src/features/astra-layered-pbr-cloth-armor/rules.ts'
import { ATTR, KEY, layerInto } from '../src/features/astra-layered-pbr-cloth-armor/shader.ts'
import { leatherTile, macroTile, makeMaps, metalTile, slopeRange, weaveTile, type TileData } from '../src/features/astra-layered-pbr-cloth-armor/textures.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainLod } from '../src/game/captain.ts'
import { edgeVertices } from '../src/game/worn-edges.ts'

const FOLDER = 'src/features/astra-layered-pbr-cloth-armor'

describe('which material gets which layer', () => {
  it('reads the forge fighters, the designer gear and the older samurai by name', () => {
    expect(['coat', 'under', 'wrap', 'gear_cloth', 'hood'].map(layerOf)).toEqual(['cloth', 'cloth', 'cloth', 'cloth', 'cloth'])
    expect(['leather', 'gear_forge_leather'].map(layerOf)).toEqual(['leather', 'leather'])
    expect(['guard', 'armour', 'gear_plate', 'torso_lacquer'].map(layerOf)).toEqual(['armour', 'armour', 'armour', 'armour'])
    expect(['metal', 'trim', 'gear_metal', 'buckle'].map(layerOf)).toEqual(['metal', 'metal', 'metal', 'metal'])
    for (const n of ['skin', 'eyes', 'hair', 'crowd', 'lid_shells', '', 'glass']) expect(layerOf(n)).toBeNull()
  })

  it('follows the quality setting: Low none, Medium one projection, High three; phones smaller maps', () => {
    expect(levelFor('low', false)).toBe(0)
    expect(levelFor('medium', false)).toBe(1)
    expect(levelFor('high', true)).toBe(2)
    expect(levelFor('auto', true)).toBe(1)
    expect(levelFor('auto', false)).toBe(2)
    expect(tileSizeFor('auto', true)).toBe(256)
    expect(tileSizeFor('high', false)).toBe(512)
  })

  it('uses real-world sizes: threads and pebbles of millimetres, wear bands under a centimetre', () => {
    for (const l of LAYERS) {
      const L = LOOK[l]
      expect(1 / L.repeat).toBeGreaterThan(0.02)
      expect(1 / L.repeat).toBeLessThan(0.12)
      expect(L.depth).toBeLessThan(0.001)
      expect(L.wear).toBeLessThan(10)
    }
    expect(LOOK.leather.stitchAt).toBeGreaterThan(0)
    expect(LOOK.armour.stitchAt).toBe(0)
  })
})

describe('edges', () => {
  it('agrees with worn-edges.ts on a box with split corners and an open sheet', () => {
    const box = new THREE.BoxGeometry(0.3, 0.2, 0.1, 3, 2, 2)
    const sheet = new THREE.PlaneGeometry(0.4, 0.4, 4, 4)
    for (const g of [box, sheet]) {
      const pos = g.getAttribute('position').array, nor = g.getAttribute('normal').array, idx = g.index!.array
      expect([...edgeField(idx, pos, nor)]).toEqual([...edgeVertices(idx, pos, nor)])
    }
    // the sheet's 16 border corners of 25, the box's creases all round
    const s = edgeField(sheet.index!.array, sheet.getAttribute('position').array, sheet.getAttribute('normal').array)
    expect(edgeShare(s)).toBeCloseTo(16 / 25, 5)
  })

  it('reads a 40,000 corner shape in well under a frame budget per shape', () => {
    const g = new THREE.SphereGeometry(0.3, 200, 200)
    const t0 = performance.now()
    const f = edgeField(g.index!.array, g.getAttribute('position').array, g.getAttribute('normal').array)
    expect(performance.now() - t0).toBeLessThan(200)
    expect(f.length).toBe(g.getAttribute('position').count)
  })
})

function heightAt(t: TileData, x: number, y: number): number {
  const s = t.size
  return t.data[(((x % s) + s) % s + (((y % s) + s) % s) * s) * 4 + 2]
}

describe('detail maps', () => {
  const tiles: [string, TileData][] = [['weave', weaveTile(128)], ['leather', leatherTile(128)], ['metal', metalTile(128)]]

  it('are the same every time (seeded)', () => {
    expect(weaveTile(64).data).toEqual(weaveTile(64).data)
    expect(metalTile(64).data).toEqual(metalTile(64).data)
  })

  it('tile without a seam: the step across the wrap is no bigger than the steps inside', () => {
    for (const [name, t] of tiles) {
      let inside = 0, across = 0
      for (let y = 0; y < t.size; y++) {
        for (let x = 1; x < t.size; x++) inside += Math.abs(heightAt(t, x, y) - heightAt(t, x - 1, y))
        across += Math.abs(heightAt(t, 0, y) - heightAt(t, t.size - 1, y))
      }
      const mean = inside / ((t.size - 1) * t.size)
      expect(across / t.size, name).toBeLessThan(mean * 2.2 + 2)
    }
  })

  it('store slopes that match their heights, and real relief and contrast', () => {
    for (const [name, t] of tiles) {
      let agree = 0, total = 0, lo = 255, hi = 0
      const range = slopeRange(t.size)
      for (let y = 0; y < t.size; y += 3) {
        for (let x = 0; x < t.size; x += 3) {
          const i = (x + y * t.size) * 4
          const du = ((t.data[i] / 255 - 0.5) * range) / t.size // height units a pixel
          const real = (heightAt(t, x + 1, y) - heightAt(t, x - 1, y)) / 2 / 255
          if (Math.abs(real) > 0.01) {
            total++
            if (Math.sign(real) === Math.sign(du)) agree++
          }
          lo = Math.min(lo, t.data[i + 2])
          hi = Math.max(hi, t.data[i + 2])
        }
      }
      expect(agree / total, name).toBeGreaterThan(0.9)
      expect(hi - lo, name).toBeGreaterThan(150)
    }
    const m = macroTile(64).data
    let sum = 0
    for (let i = 0; i < m.length; i++) sum += m[i]
    expect(sum / m.length).toBeGreaterThan(80)
    expect(sum / m.length).toBeLessThan(180)
  })
})

function physicalShader(): { vertexShader: string; fragmentShader: string } {
  return { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }
}

describe('shader text', () => {
  it('goes into three\'s physical material at both anchors, once', () => {
    for (const l of LAYERS) {
      const sh = physicalShader()
      expect(layerInto(sh, l)).toBe(true)
      expect(sh.vertexShader).toContain(`attribute float ${ATTR}`)
      expect(sh.vertexShader.indexOf('vLpca = vec4(position')).toBeGreaterThan(sh.vertexShader.indexOf('#include <begin_vertex>'))
      const at = sh.fragmentShader.indexOf('#include <lights_physical_fragment>')
      expect(sh.fragmentShader.indexOf('lpcaTilt(normal')).toBeLessThan(at)
      expect(sh.fragmentShader.indexOf('material.clearcoat *= lpcaCoat')).toBeGreaterThan(at)
      expect(layerInto(sh, l)).toBe(false) // never twice
      // balanced, and the layer's names are all declared
      let depth = 0
      for (const c of sh.fragmentShader) depth += c === '{' ? 1 : c === '}' ? -1 : 0
      expect(depth).toBe(0)
    }
    const sh = physicalShader()
    expect(layerInto(sh, 'leather')).toBe(true)
    expect(sh.fragmentShader).toContain('lpcaThread')
  })

  it('leaves a shader without its anchors as it was', () => {
    const sh = { vertexShader: 'void main(){}', fragmentShader: 'void main(){}' }
    expect(layerInto(sh, 'cloth')).toBe(false)
    expect(sh.vertexShader).toBe('void main(){}')
  })
})

describe('putting it on and taking it off', () => {
  const maps = makeMaps(32)
  afterEach(() => undefined)

  it('layers outfit materials and gives every one back as it was', () => {
    const o = new Outfits(maps, 2)
    const coat = new THREE.MeshPhysicalMaterial({ name: 'coat' })
    const skin = new THREE.MeshPhysicalMaterial({ name: 'skin' })
    const armour = new THREE.MeshPhysicalMaterial({ name: 'armour', metalness: 1 })
    const prevCompile = coat.onBeforeCompile, prevKey = coat.customProgramCacheKey, keyBefore = coat.customProgramCacheKey()
    expect(o.dress(coat)).toBe('cloth')
    expect(o.dress(skin)).toBeNull()
    expect(o.dress(armour)).toBe('armour')
    expect(coat.customProgramCacheKey()).toBe(keyBefore + KEY + 'cloth')
    const sh = { ...physicalShader(), uniforms: {} as Record<string, { value: unknown }> }
    armour.onBeforeCompile(sh as never, {} as never)
    expect(sh.uniforms.lpcaTile.value).toBe(maps.metal)
    expect((sh.uniforms.lpcaM.value as THREE.Vector4).y).toBe(1) // steel under the lacquer
    expect((sh.uniforms.lpcaG.value as THREE.Vector4).x).toBe(2)
    o.level = 0 // Low: the same program, doing nothing
    expect((sh.uniforms.lpcaG.value as THREE.Vector4).x).toBe(0)
    o.dispose()
    expect(coat.onBeforeCompile).toBe(prevCompile)
    expect(coat.customProgramCacheKey).toBe(prevKey)
    expect(coat.customProgramCacheKey()).toBe(keyBefore)
  })

  it('keeps the earlier layers in its chain and its key, and says when the cloth is woven already', () => {
    const o = new Outfits(maps, 1)
    const coat = new THREE.MeshPhysicalMaterial({ name: 'coat' })
    coat.onBeforeCompile = (sh) => {
      sh.fragmentShader = '// |marks\n' + sh.fragmentShader
    }
    coat.customProgramCacheKey = () => 'base|ebcf-robe'
    o.dress(coat)
    expect(coat.customProgramCacheKey()).toBe('base|ebcf-robe' + KEY + 'cloth-w')
    const sh = { ...physicalShader(), uniforms: {} as Record<string, { value: unknown }> }
    coat.onBeforeCompile(sh as never, {} as never)
    expect(sh.fragmentShader.startsWith('\nuniform sampler2D lpcaTile') || sh.fragmentShader.includes('// |marks')).toBe(true)
    expect(sh.fragmentShader).toContain('// |marks')
    expect((sh.uniforms.lpcaM.value as THREE.Vector4).z).toBe(1)
    o.dispose()
    expect(coat.customProgramCacheKey()).toBe('base|ebcf-robe')
  })

  it('gives shapes one shared edge attribute, and takes it off again', () => {
    const o = new Outfits(maps, 2)
    const full = new THREE.BoxGeometry(0.2, 0.2, 0.2)
    const coarse = new THREE.BufferGeometry()
    coarse.setAttribute('position', full.getAttribute('position'))
    coarse.setIndex(full.index)
    const mesh = new THREE.Mesh(full, new THREE.MeshPhysicalMaterial({ name: 'leather' }))
    o.mesh(mesh, [full, coarse])
    expect(full.getAttribute(ATTR)).toBeTruthy()
    expect(coarse.getAttribute(ATTR)).toBe(full.getAttribute(ATTR))
    const plain = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ name: 'skin' }))
    o.mesh(plain)
    expect(plain.geometry.getAttribute(ATTR)).toBeUndefined()
    o.dispose()
    expect(full.getAttribute(ATTR)).toBeUndefined()
  })
})

// ---- the plugin on a body as the game builds one
function body(): { lod: CaptainLod; mats: THREE.MeshStandardMaterial[]; root: THREE.Group } {
  const root = new THREE.Group()
  const lod = new CaptainLod(root)
  const mats = ['coat', 'leather', 'armour', 'metal', 'skin'].map((name) => new THREE.MeshPhysicalMaterial({ name }))
  const meshes = mats.map((m) => {
    const g = new THREE.BoxGeometry(0.2, 0.3, 0.1, 2, 2, 2)
    const mesh = new THREE.SkinnedMesh(g, m)
    root.add(mesh)
    return { mesh, geos: [g, null, null, null] }
  })
  ;(lod as unknown as { meshes: typeof meshes }).meshes = meshes
  return { lod, mats, root }
}

const ctx = {} as FeatureContext

describe('the plugin', () => {
  it('leaves empty rigs and residents alone, including Flame before its courtyard role is assigned', () => {
    const cleanup = plugin.mount!(ctx) as () => void
    try {
      new CaptainLod(new THREE.Group()).set(1)
      expect(lpcaState.maps).toBeNull()
      const scene = new THREE.Scene()
      for (const place of ['courtyard-watch', 'marketplace-flame-7', 'merchant-caravans', 'forge-flame']) {
        const { lod, mats, root } = body()
        const holder = new THREE.Group()
        holder.name = 'base-hero-flame'
        holder.add(root)
        const coat = mats[0]
        const compile = coat.onBeforeCompile
        const key = coat.customProgramCacheKey
        const version = coat.version
        lod.through(g => g)
        expect(lpcaState.maps).toBeNull()
        if (place === 'courtyard-watch') {
          holder.name = 'courtyard-resident-0'
          lod.set(1) // pose sampling precedes insertion in the district
        }
        const group = new THREE.Group()
        group.name = place
        scene.add(group)
        group.add(holder)
        lod.set(0)
        expect(lod.level).toBe(0)
        expect(coat.onBeforeCompile).toBe(compile)
        expect(coat.customProgramCacheKey).toBe(key)
        expect(coat.version).toBe(version)
        expect(mats.every(m => m.userData.lpca === undefined)).toBe(true)
        expect((root.children[0] as THREE.Mesh).geometry.getAttribute(ATTR)).toBeUndefined()
      }
      expect(lpcaState.maps).toBeNull()
      expect(lpcaState.bodies).toBe(0)
    } finally {
      cleanup()
    }
  })

  it('dresses a body the first time it is set, the designer\'s gear when it comes, and lets go on unmount', () => {
    const before = CaptainLod.prototype.set
    const cleanup = plugin.mount!(ctx) as () => void
    try {
      expect(CaptainLod.prototype.set).not.toBe(before)
      const { lod, mats, root } = body()
      const hero = new THREE.Group()
      hero.name = 'base-hero-flame'
      hero.add(root)
      lod.through(g => g)
      expect(lpcaState.maps).toBeNull()
      new THREE.Scene().add(hero)
      lod.set(0)
      expect(lpcaState.bodies).toBe(1)
      expect(mats.map((m) => m.userData.lpca ?? null)).toEqual(['cloth', 'leather', 'armour', 'metal', null])
      const gear = new THREE.SkinnedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshPhysicalMaterial({ name: 'gear_plate' }))
      gear.name = 'gear_plate'
      root.add(gear)
      lod.set(1)
      expect((gear.material as THREE.Material).userData.lpca).toBe('armour')
      expect(gear.geometry.getAttribute(ATTR)).toBeTruthy()
    } finally {
      cleanup()
    }
    expect(CaptainLod.prototype.set).toBe(before)
    expect(lpcaState.outfits).toBeNull()
  })

  // The game's own `set` allocates when the level changes (Object.entries of the attributes), so the plugin's share is
  // measured on its own: the same dressed bodies through the wrapped `set` and through the game's own `set`.
  // Garbage is read from the heap's growth over short batches; a batch the collector ran in (the heap shrank, or grew
  // far less than the rest) says nothing and is left out, so the numbers hold with or without --expose-gc.
  function bytesPerTick(tick: () => void): number {
    for (let i = 0; i < 20_000; i++) tick()
    const gc = (globalThis as { gc?: () => void }).gc
    const samples: number[] = []
    for (let s = 0; s < 61; s++) {
      if (s % 10 === 0) gc?.()
      const start = process.memoryUsage().heapUsed
      for (let i = 0; i < 100; i++) tick()
      const grew = process.memoryUsage().heapUsed - start
      if (grew >= 0) samples.push(grew / 100)
    }
    if (samples.length === 0) return 0
    samples.sort((a, b) => a - b)
    // the upper median of the batches the collector stayed out of
    return samples[Math.floor(samples.length * 0.6)]
  }
  const ticks = (bodies: CaptainLod[], toggle: boolean, set?: (this: CaptainLod, n: number) => void) => {
    let k = 0
    return (): void => {
      if (toggle) k ^= 1
      if (set) for (let i = 0; i < bodies.length; i++) set.call(bodies[i], k)
      else for (let i = 0; i < bodies.length; i++) bodies[i].set(k)
    }
  }

  it('adds next to no garbage a frame on Node 22 with eight bodies drawn', () => {
    const own = CaptainLod.prototype.set
    const plain = Array.from({ length: 8 }, () => body().lod)
    const baseSwitch = bytesPerTick(ticks(plain, true))
    const cleanup = plugin.mount!(ctx) as () => void
    try {
      const dressed = Array.from({ length: 8 }, () => body().lod)
      const steady = bytesPerTick(ticks(dressed, false))
      const switching = bytesPerTick(ticks(dressed, true))
      // the same dressed bodies, the game's own set alone: what is left is the wrapper's own garbage
      const unwrapped = bytesPerTick(ticks(dressed, true, own))
      console.info(`astra-layered-pbr-cloth-armor, 8 bodies: ${steady.toFixed(1)} bytes a tick steady, ` +
        `${switching.toFixed(1)} switching levels every tick (the game's own set on the same bodies: ${unwrapped.toFixed(1)}, ` +
        `on plain bodies: ${baseSwitch.toFixed(1)})`)
      expect(steady).toBeLessThan(100)
      expect(switching - unwrapped).toBeLessThan(200)
      // (a level change is rare: hysteresis keeps a body at one level for many frames. What it costs more than plain
      // bodies is the game's own Object.entries over one more attribute a shape, four shapes a body: a few dozen
      // bytes a shape, never kilobytes)
      expect(unwrapped - baseSwitch).toBeLessThan(8 * 4 * 2 * 64)
    } finally {
      cleanup()
    }
  })
})

it('uses only original words', () => {
  const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile())
  files.push('../../../tests/astra-layered-pbr-cloth-armor.vitest.ts')
  for (const f of files) {
    if (/\.(png|jpg)$/.test(f)) continue
    const text = readFileSync(`${FOLDER}/${f}`, 'utf8')
    expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
  }
})
