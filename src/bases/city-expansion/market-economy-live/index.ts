// Merchant caravans, the day's bulk deals and gold for essence. `createCaravanSystem` for the city; the rest are the rules.
export { MerchantCaravanSystem, createCaravanSystem, CARAVAN_ZONE, type CaravanEvent, type CaravanOptions } from './caravan-system.ts'
export * from './rules.ts'
export { STARTER_GATE, gateRoute, type CourtOptions, type RoutePoint } from './route.ts'
export { CARAVAN_THEMES, type CaravanTheme } from './theme.ts'
export type { CaravanPerson, PersonMaker } from './people.ts'
