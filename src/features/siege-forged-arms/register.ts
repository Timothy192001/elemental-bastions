// Forged arms: every soldier of a base siege (Attack and Defend at the War Gate) carries one set of weapons, and it is worth a look.
// Three features arm soldiers, two of them soldiers who are armed already: the player's army and the enemy's guard on the road held
// two shields, two spears or two hammers each. The second sets are put away, the first takes over what they did (weapons down and
// shields up in a shield wall), and gets shapes and surfaces of its own. Nothing on the page and nothing to press. README.md.
import { DynamicDrawUsage, InstancedBufferAttribute, type BufferGeometry, type InstancedMesh, type Material, type Object3D } from 'three'
import { Crowd } from '../../game/crowd.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Arms, HOW, MOST } from '../siege-soldier-arms/arms.ts'
import { THINGS } from '../siege-soldier-arms/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { finish, type Finish } from './looks.ts'
import { ARMS, BRACED, DOUBLES, FLYING, STANDS, isGrand } from './rules.ts'
import { forge } from './shapes.ts'

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

type Band = Baked['bands'][number]

/**
 * How much of each weapon is left out of the picture: as much as of the soldier who carries it. Whoever stands before the
 * hero is seen through (`siege-clear-view`), and their shield and spear used to stay behind in the air.
 */
class Shares {
  readonly attributes = THINGS.map(() => new InstancedBufferAttribute(new Float32Array(MOST), 1).setUsage(DynamicDrawUsage))
  /** whose each thing is: their place in the crowd's list, and which list */
  private readonly place = THINGS.map(() => new Int16Array(MOST))
  private readonly list = THINGS.map(() => new Uint8Array(MOST))
  private readonly bands: Band[] = []
  private readonly seen = new Int32Array(THINGS.length)
  private readonly some = new Uint8Array(THINGS.length)

  begin(): void {
    this.seen.fill(0)
  }

  /** Number `at` of `band` has just been armed; `counts` says how many of each thing are out now. */
  armed(counts: Int32Array, band: Band, at: number): void {
    let b = this.bands.indexOf(band)
    if (b < 0) b = this.bands.push(band) - 1
    for (let k = 0; k < counts.length; k++) {
      const n = counts[k]
      if (n <= this.seen[k]) continue
      this.seen[k] = n
      this.place[k][n - 1] = at
      this.list[k][n - 1] = b
    }
  }

  /** The crowd knows by now how much of everybody is left out. */
  end(): void {
    for (let k = 0; k < this.seen.length; k++) {
      const out = this.attributes[k].array
      const place = this.place[k]
      const list = this.list[k]
      let any = 0
      for (let i = 0; i < this.seen[k]; i++) {
        const f = this.bands[list[i]].fade.array[place[i]]
        out[i] = f
        if (f > 0) any = 1
      }
      // (sent only while somebody is, and once more when nobody is any longer)
      if (any || this.some[k]) this.attributes[k].needsUpdate = true
      this.some[k] = any
    }
  }

  forget(): void {
    this.bands.length = 0
    this.seen.fill(0)
  }
}

/** Watches `scene` for all the sets of arms. `ready`: is given the pictures of the new ones, still behind the loading screen. */
export function outfit(scene: Object3D, ready: (f: Finish) => void = () => {}): () => void {
  let look: Finish | null = null
  const shares = new Shares()
  const plain = new Map<InstancedMesh, { geometry: BufferGeometry; material: Material | Material[] }>()
  const hidden = new Set<Object3D>()

  /** The weapons in the hands, forged anew; false if they are not what they were. */
  const dress = (arms: Object3D): boolean => {
    const meshes = THINGS.map((t) => arms.children.find((o) => o.name === `siege-${t}s`) as InstancedMesh | undefined)
    if (meshes.some((m) => !m?.isInstancedMesh)) return false
    if (plain.has(meshes[0]!)) return true
    const shapes = THINGS.map(forge)
    shapes.forEach((g, i) => g.setAttribute('aFade', shares.attributes[i]))
    if (!look) ready((look = finish()))
    meshes.forEach((m, i) => {
      plain.set(m!, { geometry: m!.geometry, material: m!.material })
      m!.geometry = shapes[i]
      m!.material = look!.mat
    })
    return true
  }
  const settle = (): void => {
    const arms = scene.children.find((o) => o.name === ARMS)
    if (!arms) return
    try {
      if (!dress(arms)) console.warn('siege-forged-arms: the soldiers keep their plain weapons.')
    } catch (e) {
      console.warn('siege-forged-arms: the soldiers keep their plain weapons.', e)
    }
    // (only where the first set is there: nobody is to stand with empty hands)
    for (const set of scene.children) if (DOUBLES.includes(set.name)) for (const o of set.children) {
      if (!(o as InstancedMesh).isInstancedMesh || o.name === FLYING || !o.visible) continue
      o.visible = false
      hidden.add(o)
    }
  }
  const came = ({ child }: { child: Object3D }): void => {
    if (child.name === ARMS || DOUBLES.includes(child.name)) settle()
  }
  const went = ({ child }: { child: Object3D }): void => {
    if (child.name === ARMS) shares.forget()
    if (DOUBLES.includes(child.name)) for (const o of child.children) hidden.delete(o)
  }
  scene.addEventListener('childadded', came)
  scene.addEventListener('childremoved', went)
  settle()

  // in a shield wall the grand army's soldiers hold their weapons as with a foe before them, and so does any shieldbearer who stands
  let braced = false
  const undo = [
    take(Army.prototype, 'step', (own) => function (this: Army, dt) {
      own.call(this, dt)
      braced = this.brace > BRACED
    }),
    take(Arms.prototype, 'carry', (own) => function (this: Arms, b, band, at, key, role, dye) {
      if ((braced && isGrand(key)) || (role === 'shieldbearer' && this.how[HOW.pace] < STANDS)) this.how[HOW.struck] = 0
      own.call(this, b, band, at, key, role, dye)
      if (look) shares.armed((this as unknown as { counts: Int32Array }).counts, band, at)
    }),
    take(Arms.prototype, 'begin', (own) => function (this: Arms, dt) {
      shares.begin()
      own.call(this, dt)
    }),
    take(Crowd.prototype, 'end', (own) => function (this: Crowd) {
      own.call(this)
      if (look) shares.end()
    }),
  ]
  return () => {
    for (const f of undo) f()
    scene.removeEventListener('childadded', came)
    scene.removeEventListener('childremoved', went)
    for (const o of hidden) o.visible = true
    hidden.clear()
    for (const [m, was] of plain) {
      m.geometry.dispose()
      Object.assign(m, was)
    }
    plain.clear()
    look?.dispose()
    look = null
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-forged-arms',
  label: 'Forged arms',
  mount: (ctx) => outfit(ctx.scene, (f) => {
    for (const t of f.pictures) ctx.renderer.initTexture(t)
  }),
}

export default plugin
