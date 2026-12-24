// One adapter for each station: it fetches its module, opens it with what it asks for, and takes it apart again. The
// game's side (purse, army, sieges, settings) comes in through `StationPorts`, the modules through `Modules`, so every
// adapter can be run in a test with neither.
import type { Deployment } from '../../bases/city-expansion/attack-siege-planning/index.ts'
import type { BountyPurse } from '../../bases/city-expansion/daily-bounties-quests/bountyStore.ts'
import type { SharedGameSettings } from '../../bases/city-expansion/graphics-settings-menu/index.ts'
import type { CampaignMission, CampaignVault, MissionId } from '../../bases/city-expansion/single-player-campaign/index.ts'
import type { WarRoomStatus } from '../../bases/city-expansion/war-room/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { SiegeFight } from '../../bases/integration/stage2/fights.ts'
import type { MatchOptions } from '../../bases/integration/stage3/types.ts'
import type { BaseLayout } from '../../bases/layout/index.ts'
import type { LiveStation, Station, StationHost } from './deck.ts'
import type { Modules } from './modules.ts'
import type { StationId } from './rules.ts'
import { SettingsBridge, closePanel } from './settings-bridge.ts'

/** A campaign mission as a siege that can be planned and fought. */
export interface MissionSiege {
  fight: SiegeFight
  baseName: string
  options: MatchOptions
}

export interface StationPorts {
  /** Opens one of the base's own screens. */
  openBase(place: 'blacksmith'): boolean
  layout(faction: FactionId): BaseLayout
  turrets(): number
  warStatus(faction: FactionId): WarRoomStatus
  /** Why nobody can march, or null. */
  blocked(faction: FactionId): string | null
  vault: CampaignVault
  siege(faction: FactionId, m: CampaignMission): MissionSiege
  /** Starts it as it was planned. False: no siege can be started from here. */
  march(faction: FactionId, m: CampaignMission, s: MissionSiege, d: Deployment): boolean
  settings: {
    read(): SharedGameSettings
    watch(fn: () => void): () => void
    /** The host's own way in to write them; without it the game's panel is used. */
    update?(patch: Partial<SharedGameSettings>): void
    /** The game's settings panel. */
    openAll(accent: string, onClose: () => void): void
  }
}

/** A module's screen as it comes: made, opened, closed, destroyed. */
interface Screen {
  readonly isOpen: boolean
  close(): void
  destroy(): void
}

const live = (s: Screen, update?: (dt: number) => void): LiveStation => ({
  get isOpen() { return s.isOpen },
  update,
  close: () => s.close(),
  destroy: () => s.destroy(),
})

/** Opens a screen; one that did not open is taken off the page. */
function show<S extends Screen>(s: S, open: (s: S) => unknown, update?: (dt: number) => void): LiveStation | null {
  open(s)
  if (s.isOpen) return live(s, update)
  s.destroy()
  return null
}

/** `every` seconds `act` once. */
function beat(every: number, act: () => void): (dt: number) => void {
  let t = 0
  return (dt) => {
    if ((t += dt) < every) return
    t = 0
    act()
  }
}

