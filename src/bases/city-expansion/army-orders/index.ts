// The garrison of a base and the orders the player gives it. Import from here only.
export {
  ARMY_CAPTAIN_ZONE, ArmyCommandController, issueBaseArmyOrder,
  type ArmyCallout, type ArmyCommandOptions, type ArmyStatus, type IssueOptions, type OrderReply,
} from './controller.ts'
export { ARMY_ORDERS, ARMY_ORDER_INFO, ArmyOrderType, isArmyOrder, type ArmyOrderInfo } from './orders.ts'
export { groundFromLayout, starterWalkways, type ArmyGround, type Spot, type Walkway } from './ground.ts'
export { formation, SPACING, type FormationId, type Slot } from './formations.ts'
export { ARMY_THEMES, type ArmyTheme } from './soldier/look.ts'
export { createArmyOrdersUI, type ArmyOrdersUI, type ArmyOrdersUIOptions } from './orders-ui.ts'
export type { Body, HeroSpot } from './sim.ts'
