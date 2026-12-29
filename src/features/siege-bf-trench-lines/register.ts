import type { Object3D } from 'three'
import { Stage3, joinSieges, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import type { Trenches } from './looks.ts'
import { plan, type TrenchSegment } from './plan.ts'

const siblings: Record<string, { FIELD_ARMY?: { second: number }; WORKS?: { before: number[] } }> = import.meta.env
  ? import.meta.glob(['../siege-field-army/rules.ts', '../siege-field-works/rules.ts'], { eager: true }) : {}

interface Stage { h: Stage3Host }
interface Field {
  cuts: readonly TrenchSegment[]
  h?: Stage3Host
  looks?: Trenches
  ready?: Promise<void>
  restore?: () => void
}
const fields = new Map<SiegeMatch, Field>()
const empty = Object.freeze([])

/** For battle-line orders. Available from muster through disposal, in world metres. */
export function trenchSegments(match: SiegeMatch): readonly TrenchSegment[] {
  return fields.get(match)?.cuts ?? empty
}

function remove(m: SiegeMatch): void {
  const field = fields.get(m)
  if (!field) return
  fields.delete(m)
  field.restore?.()
  field.looks?.dispose()
  m.solidsKey++
}

const plugin: FeaturePlugin = {
  id: 'siege-bf-trench-lines',
  label: 'Manned trench lines',
  modes: ['siege'],
  mount(ctx) {
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker' || ctx.mode !== 'siege') return null
      const army = siblings['../siege-field-army/rules.ts']?.FIELD_ARMY
      const works = siblings['../siege-field-works/rules.ts']?.WORKS
      const cuts = plan(m.ground.field, army?.second, works?.before?.[0])
      const field: Field = { cuts }
      fields.set(m, field)
      return {
        figures: [],
        step() {},
        info: () => ({ id: plugin.id, cuts, parapets: field.looks?.solid.length ?? 0 }),
      }
    })
    const proto = Stage3.prototype
    const { init, ready, circles } = proto
    const world = SiegeWorld.prototype
    const { update, dispose } = world
    const matchOf = (w: SiegeWorld) => (w as unknown as { match: SiegeMatch }).match
    const start = proto.init = function (this: Stage3) {
      init.call(this)
      const m = this.match, field = fields.get(m)
      if (!field) return
      const { h } = this as unknown as Stage
      field.h = h
      field.ready = import('./looks.ts').then(({ Trenches }) => {
        if (fields.get(m) !== field) return
        const view = field.looks = new Trenches(m, h, field.cuts)
        // SiegeWorld already holds the original survey for its buildings. Only
        // the stage's troop drawer needs the new footing.
        const old = h.heightAt
        const at = h.heightAt = (x, z) => old(x, z) + view.offset(x, z)
        field.restore = () => { if (h.heightAt === at) h.heightAt = old }
        m.solidsKey++
      }).catch(e => {
        remove(m)
        console.warn('siege-bf-trench-lines: field left open', e)
      })
    }
    const wait = proto.ready = async function (this: Stage3) {
      await ready.call(this)
      await fields.get(this.match)?.ready
    }
    const walls = proto.circles = function (this: Stage3) {
      const out = circles.call(this)
      const view = fields.get(this.match)?.looks
      if (view) out.push(...view.solid)
      return out
    }
    const draw = world.update = function (this: SiegeWorld, dt, camera, sallied) {
      update.call(this, dt, camera, sallied)
      const m = matchOf(this)
      const field = fields.get(m)
      const view = field?.looks
      if (!view || !field.h) return
      const h = field.h
      view.frame(dt, camera.position.x, camera.position.z, h.tier(), h.reduceMotion() || m.stage !== 'outer' || !!m.result)
      // game.ts has just placed the root on the uncut height this frame.
      const hero = h.hero()
      const root = (hero?.figure as { root?: Object3D } | undefined)?.root
      if (hero && root) root.position.y += view.offset(hero.x, hero.z)
    }
    const end = world.dispose = function (this: SiegeWorld) {
      remove(matchOf(this))
      dispose.call(this)
    }
    return () => {
      leave()
      if (proto.init === start) proto.init = init
      if (proto.ready === wait) proto.ready = ready
      if (proto.circles === walls) proto.circles = circles
      if (world.update === draw) world.update = update
      if (world.dispose === end) world.dispose = dispose
      for (const m of fields.keys()) remove(m)
    }
  },
}
export default plugin