export function createStations(load: Modules, p: StationPorts): Record<StationId, Station> {
  /** The last plan for each mission, for the next time on this visit to the page. */
  const plans = new Map<MissionId, unknown>()

  /** The hero on a stage of their own, or a word about why not. */
  const stage = async (h: StationHost, yard?: BaseLayout) => {
    const studio = await (await load.studio()).makeStudio(h.faction, yard)
    if (!studio) h.say('Your hero could not be loaded. Try again in a moment.')
    return studio
  }

  return {
    blacksmith: async () => ({ open: () => (p.openBase('blacksmith') ? 'elsewhere' : null) }),

    async market(h) {
      const { createMarketplace } = await load.market()
      return { open: () => show(createMarketplace({ faction: () => h.faction, onClose: h.done }), (s) => s.open()) }
    },

    async bounties(h) {
      const m = await load.bounties()
      const purse: BountyPurse = m.basePurse
      return { open: () => show(m.createBountyBoard({ purse, reduceMotion: () => h.reduceMotion, onClose: h.done }), (s) => s.open()) }
    },

    async 'war-room'(h) {
      const { createWarRoomUI, cityFromLayout } = await load.warRoom()
      const city = cityFromLayout(p.layout(h.faction), p.turrets())
      return {
        open() {
          const ui = createWarRoomUI({ faction: h.faction, read: () => p.warStatus(h.faction), city: () => city, onClose: h.done })
          // (soldiers go on training while it is read)
          let was = JSON.stringify(p.warStatus(h.faction))
          return show(ui, (s) => s.open(), beat(5, () => {
            const now = JSON.stringify(p.warStatus(h.faction))
            if (now !== was) ui.refresh()
            was = now
          }))
        },
      }
    },

    async bases(h) {
      const { createBaseSlotsModal } = await load.bases()
      return {
        open: () => show(createBaseSlotsModal({
          onUse(base) {
            h.done()
            h.say(`${base.city.name} is in use now. The city you walk through does not show saved designs yet.`)
          },
          onClose: h.done,
        }), (s) => s.open()),
      }
    },

    async campaign(h, mission) {
      const { createCampaignMap } = await load.campaign()
      return {
        open: () => show(createCampaignMap({
          vault: p.vault,
          blocked: () => p.blocked(h.faction),
          onLaunch: (_preset, m) => h.next('planning', m),
          onClose: h.done,
        }), (s) => s.open(h.faction, mission as MissionId | undefined)),
      }
    },

    /** `asked`: the mission of the campaign map; else the next one to take. */
    async planning(h, asked) {
      const [plan, campaign] = await Promise.all([load.planning(), load.campaign()])
      const m = (asked as CampaignMission | undefined) ?? campaign.nextMission(campaign.loadCampaign().stars)
      return {
        open() {
          const why = p.blocked(h.faction)
          if (why) {
            h.say(`${why} at the Training Ground.`)
            return null
          }
          const s = p.siege(h.faction, m)
          const keep = (a: unknown): void => void plans.set(m.id, a)
          return show(plan.createPlanningMap({
            onConfirm(d, a) {
              keep(a)
              h.done()
              if (!p.march(h.faction, m, s, d)) h.say('The siege could not start. Finish what is going on first.')
            },
            onCancel(a) {
              keep(a)
              if (asked) h.next('campaign', m.id)
              else h.done()
            },
          }), (map) => map.open({ ...s.options, baseName: s.baseName }, plans.get(m.id)))
        },
      }
    },

    async drills(h) {
      const { createTrainingDrills, yardSpots } = await load.drills()
      const layout = p.layout(h.faction)
      const door = yardSpots(layout)?.door
      const studio = door ? await stage(h, layout) : null
      return {
        open() {
          if (!studio || !door) return null
          const drills = createTrainingDrills({
            hero: studio.hero, faction: h.faction, layout, camera: studio.camera, parent: studio.root, groundAt: () => 0,
            reduceMotion: () => h.reduceMotion, onClose: h.done,
          })
          const off = (): void => {
            drills.dispose()
            studio.dispose()
          }
          // (where a hero who walks up to the middle dummy has their camera)
          const { x, z, yaw } = door
          studio.hero.root.position.set(x, 0, z)
          studio.hero.root.rotation.y = yaw
          studio.camera.position.set(x - Math.sin(yaw) * 4.5, 2.2, z - Math.cos(yaw) * 4.5)
          studio.camera.lookAt(x, 1.2, z)
          if (!drills.open(door)) {
            off()
            return null
          }
          studio.start((dt) => drills.update(dt))
          return { get isOpen() { return drills.isOpen }, close: () => drills.close(), destroy: off }
        },
        drop: () => studio?.dispose(),
      }
    },

    async wardrobe(h) {
      const [{ createHeroWardrobe }, studio] = await Promise.all([load.wardrobe(), stage(h)])
      if (!studio) return { open: () => null }
      const w = createHeroWardrobe(studio.hero, {
        stage: { camera: studio.camera, figure: studio.hero.root, surface: studio.canvas }, onClose: h.done,
      })
      const off = (): void => {
        w.dispose()
        studio.dispose()
      }
      // (the saved outfit first, so that nobody sees them change; without its file they come as they are)
      await w.dressed.catch(() => false)
      return {
        open() {
          w.open()
          studio.start((dt) => {
            studio.hero.update(dt, 0)
            w.update(dt)
          })
          return { get isOpen() { return w.isOpen }, close: () => w.close(), destroy: off }
        },
        drop: off,
      }
    },

    async settings(h) {
      const { settingsDrawer, baseSettings, gameLink } = await load.settings()
      const { read, watch, update, openAll } = p.settings
      return {
        open() {
          /** The game's whole panel is shown. */
          let panel = false
          let gone = false
          const closed = (): void => {
            if (!panel || gone) return
            panel = false
            h.done()
          }
          const showAll = (): void => openAll(h.accent, closed)
          // (its keys must not be heard while it is unseen)
          const bridge = update ? null : h.aside(() => new SettingsBridge(showAll))
          const unlink = baseSettings.link(gameLink({ read, watch, write: (c) => (update ? update(c) : bridge!.result.write(c)) }))
          // (the panel's place on the page is under the city)
          document.body.classList.add('ebcs-over')
          settingsDrawer.open({
            place: 'base', accent: h.accent, onClose: h.done,
            onMore() {
              panel = true
              if (!bridge) return h.aside(showAll).hear()
              bridge.result.reveal()
              bridge.hear()
            },
          })
          return {
            get isOpen() { return settingsDrawer.isOpen || panel },
            close: () => settingsDrawer.close(),
            destroy() {
              gone = true
              settingsDrawer.close()
              unlink()
              if (bridge) bridge.result.dispose()
              else if (panel) closePanel()
              document.body.classList.remove('ebcs-over')
            },
          }
        },
      }
    },

    async tour(h) {
      const { createOnboardingTour } = await load.tour()
      return {
        open() {
          const { city } = h
          if (!city) {
            h.say('Walk your city first.')
            return null
          }
          let on = true
          let bye = 0
          let tour: ReturnType<typeof createOnboardingTour> | null = createOnboardingTour({
            layout: p.layout(h.faction), parent: city, reduceMotion: () => h.reduceMotion,
          })
          // (whoever asks for it wants it from the start)
          tour.restart()
          city.classList.add('ebcs-touring')
          return {
            ambient: true,
            get isOpen() { return on },
            update(dt, at) {
              tour?.update(dt, at)
              // (its last words first)
              if (tour && !tour.active && (bye += dt) > 7) on = false
            },
            close: () => void (on = false),
            destroy() {
              on = false
              tour?.destroy()
              tour = null
              city.classList.remove('ebcs-touring')
            },
          }
        },
      }
    },
  }
}
