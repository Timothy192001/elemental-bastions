// Gives the townsfolk's meshes the hero's shape and takes it away again. A shape is made once per trade, faction and
// fineness and lies on the graphics card once, however many crowds, watches and patrols wear it; draw calls stay as they were.
import * as THREE from 'three'
import type { LivingCitizensOptions, LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { CITIZEN_THEMES } from '../../bases/city-details/living-citizens/look.ts'
import { CITIZEN_ROLES, type CitizenRole } from '../../bases/city-details/living-citizens/types.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import { pickCharacter } from '../../game/motion-cast.ts'
import { forgeBody, forgeStatus, forgeWorn, loadForge } from '../../game/motion-loader.ts'
import type { Shape } from './bake.ts'
import { readHero, type Hero } from './hero.ts'
import { HeroLayer, flatPicture, heroUniforms } from './layer.ts'
import { Outfitter } from './outfit.ts'
import type { Fineness } from './wardrobe.ts'

/** The attributes of one shape, and how many meshes wear them. */
export class Cloth {
  readonly attributes: Record<string, THREE.BufferAttribute>
  readonly index: THREE.BufferAttribute
  users = 0

  constructor(s: Shape) {
    const a = (x: Float32Array, n: number): THREE.BufferAttribute => new THREE.BufferAttribute(x, n)
    this.attributes = {
      position: a(s.position, 3), normal: a(s.normal, 3), uv: a(s.uv, 2), aBone: a(s.bone, 3), aPart: a(s.part, 2), aSurf: a(s.surf, 4), aHero: a(s.hero, 4), aHeroUv: a(s.heroUv, 2),
    }
    this.index = new THREE.BufferAttribute(s.position.length / 3 < 65536 ? Uint16Array.from(s.index) : s.index, 1)
  }

  /** A geometry of its own for one mesh: its row numbers beside the shared shape. */
  wear(row: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    for (const [n, x] of Object.entries(this.attributes)) g.setAttribute(n, x)
    g.setAttribute('aRow', row)
    g.setIndex(this.index)
    this.users++
    // three frees whatever a geometry still holds when it is thrown away. This listener is there before three's own, so what
    // others wear is out of its reach by then; the last to go takes the shape along.
    const gone = (): void => {
      g.removeEventListener('dispose', gone)
      if (--this.users > 0) {
        for (const n of Object.keys(this.attributes)) g.deleteAttribute(n)
        g.setIndex(null)
      }
    }
    g.addEventListener('dispose', gone)
    return g
  }
}

interface Dressed {
  mesh: THREE.InstancedMesh
  was: THREE.BufferGeometry
  now: THREE.BufferGeometry
  layer: HeroLayer
}
interface Town {
  outfitter: Outfitter
  uniforms: Record<string, THREE.IUniform>
  cloths: Map<string, Cloth>
  /** meshes that wear something of it */
  users: number
}
interface Waiting { mesh: THREE.InstancedMesh; faction: FactionId; role: CitizenRole; fine: Fineness; theme: LivingCitizensOptions['theme'] }

/** Seconds until the fighter's file is asked for again when it did not come. */
const AGAIN = 3

export class Dresser {
  private readonly dressed = new Map<THREE.InstancedMesh, Dressed>()
  private readonly towns = new Map<FactionId, Town>()
  private readonly asked = new Map<FactionId, number>()
  private waiting: Waiting[] = []
  private flat: THREE.DataTexture | null = null
  /** the longest `work` so far (ms) */
  private slowest = 0

  get size(): number {
    return this.dressed.size
  }

  /** Everybody of one system, near and far. They are dressed at the next `work`. */
  meet(system: LivingCitizensSystem): void {
    const o = (system as unknown as { o?: LivingCitizensOptions }).o
    if (!o) throw new Error('living-citizens has changed inside')
    for (const role of CITIZEN_ROLES) for (const far of [false, true]) {
      const mesh = system.group.getObjectByName(`citizens-${role}${far ? '-far' : ''}`)
      if (mesh instanceof THREE.InstancedMesh && !this.dressed.has(mesh)) this.waiting.push({ mesh, faction: o.faction, role, fine: far ? 'far' : o.quality === 'low' ? 'low' : 'high', theme: o.theme })
    }
  }

  /** Dresses who is waiting: at most `most` new shapes are made at once. Those whose hero is not there yet stay as they are. */
  work(most = 1): void {
    if (!this.waiting.length) return
    const began = performance.now()
    let made = 0
    const left: Waiting[] = []
    for (const w of this.waiting) {
      if (!w.mesh.parent) continue // (its city has gone)
      const town = this.town(w.faction)
      if (!town) {
        left.push(w)
        continue
      }
      const theme = { ...CITIZEN_THEMES[w.faction], ...w.theme }, key = `${w.role}|${w.fine}|${w.role === 'guard' ? theme.polearm : ''}`
      let cloth = town.cloths.get(key)
      if (!cloth) {
        if (made >= most) {
          left.push(w)
          continue
        }
        made++
        town.cloths.set(key, (cloth = new Cloth(town.outfitter.dress(w.role, w.fine, theme))))
      }
      this.put(w, town, cloth)
    }
    this.waiting = left
    if (made) this.slowest = Math.max(this.slowest, performance.now() - began)
  }

  private put(w: Waiting, town: Town, cloth: Cloth): void {
    const { mesh } = w, was = mesh.geometry, row = was.getAttribute('aRow')
    if (!row) return
    // (its buffers go; its numbers stay, for the day this feature is switched off)
    was.dispose()
    const now = cloth.wear(row), layer = new HeroLayer(mesh.material as THREE.Material, town.uniforms)
    mesh.geometry = now
    this.dressed.set(mesh, { mesh, was, now, layer })
    town.users++
    const gone = (): void => {
      now.removeEventListener('dispose', gone)
      this.dressed.delete(mesh)
      // nobody of this faction is left: its measurements go too
      if (--town.users === 0 && this.towns.get(w.faction) === town) this.towns.delete(w.faction)
    }
    now.addEventListener('dispose', gone)
  }

  private town(faction: FactionId): Town | null {
    const have = this.towns.get(faction)
    if (have) return have
    const hero = this.hero(faction)
    if (!hero) return null
    const o = STARTER_OUTFITS[faction]
    this.flat ??= flatPicture()
    const town: Town = { outfitter: new Outfitter(hero, faction), uniforms: heroUniforms(hero.pictures, this.flat, { skin: o.skin, hair: o.hair }), cloths: new Map(), users: 0 }
    this.towns.set(faction, town)
    return town
  }

  /** The fighter the city's hero is made from too: read here when it has been loaded, else asked for. */
  private hero(faction: FactionId): Hero | null {
    const { element } = STARTER_OUTFITS[faction], list = forgeStatus().characters
    const id = pickCharacter(list, element, 'foe') ?? pickCharacter(list, element, 'player')
    const body = id === null ? null : forgeBody(id, element)
    if (!body) {
      const now = performance.now()
      if (now < (this.asked.get(faction) ?? 0)) return null
      this.asked.set(faction, now + AGAIN * 1000)
      void loadForge(false).then(() => {
        const l = forgeStatus().characters, who = pickCharacter(l, element, 'foe') ?? pickCharacter(l, element, 'player')
        return who === null ? false : forgeWorn(who)
      }).catch(() => false)
      return null
    }
    const hero = readHero(body)
    // (only a copy to read from: shapes and pictures are every fighter's, the materials and bones were its own)
    const mats = new Set<THREE.Material>()
    body.root.traverse((x) => {
      const m = x as THREE.SkinnedMesh
      if (!m.isMesh) return
      for (const k of [m.material].flat()) mats.add(k)
      if (m.isSkinnedMesh) m.skeleton.dispose()
    })
    for (const m of mats) m.dispose()
    if (!hero) throw new Error(`${id} cannot be fitted to the townsfolk`)
    return hero
  }

  info(): { meshes: number; waiting: number; shapes: number; slowest: number; triangles: Record<string, number> } {
    const triangles: Record<string, number> = {}
    let shapes = 0
    for (const [f, t] of this.towns) for (const [k, c] of t.cloths) {
      shapes++
      triangles[`${f}|${k}`] = c.index.count / 3
    }
    return { meshes: this.dressed.size, waiting: this.waiting.length, shapes, slowest: Math.round(this.slowest), triangles }
  }

  /** Everybody gets their own body back. */
  dispose(): void {
    this.waiting = []
    for (const { mesh, was, now, layer } of [...this.dressed.values()]) {
      mesh.geometry = was
      layer.off()
      now.deleteAttribute('aRow') // (the row numbers go back with the old shape)
      now.dispose()
    }
    this.dressed.clear()
    this.towns.clear()
    this.flat?.dispose()
    this.flat = null
  }
}
