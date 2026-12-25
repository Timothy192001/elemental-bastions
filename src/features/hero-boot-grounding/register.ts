// Hero boot grounding: leather boots that stand on the paving. For the heroes of the walkable city, its raid and visits;
// on the match field fighters have had their contact shadows all along. No hook hands out a hero, so each is met where it
// is posed: `BaseHero.update` is wrapped while this feature is on (README.md).
import type * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { Boots } from './boots.ts'

const worn = new Map<BaseHero, Boots>()
/** a hero whose boots cannot be done is left as they are */
const failed = new WeakSet<BaseHero>()

function sceneOf(o: THREE.Object3D): THREE.Scene | null {
  let top = o
  while (top.parent) top = top.parent
  return (top as THREE.Scene).isScene ? (top as THREE.Scene) : null
}

function leave(hero: BaseHero): void {
  const boots = worn.get(hero)
  worn.delete(hero)
  boots?.off()
}

/** A hero has just been posed. Never throws: this runs inside the city's own frame. */
function meet(hero: BaseHero, dt: number): void {
  if (failed.has(hero)) return
  try {
    let boots = worn.get(hero)
    if (!boots) {
      // (one that stands in no scene is being measured or baked, not looked at)
      const scene = sceneOf(hero.root)
      if (!scene) return
      worn.set(hero, (boots = new Boots(hero, scene)))
    }
    boots.update(dt)
  } catch (e) {
    console.warn("The hero's boots could not be set down:", e)
    failed.add(hero)
    leave(hero)
  }
}

const plugin: FeaturePlugin & { readonly worn: ReadonlyMap<BaseHero, Boots> } = {
  id: 'hero-boot-grounding',
  label: 'Hero boot grounding',

  mount() {
    const proto = BaseHero.prototype
    const { update, dispose } = proto
    let live = true
    const posed: BaseHero['update'] = function (this: BaseHero, dt, level) {
      update.call(this, dt, level)
      if (live && dt > 0) meet(this, dt)
    }
    const gone: BaseHero['dispose'] = function (this: BaseHero) {
      if (live) leave(this)
      dispose.call(this)
    }
    proto.update = posed
    proto.dispose = gone
    return () => {
      // (if somebody has wrapped ours since, it stays and only passes on)
      live = false
      if (proto.update === posed) proto.update = update
      if (proto.dispose === gone) proto.dispose = dispose
      for (const hero of [...worn.keys()]) leave(hero)
    }
  },

  /** For checks. */
  get worn() {
    return worn
  },
}

export default plugin
