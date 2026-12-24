// The Citadel's War Room: import from here, not from the files inside.
export { WarRoomModule, createWarRoom, type WarRoomInfo, type WarRoomOptions } from './war-room.ts'
export { TacticalTable, updateTacticalTable } from './tactical-table.ts'
export { createWarRoomUI, type WarRoomUI, type WarRoomUIProps } from './ui.ts'
export { cityFromLayout, type TacticalCity, type TacticalKind, type TacticalPiece, type TacticalRoad } from './city.ts'
export { DEFENSE_WEIGHT, armyReport, defenseReport, matchup, newStatus, trophyReport, type ArmyReport, type DefenseReport, type Matchup, type TrophyReport, type WarRoomStatus } from './rules.ts'
export { COURT, spotOfZone, warRoomColliders, warRoomLayout, warRoomPoints, type Placement, type WarRoomLayout, type WarRoomSpot } from './layout.ts'
export { WAR_ROOM_THEMES, type WarRoomTheme } from './theme.ts'
