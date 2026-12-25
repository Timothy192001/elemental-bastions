import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { RAIDERS, type CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { Stage3 } from '../../bases/integration/stage3/index.ts'
import { impacts, type ImpactVisuals } from '../../game/impact-visuals.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { heightAt, surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Field } from './pool.ts'

type Siege = Stage3['match']
type Figures = ReturnType<Siege['figures']>

const empty: Figures = []

class Battlefield {
  readonly field = new Field()
  private siege: Siege | null = null
  private troops: Figures = empty
  private city: CityDefense | null = null
  private home: FactionId = 'stone'
  private readonly ids = new Int32Array(512)
  private readonly health = new Float64Array(512)
  private phase = ''

  reset() {
    this.field.mesh.removeFromParent()
    this.field.clear()
    this.ids.fill(-1)
    this.siege = this.city = null
    this.troops = empty
  }

  update(ctx: FeatureContext, dt: number) {
    if (ctx.mode === 'city') {
      const raid = ctx.hook<CityDefense | null>('cityRaid')
      if (!raid?.group.parent) {
        if (this.city) this.reset()
        return
      }
      if (raid !== this.city) {
        this.reset()
        this.city = raid
        this.home = ctx.hook<{ faction: FactionId }>('cityInfo').faction
        raid.group.parent.add(this.field.mesh)
        // The city has a separate GL context. Submit a zero-area quad at setup, before wave one.
        this.field.data.fill(0)
        this.field.mesh.geometry.instanceCount = 1
        this.field.mesh.visible = true
        return
      }
      this.defend(raid)
    } else {
      if (ctx.mode !== 'duel' && ctx.mode !== 'siege') return
      if (this.phase !== ctx.phase) {
        this.phase = ctx.phase
        if (ctx.phase !== 'play') this.reset()
      }
      if (ctx.phase !== 'play' || ctx.paused) return
      if (ctx.mode === 'siege') {
        const match = ctx.hook<Siege | null>('siegeMatch')
        if (this.siege !== match) {
          this.reset()
          this.siege = match
          // Stage3 repopulates this same array as it draws. Calling figures every tick
          // would rebuild the list and run its dead-body cleanup a second time.
          if (match) this.troops = match.figures()
        }
        if (!match) return
        this.army(match)
      }
      if (!this.field.mesh.parent) ctx.scene.add(this.field.mesh)
    }
    this.field.flush(dt)
  }

  private army(match: Siege) {
    for (let i = 0; i < this.troops.length; i++) {
      const f = this.troops[i]
      const slot = f.key & 255
      const count = f.soldier?.hitsN ?? -f.hitT
      const hit = this.ids[slot] === f.key && count > this.health[slot]
      this.ids[slot] = f.key
      this.health[slot] = count
      if (f.alive) this.field.rank(match.o[f.side], f.x, heightAt(f.x,f.z)+f.lift, f.z, f.scale)
      if (hit) {
        const by = f.side === 'attacker' ? match.o.defender : match.o.attacker
        this.field.hit(by, f.x, surfaceAt(f.x,f.z)+f.lift, f.z, .83*f.scale)
      }
    }
  }

  private defend(city: CityDefense) {
    const guards = city.walls.garrison.soldiers
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i], slot = 256 + (g.id & 255)
      if (this.ids[slot] === g.id && this.health[slot] > g.hp) {
        this.field.hit(RAIDERS[this.home], g.x, g.y, g.z, .76)
      }
      this.ids[slot] = g.id
      this.health[slot] = g.hp
      if (g.hp > 0) this.field.rank(this.home, g.x, g.y, g.z, 1)
    }
    const enemies = city.raid.raiders
    for (let i = 0; i < enemies.length; i++) {
      const r = enemies[i], slot = r.id & 255
      if (this.ids[slot] === r.id && this.health[slot] > r.hp) {
        const y = city.walls.space.floorAt(r.x,r.z,r.y)
        if (r.y-y < 1.8) this.field.hit(this.home,r.x,y,r.z,.87)
      }
      this.ids[slot] = r.id
      this.health[slot] = r.hp
      if (r.hp > 0) this.field.rank(RAIDERS[this.home],r.x,r.y,r.z,1)
    }
  }
}

let live: Battlefield | null = null

const plugin: FeaturePlugin = {
  id: 'astra-battlefield-fx-v6',
  label: 'Battlefield backlight and elemental impacts',
  mount(ctx) {
    const battle = new Battlefield()
    const { field } = battle
    ctx.renderer.compile(field.mesh, ctx.camera, ctx.scene)
    field.calm = getSettings().reduceMotion
    const off = onSettingsChange(s => { field.calm = s.reduceMotion })
    live = battle
    // One listener for the entire visit, including rematches. Preserve other listeners.
    const bus = impacts()
    const original = bus?.blast
    const own = Object.prototype.hasOwnProperty.call(bus ?? {}, 'blast')
    const hear: ImpactVisuals['blast'] = function(el,x,y,z,size,flash) {
      original!.call(bus,el,x,y,z,size,flash)
      if (live !== battle || ctx.mode !== 'duel' || ctx.phase !== 'play' || ctx.paused || size < .25) return
      const ground = surfaceAt(x,z)
      if (Math.abs(y-ground) < 2.1) field.hit(toFaction(el),x,ground,z,.6+size*.48)
    }
    if (bus) bus.blast = hear
    return () => {
      if (bus?.blast === hear && original) {
        if (own) bus.blast = original
        else delete (bus as Partial<ImpactVisuals>).blast
      }
      off()
      field.dispose()
      live = null
    }
  },
  onModeChange() { live?.reset() },
  update(ctx,dt) { live?.update(ctx,dt) },
}
export default plugin
