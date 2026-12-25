import * as THREE from 'three'
import { FACTION_COLORS, FACTION_IDS, toElement, toFaction, type FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Effects } from './effects.ts'
import { Shots } from './shots.ts'
import { Contacts, Court } from './stage.ts'
import { Surfaces } from './surfaces.ts'

type Child = { child: THREE.Object3D }
const cloth = /coat|wrap|cloth|fabric|leather|cloak|cape|robe|under/
const armor = /armou?r|plate|guard|helm|lacquer|metal|buckle|trim|brass|gold|blade|shield|sword|mail|gauntlet/

// City raiders wear a different faction from the wall. The first vertices
// in the torso batch are the breastplate, painted at 55% of the main dye.
function company(group: THREE.Object3D, fallback: FactionId) {
  const body = group.children[0]
  if (!(body instanceof THREE.Mesh)) return fallback
  const a = body.geometry.attributes.color
  if (a) for (const f of FACTION_IDS) {
    const c = new THREE.Color(FACTION_COLORS[f].main).multiplyScalar(.55)
    if (Math.abs(c.r-a.getX(0))+Math.abs(c.g-a.getY(0))+Math.abs(c.b-a.getZ(0)) < .001) return f
  }
  return fallback
}

export class Combat {
  readonly group = new THREE.Group()
  readonly surfaces = new Surfaces()
  readonly contacts = new Contacts(this.group)
  readonly fx: Effects | null
  readonly raid: CityDefense | null
  private readonly court: Court | null
  private readonly shots: Shots | null
  private readonly home: FactionId
  private readonly host: THREE.Object3D
  private readonly listeners = new Map<THREE.Object3D, (e: Child) => void>()

  constructor(host: THREE.Object3D, home: FactionId, duel: boolean, raid: CityDefense | null) {
    this.host = host
    this.home = home
    this.raid = raid
    this.group.name = 'astra-combat-realism'
    const lit = !(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
    this.fx = duel || raid ? new Effects(this.group,lit) : null
    this.shots = this.fx ? new Shots(this.fx,this.surfaces) : null
    this.court = duel ? new Court(this.group,lit) : null
    if (raid) {
      raid.group.traverse(this.city)
    } else {
      for (const child of host.children) this.inspect(child)
      host.addEventListener('childadded',this.added)
      host.addEventListener('childremoved',this.removed)
    }
    host.add(this.group)
  }

  private city = (o: THREE.Object3D) => {
    if (o.name === 'wall-defense-garrison') {
      const f = company(o,this.home)
      for (const part of o.children) {
        if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial)
          this.surfaces.apply(part.material,'company',f)
      }
      if (o.children[0]) this.contacts.add(o.children[0])
    }
    if (!(o instanceof THREE.Mesh)) return
    if (o.material.name === 'raid-ram') {
      this.surfaces.apply(o.material,'gear',this.home)
      if (o.name === 'raid-ram-shed') this.contacts.add(o)
    }
    this.shots?.city(o,this.home)
  }

  private dress(o: THREE.Object3D, f: FactionId) {
    if (!(o instanceof THREE.Mesh)) return
    const m = o.material
    if (!(m instanceof THREE.MeshStandardMaterial)) return
    if (o.name === 'body') this.surfaces.apply(m,'plate',f)
    else if (cloth.test(m.name)) this.surfaces.apply(m,'cloth',f)
    else if (armor.test(m.name)) this.surfaces.apply(m,'plate',f)
    else if (o.parent?.name === 'sword' || o.parent?.name === 'gold') this.surfaces.apply(m,'gear',f)
  }

  private crowd = ({ child }: Child) => {
    if (!(child instanceof THREE.InstancedMesh)) return
    for (const f of FACTION_IDS) {
      if (!child.name.startsWith('crowd-' + toElement(f) + '-')) continue
      this.dress(child,f)
      this.contacts.add(child)
      break
    }
  }

  private watch(parent: THREE.Object3D, listener: (e: Child) => void) {
    for (const child of parent.children) listener({ child })
    parent.addEventListener('childadded',listener)
    this.listeners.set(parent,listener)
  }

