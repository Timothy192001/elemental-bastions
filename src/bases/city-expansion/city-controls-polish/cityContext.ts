// What the city offers the player where they stand, and which buttons that makes (pure: no DOM, no three.js).
// Three places for a thumb, never more: `corner` (Jump, or Fire at a cannon), `main` (the one thing to do here) and
// `side` (Orders). Nothing to do here: no button.

export type CityDevice = 'keys' | 'touch' | 'pad'
export type CityAction = 'interact' | 'climb' | 'cannon' | 'leave' | 'fire' | 'orders' | 'jump'
export type CitySlot = 'corner' | 'main' | 'side'
export const CITY_SLOTS: readonly CitySlot[] = ['corner', 'main', 'side']

export interface CityContext {
  /** the station in reach: its name and what one does there */
  station: { name: string; verb: string } | null
  /** the way the stairs in reach go */
  climb: 'up' | 'down' | null
  /** being walked up or down them: the button rests */
  climbing: boolean
  /** the cannon in reach, or the one being served; `load`: what is left of its loading (0 ready .. 1) */
  cannon: { state: 'near' | 'mine'; name: string; load: number } | null
  /** there are soldiers to command; `open`: their orders lie open */
  orders: { open: boolean } | null
  /** a panel is open: every button makes room */
  panel: boolean
  /** the host floats a prompt of its own for the station (`[E] Enter the forge`): no second one for the keyboard */
  prompted: boolean
}

export const noContext = (): CityContext => ({ station: null, climb: null, climbing: false, cannon: null, orders: null, panel: false, prompted: false })

export interface CityButton {
  slot: CitySlot
  action: CityAction
  label: string
  /** the small line over it: whose button this is */
  name: string
  /** 0 ready .. 1 just fired (Fire), pressed in (Orders open) */
  load: number
  on: boolean
}

const button = (slot: CitySlot, action: CityAction, label: string, name = '', load = 0, on = false): CityButton => ({ slot, action, label, name, load, on })

/** The one thing to do here: what E, a tap or X does. A cannon goes before a station, a station before stairs. */
export function mainButton(c: CityContext): CityButton | null {
  if (c.panel) return null
  if (c.cannon?.state === 'mine') return button('main', 'leave', 'Hop off', c.cannon.name)
  if (c.climbing) return null
  if (c.cannon) return button('main', 'cannon', 'Fire Cannon', c.cannon.name)
  if (c.climb) return button('main', 'climb', c.climb === 'up' ? 'Climb Walls' : 'Climb Down', c.station?.name ?? 'Rampart Stairs')
  return c.station && button('main', 'interact', c.station.verb, c.station.name)
}

/** Every button for this moment, at most one a slot. */
export function cityButtons(c: CityContext, device: CityDevice): CityButton[] {
  if (c.panel) return []
  const out: CityButton[] = []
  const mine = c.cannon?.state === 'mine'
  if (mine) out.push(button('corner', 'fire', c.cannon!.load > 0 ? 'Loading' : 'Fire', '', c.cannon!.load))
  // (keys and controllers have a jump of their own)
  else if (device === 'touch') out.push(button('corner', 'jump', 'Jump'))
  const main = mainButton(c)
  if (main && !(c.prompted && device !== 'touch' && (main.action === 'interact' || main.action === 'climb'))) out.push(main)
  if (c.orders) out.push(button('side', 'orders', 'Orders', '', 0, c.orders.open))
  return out
}

/** The parts of the walkable hub (EB OV-31, `WalkableHub`) that are read here. */
export interface HubLike {
  open: string | null
  suspended: boolean
  walker: { feet: number }
  triggers: { near: { station: string; y: number; verb?: string } | null }
}

/** The hub's context: `stations` is its `STATIONS`. */
export function hubContext(hub: HubLike, stations: Readonly<Record<string, { name: string; verb: string }>>): CityContext {
  const c = noContext()
  const near = hub.triggers.near
  c.panel = hub.open !== null || hub.suspended
  c.prompted = true
  if (!near) return c
  const info = stations[near.station] ?? { name: near.station, verb: 'Use' }
  c.station = { name: info.name, verb: near.verb ?? info.verb }
  // (the stairs have a foot and a head: the head is up on the wall)
  if (near.station === 'ramparts') c.climb = near.y > 1 ? 'down' : 'up'
  return c
}
