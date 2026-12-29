import { Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import type { CutsceneOptions, Ground, SiegeCutscene } from '../../bases/siege/cutscene/index.ts'
import { marchLeft } from '../../bases/siege/cutscene/plan.ts'
import type { FeaturePlugin } from '../types.ts'
import { wings } from './camp.ts'
import { Air } from './air.ts'
import { Flight, RETURN, timing } from './flight.ts'
import { afternoon } from './light.ts'
import { foothills } from './hills.ts'
import { Works } from './works.ts'

const siblings = import.meta.env ? import.meta.glob([
  '../siege-bf-terrain-lod/register.ts', '../siege-bf-trench-lines/register.ts', '../siege-citadel/register.ts',
]) : {}

interface Stage {
  h: Stage3Host
  side: string
  match: SiegeMatch
  cutscene: SiegeCutscene | null
  walkUp(): void
}
interface Reel {
  o: CutsceneOptions
  t: number
  fov: number
  spots: readonly Ground[]
  times: SiegeCutscene['times']
  film(): void
  place(): void
  draw(): void
  dispose(): void
}

export function direct(cut: Reel, match: SiegeMatch, h: Pick<Stage3Host, 'tier'>, paths = siblings, finished?: () => void): () => void {
  const { o, times, film, draw, dispose } = cut
  const low = h.tier() === 'low'
  const flight = new Flight(o, cut.fov, match.ground.field.camp.minZ, !!paths['../siege-citadel/register.ts'])
  const air = new Air(o, cut.spots, match.o.seed, low)
  const hills = paths['../siege-bf-terrain-lod/register.ts'] ? null : foothills(match.o.seed)
  const works = paths['../siege-bf-trench-lines/register.ts'] ? null : new Works(match, o, low)
  const camp = match.ground.field.camp
  const tents = wings(camp.minZ, camp.maxZ, o, cut.spots, match.o.seed)
  const light = afternoon(o.scene, flight, !!o.reduceMotion)
  const overlay = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.ebsw-root')
  const style = overlay && document.createElement('style')
  if (style) {
    style.textContent = `
      @media (orientation:portrait) {
        .ebsw-root .ebsw-bar { height:9vh }
        .ebsw-root .ebsw-title { bottom:13vh; font-size:clamp(24px,8vw,38px) }
      }
      .ebsw-root .ebsw-skip { right:max(48px,env(safe-area-inset-right)); top:max(16px,env(safe-area-inset-top)) }
      @media (orientation:landscape) { .ebsw-root .ebsw-skip { top:calc(var(--ebsw-bar) + 6px) } }
    `
    overlay?.append(style)
  }
  o.scene.add(air.mesh)
  if (hills) o.scene.add(hills)
  if (tents) o.scene.add(tents.group)
  if (works) o.scene.add(works.group)
  cut.times = timing()
  const shoot = () => {
    const share = cut.t / cut.times.total
    flight.frame(share, h.tier() === 'high')
    air.step(o.reduceMotion ? 0 : cut.t, marchLeft(cut.t, cut.times), flight.weight)
    if (tents) tents.group.visible = share < RETURN
    if (hills) hills.visible = share < RETURN
    if (works) works.group.visible = share < RETURN
  }
  const ranks = () => {
    draw.call(cut)
    if (works?.group.visible) works.draw(o, cut.t)
  }
  let live = true
  const release = () => {
    if (!live) return
    live = false
    light()
    style?.remove()
    air.dispose()
    tents?.dispose()
    hills?.removeFromParent()
    hills?.geometry.dispose()
    hills?.material.dispose()
    works?.dispose()
    cut.film = film
    cut.draw = draw
    cut.dispose = dispose
    cut.times = times
    finished?.()
  }
  cut.film = shoot
  cut.draw = ranks
  cut.dispose = () => {
    release()
    dispose.call(cut)
  }
  // The constructor has already placed the first frame behind the loader.
  cut.place()
  shoot()
  return release
}

const plugin: FeaturePlugin = {
  id: 'siege-bf-intro-flyover',
  label: 'Flight to the War Gate',
  modes: ['siege'],
  mount(ctx) {
    const proto = Stage3.prototype as unknown as Stage
    const own = proto.walkUp
    let release: (() => void) | undefined
    const walkUp = function (this: Stage): void {
      own.call(this)
      if (ctx.mode !== 'siege' || this.side !== 'attacker' || !this.cutscene) return
      release?.()
      release = direct(this.cutscene as unknown as Reel, this.match, this.h, siblings, () => { release = undefined })
    }
    proto.walkUp = walkUp
    return () => {
      if (proto.walkUp === walkUp) proto.walkUp = own
      release?.()
    }
  },
}
export default plugin