  private inspect(o: THREE.Object3D) {
    if (o === this.group) return
    if (o.name === 'crowd') return this.watch(o,this.crowd)
    if (o.name === 'horde') {
      for (const part of o.children) if (part instanceof THREE.Mesh && part.material.name === 'horde-gear')
        this.surfaces.apply(part.material,'gear',this.home)
      return
    }
    // Figure retains the 'keep' bar even when its body switches between
    // the crowd, a lent captain and the full rig. Read the original accent.
    const twist = o.children[0]
    if (twist instanceof THREE.Group) {
      const bar = twist.children.find(c => c.name === 'keep')?.children[1]
      if (bar instanceof THREE.Mesh && bar.material instanceof THREE.MeshBasicMaterial) {
        const accent = bar.material.color.getHex()
        const f = FACTION_IDS.find(id => FACTION_COLORS[id].accent === accent) ?? this.home
        const paint = (part: THREE.Object3D) => this.dress(part,f)
        this.watch(twist,({ child }) => child.traverse(paint))
        this.contacts.add(o)
        return
      }
    }
    if (!this.court) return
    if (o.name === 'ground') {
      o.traverse(child => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial)
          this.surfaces.apply(child.material,'court',this.home)
      })
      return
    }
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      const key = o.material.customProgramCacheKey()
      if (o.name === 'arena-stone' || o.name === 'arena-plaster' || key === 'eb-ruin-stone' ||
        key === 'eb-ruin-plaster' || (o.material.map && key.includes('far-haze') && o.material.roughness === .95))
        this.surfaces.apply(o.material,'masonry',this.home)
    }
    this.shots?.add(o)
  }

  private added = ({child}: Child) => this.inspect(child)
  private removed = ({child}: Child) => {
    this.shots?.remove(child)
    this.contacts.remove(child)
    const parent = child.name === 'crowd' ? child : child.children[0]
    const listener = this.listeners.get(parent)
    if (listener) {
      parent.removeEventListener('childadded',listener)
      this.listeners.delete(parent)
    }
  }

  update(dt: number) {
    this.contacts.update()
    if (!this.fx) return
    this.fx.begin(dt)
    this.court?.show(this.fx)
    this.shots?.update(dt,this.raid)
    this.fx.end(dt)
  }

  dispose() {
    this.host.removeEventListener('childadded',this.added)
    this.host.removeEventListener('childremoved',this.removed)
    for (const [o,listener] of this.listeners) o.removeEventListener('childadded',listener)
    this.group.removeFromParent()
    this.shots?.dispose()
    this.fx?.dispose()
    this.contacts.dispose()
    this.court?.dispose()
    this.surfaces.dispose()
    this.group.clear()
  }
}

let active: Combat | null = null
function clear() {
  active?.raid?.group.removeEventListener('removed',clear)
  active?.dispose()
  active = null
}

function city(ctx: FeatureContext) {
  // The hook returns the live defense, including its own renderer's scene
  // graph. A new raid may start without a mode change.
  const raid = ctx.hook<CityDefense | null>('cityRaid')
  if (raid === (active?.raid ?? null)) return
  clear()
  if (raid?.group.parent) {
    active = new Combat(raid.group.parent,raid.walls.faction,false,raid)
    raid.group.addEventListener('removed',clear)
  }
}

const plugin: FeaturePlugin = {
  id: 'astra-combat-realism',
  label: 'Battlefield armor, arena lighting and elemental impacts',
  mount() {
    return clear
  },
  onModeChange(ctx,mode) {
    clear()
    if (mode === 'city') return city(ctx)
    if (mode === 'base' || mode === 'menu' || mode === 'visit') return
    active = new Combat(ctx.scene,toFaction(ctx.element),mode === 'duel',null)
  },
  update(ctx,dt) {
    if (ctx.mode === 'city') city(ctx)
    active?.update(ctx.paused ? 0 : dt)
  },
}

export default plugin
