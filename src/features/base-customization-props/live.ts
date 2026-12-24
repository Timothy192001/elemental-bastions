// The running part: finds the city when it is entered, puts the design of the base in use on its pads, and lets it be changed.
import * as THREE from 'three'
import type { Detail } from '../../bases/city-details/banners-emblems-water/index.ts'
import type { FeatureContext } from '../types.ts'
import { padOf, seatOf, shotOf, type PadId, type PropChoice } from './props.ts'
import { SceneWatch, viewOf, type City } from './scene-watch.ts'
import { PropSolids } from './solids.ts'
import { DecorStage } from './stage.ts'
import { loadDecor, saveProp } from './store.ts'
import { addStyles } from './styles.ts'
import { DecorPanel } from './ui.ts'
import { PropWorkshop } from './visuals.ts'

/** A picture held longer than this (s) had something over it: the base in use may be another one now. */
const HELD = 0.25

interface Visit {
  city: City
  stage: DecorStage
  panel: DecorPanel
  mark: THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  /** the save slot shown */
  slot: string
  drawn: number
  still: number
  view: string
}

export interface Decorating {
  update(dt: number): void
  modeChanged(): void
  /** Every key on the window, before the city hears it. */
  key(e: KeyboardEvent): void
  info(): { slot: string; pads: PadId[]; open: boolean } | null
  dispose(): void
}

export function startDecorating(ctx: FeatureContext): Decorating {
  const watch = new SceneWatch()
  const solids = new PropSolids(() => ctx.mode === 'city')
  const unstyle = addStyles()
  let visit: Visit | null = null

  const showAt = (v: Visit, id: PadId): void => {
    const pad = padOf(id)
    const seat = seatOf(pad, viewOf(v.city.scene) ?? 'outpost')
    const wall = pad.radius === 0
    v.mark.position.set(seat.x, seat.y + (wall ? 0 : 0.06), seat.z - (wall ? 0.04 : 0))
    v.mark.rotation.set(wall ? Math.PI : -Math.PI / 2, 0, 0)
    v.mark.scale.setScalar(wall ? 1 : pad.radius)
    v.mark.visible = true
    const { from, to } = shotOf(pad, innerHeight > innerWidth)
    ctx.hook('cityView', from, to)
  }

  const shut = (): void => {
    if (!visit?.panel.isOpen) return
    visit.panel.close()
    visit.mark.visible = false
    ctx.hook('cityView', null)
  }

  const reread = (v: Visit): void => {
    const { slot, decor } = loadDecor()
    v.slot = slot
    void v.stage.show(decor)
  }

  const enter = (city: City): Visit => {
    const { quality, at } = ctx.hook<{ quality: Detail; at: { x: number; z: number; yaw: number } | null }>('cityInfo')
    // (this came in after the city had opened: standing the hero where they stand makes it tell its solids again)
    if (!solids.heard && at) ctx.hook('cityWarp', at.x, at.z, at.yaw)
    const stage = new DecorStage(city, new PropWorkshop(quality, city.renderer.shadowMap.enabled), (list) => solids.set(list))
    const mark = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.RingGeometry(0.94, 1.04, 48), new THREE.MeshBasicMaterial({ color: 0xf1ce88, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }))
    mark.visible = false
    stage.root.add(mark)
    const panel = new DecorPanel(city.root, {
      open() {
        const { slot, name, decor } = loadDecor()
        v.slot = slot
        void stage.show(decor)
        panel.open(name, decor)
      },
      close: shut,
      look: (pad) => showAt(v, pad),
      place(pad: PadId, choice: PropChoice | null) {
        const wrong = saveProp(v.slot, pad, choice)
        if (!wrong) void stage.show({ ...stage.decor, [pad]: choice })
        return wrong
      },
    })
    const v: Visit = { city, stage, panel, mark, slot: '', drawn: city.renderer.info.render.frame, still: 0, view: '' }
    reread(v)
    return v
  }

  const leave = (): void => {
    watch.reset()
    if (!visit) return
    const v = visit
    visit = null
    v.panel.dispose()
    v.mark.geometry.dispose()
    v.mark.material.dispose()
    v.stage.dispose()
    solids.forget()
  }

  const elsewhere = (): void => {
    if (visit) reread(visit)
  }
  const turned = (): void => {
    if (visit?.panel.isOpen) showAt(visit, visit.panel.pad)
  }
  addEventListener('storage', elsewhere)
  addEventListener('resize', turned)

  return {
    modeChanged() {
      if (ctx.mode === 'city') return
      shut()
      // (its screens lie over the city, which is still there under them)
      if (ctx.mode !== 'base') leave()
    },

    update(dt) {
      if (visit && !visit.city.renderer.domElement.isConnected) leave()
      if (ctx.mode !== 'city') return
      if (!visit) {
        if (!watch.found) return watch.start()
        visit = enter(watch.found)
      }
      const v = visit
      const { frame } = v.city.renderer.info.render
      if (frame === v.drawn) {
        v.still += dt
        return
      }
      v.drawn = frame
      if (v.still > HELD) reread(v)
      v.still = 0
      const view = viewOf(v.city.scene) ?? 'outpost'
      if (view !== v.view) {
        if (v.view) shut()
        v.view = view
      }
      v.stage.update(dt, view)
    },

    key: (e) => visit?.panel.key(e),

    info: () => visit && { slot: visit.slot, pads: visit.stage.standing(), open: visit.panel.isOpen },

    dispose() {
      if (visit) shut()
      leave()
      solids.dispose()
      removeEventListener('storage', elsewhere)
      removeEventListener('resize', turned)
      unstyle()
    },
  }
}
