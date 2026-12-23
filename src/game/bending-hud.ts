// Trial 2 "Stone and Tide": the eighteen moves on screen, for the device in use.
// Another bender (Fire, Air) has eighteen other moves in the same places: the runner builds this anew for them.
//  - Computer and controller: a strip along the bottom in three groups (Earth, Stone, Water or Ice: the stance), each move with its icon,
//    name and key (or button; a held shoulder lights its family up), the stamina bar over it.
//  - Phone: the moves of the chosen family round Punch, Jump and a Dodge that is always there, three family tabs,
//    a small stamina bar at the bottom middle.
//  - Everywhere: a ring that runs down while a move cools, a dim look when stamina is short, the move under way lit,
//    a refused press shaken with the reason, and the Break-Free line (a big button on a phone) while held.
// It only shows and passes presses on (bending-input.ts); the rules are bending.ts. `ebe-` CSS, injected once
// (`ebo-` belongs to pad-hud.ts). Nothing is written to the page in a frame where nothing changed.

import { BENDING, type BendDeny, type BendHudState } from './bending.ts'
import { bendKit, DENY_WORDS, PHONE_PAD, STANCE_KEY, breakingLine, heldLine, moveKeys, padCaps, phoneScale, shoulderOf, type BendDevice, type BendInput, type PadShoulder, type PhoneSpot } from './bending-input.ts'
import { BEND_MOVES, FAMILY_NAME, familyMoves, groupMoves, stancesOf, type BendFamily, type BendMoveId, type BendStance } from './bending-moves.ts'
import { PAD_NAMES, type PadStyle } from './gamepad.ts'
import { getSettings, onSettingsChange } from './settings.ts'

export interface BendHudView extends BendHudState {
  device: BendDevice
  /** which names a controller's buttons go by (gamepad.ts padStyle) */
  padStyle: PadStyle
}

// ---- icons (24 x 24, drawn for this) ---------------------------------------------------------------------------------
// `k` marks a line cut into a solid shape (drawn in the plate's dark colour).

const ICON: Record<BendMoveId | BendFamily, string> = {
  splitstone:
    '<path d="M10.8 3.2 2.8 20.4h7l-1.5-5 2.3-4.3-1.7-3.2z"/><path d="M13.6 4 21.4 20.4h-8l-1.9-5.2 2.5-4.4-1.9-3.4z"/>',
  'stone-wall':
    '<path d="M2.4 20V9.4L5 7.4l3 2V20z"/><path d="M8.9 20V6L12 3.2 15.2 5.4V20z"/><path d="M16.1 20V9.2L18.8 7l2.8 2.2V20z"/><path class="k" d="M2.6 14.6 8 13.4M9 10.4l6 1.2M9 16l6-1M16.2 14.4l5.2.8"/>',
  'slab-shot':
    '<path d="M10.4 7.6 20 4.4l2 8.6-9.4 4z"/><path class="k" d="m14.6 6.2 1.2 4.4-1.4 1.6 1 3.6"/><path class="l" d="M2 8.4h5.6M3.6 12h5.2M2.4 15.8h7"/>',
  'rock-gauntlets':
    '<path d="M5 9.2 7.2 5h10.6L20 7.6v6.8l-2.6 3.2H8L5 14.8z"/><path d="M8 18.8h9.4V22H8z"/><path class="k" d="M10.4 5v5M13.6 5v5M16.8 5v5M5.2 11.2h8.2v3H7.4"/>',
  // two fists down, the ground splitting ahead of them
  'seismic-slam':
    '<path d="M3.4 2.4h5.4l1 5.2-2 3.6H4.6L2.4 7.8zM15.2 2.4h5.4l1 5.400-2.200 3.400h-3.200l-2-3.600z"/><path class="k" d="M4.800 7.600h3.400M15.800 7.600h3.400"/><path d="M1.600 14.200 9.200 13l2 2.600-1.600 2.200 2.600 1.800-1.200 3-4-2.800.8-2.600z"/><path d="M22.400 14.200 14.800 13l-1.200 2.800 1.400 2-1.600 2 1.200 2.800 3.800-2.800-.6-2.800z"/>',
  'earth-block':
    '<path d="M9.4 4.6 16 2.8l4.6 2.8v13L16.4 21l-7-1.8z"/><path class="k" d="M16.2 3v17.8M9.6 10.6l6.4 1M13 11.2l-1.2 8.4"/><path class="l" d="M2.2 8.2 5.8 12l-3.6 3.8"/>',
  'mountain-spikes': '<path d="M1.6 20.4 4.6 13l3 7.4z"/><path d="M6.6 20.4 10.8 8l3.8 12.4z"/><path d="M13.2 20.4 18.4 2.6l4.2 17.8z"/><path class="k" d="m18.4 5.4-.9 6 1.5 3.4-.8 5M10.8 10.6l-.6 4.6.9 4.6"/>',
  'stone-ride':
    '<path d="M2 16.2 6.4 13.4 20 13l2 2.4-4.4 3.2L6 19z"/><circle cx="12.8" cy="3.6" r="1.9"/><path class="l" d="M12.6 6.4 11.8 10l-3 3M11.8 10l3.4 2.8M12.4 7.4 8.2 8.8M12.4 7.4l4.6-1.2"/><path class="l t" d="M4 21.8h6M13.6 21.8h4.4"/>',
  dodge: '<circle cx="12" cy="12" r="2.7"/><path class="l" d="M19.6 12.4A7.7 7.7 0 1 1 15.4 5.2"/><path d="m13.6 1.8 6.2 3.6-6 3.6z"/>',
  'stone-kick':
    '<circle cx="6.2" cy="4.6" r="2.1"/><path class="l" d="M7.4 7.6 9.6 12l5.4-1.4M9.6 12l-3.4 3.4 1.2 4M7.4 7.6 3 10.4"/><path d="m15 7.2 6.4-1.4 1.4 5.6-6.4 1.8z"/><path class="k" d="m18.6 6.4.4 3-1 3"/>',
  'water-jet':
    '<path d="M1.6 10.6 13.6 7c4.2-1.2 7 1.6 7 5s-2.8 6.2-7 5L1.6 13.4z"/><path class="k" d="M4 11.4 13.4 10M4 12.6l9.4 1.4"/><circle cx="17.6" cy="3.6" r="1.4"/><circle cx="21.6" cy="6" r="1.2"/><circle cx="17.6" cy="20.4" r="1.4"/><circle cx="21.6" cy="18" r="1.2"/>',
  'ice-wall':
    '<path d="M2 20.4V11l2.8-4.4L7.4 9.8 10 4l3 4.6L16 2.6l2.8 5.6L22 11.4v9z"/><path class="k" d="M7.4 9.8 6 20M13 8.6 12 20M18.8 8.2 17.6 20M16 4.8l-1 6"/>',
  'ice-spikes':
    '<path d="M1.8 20.6 5.6 13l1.2 7.6z"/><path d="M7.6 20.6 13.4 9.4l-.2 11.2z"/><path d="M14 20.6 22.2 3.4l-2 17.2z"/><path class="l t" d="M6 2v7.4M2.8 3.8l6.4 3.8M9.2 3.8 2.8 7.6"/>',
  'tidal-rush':
    '<path d="M1.6 20.4C3.8 11.4 8.4 4.2 15 4.2c4.6 0 7 3.2 6.3 6.2-.5 2.2-3 3.2-4.7 2 .6-2.4-1.7-4-4-2.7-2.8 1.6-2 6.4 2.6 7.4 3 .6 5.4 0 7.2-1v4.3z"/>',
  'water-spout':
    '<path d="M9 20.4c1.4-4.6.6-9-1.6-13.2C9 8 10 8 10.6 7.4 10.8 5 11.4 3 12 1.6c.6 1.4 1.2 3.4 1.4 5.8.6.6 1.6.6 3.2-.2C14.400 11.400 13.600 15.800 15 20.400z"/><path class="k" d="M12 6.400v12"/><path class="l t" d="M2 21.400c2-1.800 4-1.800 5.600 0M16.400 21.400c1.600-1.800 3.600-1.800 5.600 0"/><circle cx="4.600" cy="9.600" r="1.300"/><circle cx="19.400" cy="9.600" r="1.300"/>',
  'water-wall':
    '<path d="M2 20.6V8.400c1.800-2.400 3.600-2.400 5 0 1.600 2.200 3.400 2.200 5 0 1.600-2.400 3.400-2.400 5 0 1.400 2.200 3.200 2.200 5 0v12.200z"/><path class="k" d="M2.400 13.200c1.600-1.800 3.200-1.800 4.600 0s3.400 1.800 5 0 3.400-1.800 5 0 3 1.800 4.600 0M2.400 17.400c1.600-1.800 3.200-1.800 4.600 0s3.400 1.800 5 0 3.400-1.800 5 0 3 1.800 4.600 0"/>',
  'water-whip':
    '<path class="l" d="M3.200 20.400C2 12.600 6.400 4.600 13 4.600c5.200 0 7.800 4 6.400 7.600-1.200 3-5.200 3.400-6.200.8"/><circle cx="3.400" cy="20.200" r="2.200"/><circle cx="20.600" cy="17.400" r="1.400"/><circle cx="16.400" cy="19.600" r="1.100"/>',
  'frost-nova':
    '<circle cx="12" cy="12" r="2.200"/><path d="M12 1.600 13.800 8h-3.600zM12 22.400 10.200 16h3.600zM3 6.800l6.400 1.600-1.800 3.200zM21 17.200l-6.400-1.600 1.800-3.200zM21 6.800l-4.600 4.800-1.800-3.200zM3 17.200l4.600-4.800 1.800 3.200z"/>',
  'ice-prison':
    '<path d="M3 21 5.600 7.600 8 21zM16 21l2.400-13.400L21 21zM9.400 21 12 13.600 14.600 21z"/><circle cx="12" cy="5" r="2.100"/><path class="l" d="M12 7.400v4M9.400 9.200h5.200"/>',
  'break-free':
    '<circle cx="12" cy="12" r="2.6"/><path d="m12 1.4 1.7 5.8h-3.4zM12 22.6l-1.7-5.8h3.4zM1.4 12l5.8-1.7v3.4zM22.6 12l-5.8 1.7v-3.4zM4.5 4.5l5 2.9-2.1 2.1zM19.5 19.5l-5-2.9 2.1-2.1zM19.5 4.5l-2.9 5-2.1-2.1zM4.5 19.5l2.9-5 2.1 2.1z"/>',
  earth: '<path d="M3.4 17.4 2.6 11 7 5.4l6.4-1.8 5.8 3.8 2.2 6.4-3.2 5-9.6.8z"/><path class="k" d="M7 5.6l3.6 5.6-7.8 1M10.6 11.2l6-1.4 4.4 4M10.6 11.2l1 8"/>',
  stone: '<path d="M12 2.6 21.6 7.4 12 12.2 2.4 7.4z"/><path d="m2.4 11 9.6 4.8 9.6-4.8v2.8L12 18.6l-9.6-4.8z"/><path d="m2.4 15.8 9.6 4.8 9.6-4.8v2.4L12 23l-9.6-4.8z"/>',
  fist: '<path d="M4.4 11.6 7 6.600h10.400l2.400 2.600v5.600L17 18H8.600L4.400 15z"/><path class="k" d="M10.200 6.600v5M13.400 6.600v5M16.600 6.600v5M4.600 13h8"/><path d="M8 2.600c1.800 1 1.600 2 1.200 3-1.600-.6-2-1.600-1.200-3zM14 1.400c2.200 1.400 1.800 2.800 1.200 4.200-1.800-1-2.200-2.600-1.200-4.200z"/>',
  kick: '<path d="M3 5.400 6.400 3l5.200 6.600 8.800-3.200 1.200 3-9.600 5.400z"/><path d="M12.600 15.600c3 .4 5.600-.6 8.400-3.400-.2 4.600-3.400 8.800-8.600 9-4 .2-7-2-8.400-5.400 2.600 1.200 4 .8 5.400-1.400z"/>',
  blaze: '<path d="M12.600 1.600c.8 4.200 6.400 6.800 6.400 12.600a7 7 0 0 1-14 0c0-3 1.600-4.800 3-6.600.2 1.800.8 2.800 1.800 3.400C9.400 7.400 10.200 4.200 12.600 1.600z"/><path class="k" d="M12.200 12.600c1.600 1.600 2.400 2.800 2.200 4.400a2.400 2.400 0 0 1-4.800 0c0-1.600 1.200-2.600 2.600-4.400z"/>',
  gust: '<path class="l" d="M2.400 8.600h11.200a3 3 0 1 0-2.800-4M2.400 12.400h16.200a3 3 0 1 1-2.800 4M2.400 16.200h7.800a2.600 2.600 0 1 1-2.400 3.600"/>',
  wind: '<path d="M3 5.400 6.400 3l5.200 6.600 8.800-3.200 1.200 3-9.600 5.400z"/><path class="l" d="M4 16.400c5 2.400 11 2 17-2.400M7 20.600c4 1.200 8 .6 12-1.600"/>',
  storm: '<path class="l" d="M3 4.600c5 1.800 13 1.800 18 0M5 9.400c4 1.600 10 1.600 14 0M7.200 14c3 1.200 6.600 1.200 9.600 0M9.600 18.200c1.600.6 3.200.6 4.800 0"/><path d="m11 20.400 2 0-1 2.400z"/>',
  'fire-jabs': '<path d="M4.4 11.6 7 6.600h10.400l2.400 2.600v5.600L17 18H8.600L4.400 15z"/><path class="k" d="M10.200 6.600v5M13.400 6.600v5M16.600 6.600v5M4.600 13h8"/><path d="M8 2.600c1.800 1 1.600 2 1.200 3-1.600-.6-2-1.600-1.200-3zM14 1.400c2.200 1.400 1.800 2.800 1.200 4.200-1.800-1-2.200-2.600-1.200-4.200z"/>',
  'fire-whip': '<path class="l" d="M2.600 19.600C8 20.600 10 15.400 8.600 11.200 7.400 7.400 11.600 4.600 14.400 7.200c2.600 2.600-.2 6 2.600 7.600 2.400 1.200 4.600-.8 4.800-3.200"/><path d="M19.800 9.200c.2-2 1-3.200 2.400-4.400.6 1.800.8 3.400-.2 5.200z"/><circle cx="2.800" cy="19.600" r="1.600"/>',
  'fire-ball': '<circle cx="15.400" cy="12" r="5.600"/><path class="k" d="M13 13.600c0-2 1.400-2.400 1.800-4.200 1.800 1.400 2.600 2.600 2.200 4.600"/><path class="l" d="M2 7.600h7M3.600 12h4.400M2 16.400h7"/>',
  'fire-wall': '<path d="M2 20.600V13c0-3 2-3.600 2-6.400 2.400 1.600 3 3.800 2.800 6 1.400-2.400.6-5.800 2.200-9.600 2.800 2.400 3.800 5.800 3.200 9.400 1.400-1.600 1-4.400 2.600-7 2 2 2.600 4.400 2.200 7 .8-1 1-2.600 2.200-4 2 2.400 2.800 5 2.800 8v4.200z"/><path class="k" d="M7 20c0-2.600 1.400-3.200 1.600-5.400 1.600 1.600 2 3.400 1.600 5.400M14 20c0-2 1-2.600 1.200-4.200 1.400 1.200 1.600 2.800 1.400 4.200"/>',
  'fire-roundhouse': '<path d="M3 5.400 6.400 3l5.200 6.600 8.800-3.200 1.200 3-9.600 5.400z"/><path d="M12.600 15.600c3 .4 5.600-.6 8.400-3.400-.2 4.600-3.400 8.800-8.600 9-4 .2-7-2-8.400-5.400 2.600 1.200 4 .8 5.400-1.400z"/>',
  'fire-axe': '<path d="m9 2.400 3.600-.8 1.400 11 4.200 1.600-.4 3-8-.8z"/><path d="M2.400 21.800c0-2 1.200-2.600 1.400-4.200 1.600 1 2 2 2 3 1.200-.8 1-2 1.600-3 1.400.8 1.800 2.600 1.600 4.200zM15 21.800c0-1.600.8-2 1-3 1.200.6 1.600 1.200 1.600 1.800 1-.8 1-2.200 2-3.200 1.600 1.200 2.200 2.800 2 4.400z"/>',
  'fire-dash': '<path d="M9.400 7.600 20 4l-3.600 8L20 20 9.400 16.400l2-4.400z"/><path class="l" d="M2 8.400h5M3.600 12h4.600M2 15.600h5"/>',
  'fire-spin': '<path d="M12 1.800A10.200 10.200 0 0 1 22 12h-4a6.200 6.200 0 0 0-6-6.200z"/><path d="M12 22.200A10.200 10.200 0 0 1 2 12h4a6.200 6.200 0 0 0 6 6.200z"/><path d="m16.400 11.400 7 0-3.400 5zM7.600 12.600l-7 0L4 7.600z"/><circle cx="12" cy="12" r="2.400"/>',
  'fire-lightning': '<path d="M14.400 1.400 4.600 13.200h5.800L7.800 22.600 19.400 9.800h-6.200z"/>',
  'fire-combustion': '<circle cx="12" cy="12" r="3.200"/><path class="l" d="M12 1.800v4M12 18.200v4M1.800 12h4M18.200 12h4M4.800 4.800l2.800 2.800M16.400 16.400l2.800 2.800M19.200 4.800l-2.800 2.800M7.600 16.400l-2.800 2.800"/>',
  'fire-hover': '<circle cx="12" cy="3.600" r="2"/><path d="M9 6.600h6l-.6 7.400h-4.800z"/><path d="M8.800 15c1.600 2.600 1.400 4.600-.4 7.400-2-2.600-2-5 .4-7.400zM15.200 15c2.400 2.400 2.400 4.800.4 7.400-1.800-2.800-2-4.800-.4-7.400z"/>',
  'fire-barrage': '<circle cx="17.600" cy="6" r="3"/><circle cx="19" cy="13.400" r="2.400"/><circle cx="16.400" cy="19.400" r="2.800"/><path class="l" d="M2 6h9M5 13.400h8.600M2 19.400h8.600"/>',
  'fire-finisher': '<path d="M1.800 9.200 6 4.400l5.400.2 2.600 3.200-3.400 2.200 3.400 2.600-3 3.400-5-.4z"/><path class="k" d="M6.200 8.200h1.600"/><path d="M14.400 8.200c3-.8 5-2.400 7.600-5-.2 2.600-.8 4.400-2 6 1.200.2 1.800 0 2.800-.4-.8 2.200-1.600 3.400-3 4.400 1.200.6 1.800.8 3 .8-2.600 2-5.400 1.600-8.200-1.400z"/>',
  'air-push': '<path class="l" d="M2.400 8.600h11.200a3 3 0 1 0-2.800-4M2.400 12.400h16.200a3 3 0 1 1-2.800 4M2.400 16.200h7.800a2.600 2.600 0 1 1-2.400 3.600"/>',
  'air-vacuum': '<path class="l" d="M21.600 5.400C16 5.400 13 8 10.600 12c2.400 4 5.400 6.600 11 6.600M21.600 12H8"/><path d="M1.800 12 9 7.600v8.800z"/>',
  'air-blade': '<path d="M7.400 2C17 4.400 21.400 11 20.600 21.600 17.600 13.800 13.600 8 7.400 2z"/><path class="l" d="M2.400 9.600c4 1.400 7 4 9 8M2.400 16c2 .6 3.600 1.800 4.800 3.600"/>',
  'air-shield': '<circle cx="12" cy="12" r="3"/><path class="l" d="M4 7.400A9.400 9.400 0 0 1 19 5.600M20.800 9a9.400 9.400 0 0 1-5.600 11.800M11.400 21.400A9.400 9.400 0 0 1 2.800 11"/>',
  'air-crescent': '<path d="M4 3.600c9.600-.8 16 5 16.600 16.800C16.400 12.600 11.400 8 4 3.600z"/><path class="l" d="M3 10.800c4.400 1.600 7.600 4.600 9.600 9"/>',
  'air-butterfly': '<path d="M12 12C8 3 2 3 2 8.400c0 3.200 4 4.400 10 3.600zM12 12c4-9 10-9 10-3.600 0 3.200-4 4.400-10 3.600z"/><path d="M12 12.800c-5 1-7 3.600-5.600 6.200 1.600 2.600 4.600.8 5.600-6.200zM12 12.800c5 1 7 3.600 5.600 6.200-1.600 2.600-4.600.8-5.600-6.200z"/>',
  'air-scooter': '<circle cx="12" cy="3.200" r="1.900"/><path class="l" d="M7.400 9.800 12 6.600l4.600 3.200M8 12h8"/><circle class="l" cx="12" cy="17.600" r="4.800"/><path class="l t" d="M9.400 17.600a2.600 2.600 0 0 1 5.200 0"/>',
  'air-double': '<path d="m2 7.400 3-2.400 5.400 4.800 10.400-2.600 1 3-11.200 4.200z"/><path class="l" d="M9 18.600 21 15M3 16.600l3 2.600"/>',
  'air-deflect': '<path class="l" d="M12 12a2.600 2.600 0 1 1 2.600 2.600A5.600 5.600 0 1 1 17.600 7"/><path d="m22.400 8.600-6.400.6 3-5.400z"/>',
  'air-glide': '<path d="M12 5.400 22.600 12 18 12.800 12 9.800 6 12.800 1.400 12z"/><circle cx="12" cy="13.600" r="1.900"/><path class="l" d="M12 16v4M4 19.600c2-1.400 3.600-1.400 5 0M15 19.600c1.600-1.400 3.200-1.400 5 0"/>',
  'air-leap': '<path class="l" d="M3 20.400C4.400 10 9 4.600 17 5"/><path d="m22.400 5.400-6.800 4 .4-8z"/><path class="l t" d="M8.600 20.400c.8-4 2.400-6.800 5-8.600M14 20.400c.4-1.600 1-2.800 2-3.800"/>',
  'air-tunnel': '<ellipse class="l" cx="18.400" cy="12" rx="3" ry="8.400"/><ellipse class="l" cx="10.600" cy="12" rx="2.200" ry="5.800"/><ellipse class="l" cx="4" cy="12" rx="1.400" ry="3"/>',
  'air-hurricane': '<path class="l" d="M3 4.600c5 1.800 13 1.800 18 0M5 9.400c4 1.600 10 1.600 14 0M7.200 14c3 1.200 6.600 1.200 9.600 0M9.600 18.200c1.600.6 3.200.6 4.800 0"/><path d="m11 20.400 2 0-1 2.400z"/>',
  ice: '<path class="l" d="M12 2v20M3.400 7l17.200 10M20.600 7 3.400 17M9.400 3.800 12 6.200l2.600-2.400M9.400 20.200 12 17.800l2.600 2.400M3.600 10.600 7 9.600l-.8-3.400M20.400 13.400l-3.400 1 .8 3.400M20.400 10.600 17 9.600l.8-3.400M3.600 13.400l3.400 1-.8 3.400"/>',
  spark: '<path d="M13.600 1.600 5.400 12.400h5.200L8.400 22.400 18.800 9.800h-5.600z"/>',
  sky: '<path d="M7 11.200a4.200 4.200 0 0 1 .6-8.200 5.600 5.600 0 0 1 10.400 1.200 3.600 3.600 0 0 1 .4 7z"/><path class="l" d="M3 15.200h13.600a2.400 2.400 0 1 1-2.200 3.400M5.400 19.200h5.200"/>',
  'fire-arc': '<path d="M5.200 21.400C16 20.600 21.600 13 19.800 2.200c4.400 9.800-.6 20.400-14.600 19.200z"/><path d="M3 15.800c7.200-1.400 11-6 10.800-13 3.200 7.400-.8 14-10.800 13z"/>',
  'fire-static': '<path d="M13 5.400 8.200 12h3.400l-1.400 6.400 6-7.600h-3.600z"/><path class="l" d="M12 1.800l1.600 1.600 2.600-.4.800 2.400 2.600.6-.2 2.800 2.200 1.600-1.200 2.400 1.200 2.400-2.400 1.400v2.800l-2.800.4-1 2.400-2.600-.6-2.200 1.600M12 1.800l-2 1.800-2.600-.4-1 2.600-2.600.6.2 2.800-2 1.800 1.200 2.200-1 2.600 2.400 1.200.2 2.800 2.800.2 1.200 2.400"/>',
  'fire-chain': '<path class="l" d="M2.600 15.600A10 10 0 0 1 21.400 15.600"/><path d="m5.400 3.400-1.800 5h2.200L5 12.400l3.400-5H6.200zM13 1.600l-1.800 5h2.200l-.8 4 3.400-5h-2.200zM20.400 4.400l-1.800 4.600h2l-.8 3.600 3-4.600h-1.800z"/><circle cx="12" cy="19.600" r="2.200"/>',
  'fire-thunder': '<path d="M6.600 9.600a3.800 3.800 0 0 1 .6-7.400 5.200 5.200 0 0 1 9.800 1 3.300 3.300 0 0 1 .4 6.400z"/><path d="M13 10.800 8.600 16.600h3l-1.200 5.800 5.600-7.200h-3.200z"/><path class="l" d="M4.400 21.600h3M16.600 21.600h3"/>',
  'air-volley': '<path d="M3 8.600C9.600 8.400 14.400 6.200 18 1.800 17 8.400 11.800 11.600 3 8.600z"/><path d="M4 15.200c6.600-.2 11.400-2.400 15-6.800-1 6.600-6.200 9.800-15 6.800z"/><path d="M5 21.800c6.600-.2 11.400-2.400 15-6.800-1 6.600-6.200 9.800-15 6.800z"/>',
  'air-wall': '<path class="l" d="M3 21.400V7a3.200 3.200 0 1 1 3.200 3.200M9.400 21.400V10a3.200 3.200 0 1 1 3.200 3.200M15.800 21.400V7a3.200 3.200 0 1 1 3.200 3.200M1.800 21.600h20.400"/>',
  'air-cyclone': '<path class="l" d="M12 12a2 2 0 1 1 2 2.200c-3.600.6-6.400-2.200-5.800-5.600.8-4 5.600-5.600 9-3.200 4.200 3 4.200 9 .4 12.400-4.600 4-11.800 2.600-14.800-2.800"/>',
  'air-updraft': '<path d="m12 1.600 5.200 6.200h-3.400v5.600h-3.600V7.800H6.800z"/><path class="l" d="M5 12.400c0 3 14 3 14 0M3.400 16.800c0 4.600 17.200 4.600 17.200 0"/>',
  water: '<path d="M12 1.8c3.6 5.6 6.8 9 6.8 13.2a6.8 6.8 0 0 1-13.6 0C5.2 10.8 8.4 7.4 12 1.8z"/><path class="k" d="M8.4 15.2a3.7 3.7 0 0 0 3.4 3.6"/>',
}

function icon(id: BendMoveId | BendFamily): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id]}</svg>`
}

/** The three tabs' places on a phone (named after the first kit's groups). */
const TAB_SPOT = ['earth', 'stone', 'water'] as const

/** The few names too long for the strip too. `\u00ad`: where a word may break on a small one. */
const STRIP: Partial<Record<BendMoveId, string>> = {
  'fire-roundhouse': 'Round\u00adhouse', 'fire-combustion': 'Combus\u00adtion', 'air-crescent': 'Crescent Kick', 'air-double': 'Double Kick', 'air-deflect': 'Deflect', 'air-shield': 'Shield',
}
/** Names that fit a thumb button (the strip has room for the whole name). */
const SHORT: Partial<Record<BendMoveId, string>> = {
  'fire-wall': 'Fire Wall', 'fire-spin': 'Spin Kick', 'fire-barrage': 'Barrage', 'fire-finisher': 'Dragon', 'air-shield': 'Shield', 'air-double': 'Double Kick', 'air-crescent': 'Crescent',
  'air-butterfly': 'Butterfly', 'air-deflect': 'Deflect', 'rock-gauntlets': 'Gauntlets', 'mountain-spikes': 'Spikes', 'seismic-slam': 'Slam', 'water-spout': 'Spout',
  'fire-arc': 'Crescent', 'fire-static': 'Static', 'fire-thunder': 'Thunder', 'air-volley': 'Volley' }
const shortName = (id: BendMoveId): string => SHORT[id] ?? BEND_MOVES[id].name

/** A family's moves on the phone's own buttons: Dodge has a place of its own that is always there. */
const thumbMoves = (f: BendFamily): BendMoveId[] => familyMoves(f).filter((id) => id !== 'dodge')

const CSS = `
.ebe-earth{--c:#edb95e}.ebe-stone{--c:#b9cad8}.ebe-water{--c:#6cc8ff}.ebe-ice{--c:#c9f4ff}.ebe-spark{--c:#d9c8ff}.ebe-sky{--c:#e8f2ff}.ebe-fist{--c:#ffb25c}.ebe-kick{--c:#ff8a5c}.ebe-blaze{--c:#ffd860}.ebe-gust{--c:#cfe9ea}.ebe-wind{--c:#f3cf8a}.ebe-storm{--c:#a9d2f5}
#ebe-hud,#ebe-touch{--plate:rgba(18,15,12,.84);--txt:#f9f1dd;--dark:#17130f;color:var(--txt);font:600 11px/1.1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-user-select:none;user-select:none}
#ebe-hud{position:absolute;inset:0;z-index:5;pointer-events:none}
#ebe-hud[hidden],body:not(.ebe-ontouch) #ebe-touch{display:none!important}
#ebe-hud svg,#ebe-touch svg{display:block;width:100%;height:100%;fill:currentColor}
#ebe-hud .l,#ebe-touch .l{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#ebe-hud .t,#ebe-touch .t{stroke-width:1.5}
#ebe-hud .k,#ebe-touch .k{fill:none;stroke:var(--dark);stroke-width:1.2;stroke-linejoin:round}

/* the bottom middle, one over the other: the Break-Free line, why a press did nothing, stamina, the strip */
.ebe-base{position:absolute;left:0;right:0;bottom:calc(max(10px,env(safe-area-inset-bottom))/var(--ebe-zoom,1));display:flex;flex-direction:column;align-items:center;gap:6px;zoom:var(--ebe-zoom,1)}
.ebe-note{padding:4px 11px;border-radius:9px;background:rgba(92,20,12,.92);border:1px solid #ff9a7d;color:#ffe9e0;font-size:12.5px;opacity:0;transition:opacity .25s}
.ebe-note.on{opacity:1;transition:none}
.ebe-note.go{background:rgba(44,32,8,.92);border-color:#ffe08a;color:#fff0c4}
.ebe-stam{display:flex;align-items:center;gap:8px;padding:4px 10px;border-radius:9px;background:var(--plate)}
.ebe-row{display:flex;align-items:center;gap:8px}
.ebe-pillar{position:relative;display:flex;align-items:center;gap:5px;height:19px;padding:0 9px 0 6px;border-radius:9px;overflow:hidden;background:var(--plate);box-shadow:inset 0 0 0 1px rgba(233,178,84,.6);color:#f4d49a;font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebe-pillar[hidden],.ebe-els[hidden]{display:none}
.ebe-pillar svg{position:relative;width:13px!important;height:13px!important;margin:0!important;flex:none;fill:currentColor;stroke:currentColor;stroke-width:1.5}
.ebe-pillar span{position:relative}
.ebe-pillar i{position:absolute;left:0;right:0;bottom:0;height:3px;transform-origin:0 50%;background:#e9b254}
.ebe-pillar.cooling{color:#b7ab93;box-shadow:inset 0 0 0 1px rgba(255,246,224,.25)}
.ebe-pillar.deny{color:#fff;background:rgba(140,30,18,.85);box-shadow:inset 0 0 0 1.5px #ff8a6b}
.ebe-els .ebe-fire{--c:#ff9a5c}.ebe-els .ebe-air{--c:#cfe9ea}
.ebe-els{display:flex;align-items:center;gap:6px;pointer-events:auto;margin-bottom:2px}
.ebe-els button{min-width:58px;height:30px;padding:0 10px;border-radius:9px;border:0;color:var(--c);background:var(--plate);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--c) 60%,transparent);font:700 12px/1 system-ui,-apple-system,"Segoe UI",sans-serif;touch-action:none;cursor:pointer}
.ebe-els button.pick{background:var(--c);color:var(--dark)}
.ebe-ontouch .ebe-els{gap:5px}
.ebe-ontouch .ebe-els button{min-width:50px;height:44px;padding:0 6px}
.ebe-ontouch .ebe-els kbd{display:none!important}
.ebe-ontouch .ebe-row{flex-wrap:wrap;justify-content:center;gap:5px}
.ebe-stam span{letter-spacing:.09em;text-transform:uppercase;font-size:10px;color:#d8efbf}
.ebe-stam div{position:relative;width:300px;height:9px;border-radius:5px;background:#3a362e;overflow:hidden}
.ebe-stam i{position:absolute;inset:0;transform-origin:0 50%;background:linear-gradient(#c3f08c,#86cc55)}
.ebe-stam u{position:absolute;top:0;bottom:0;left:25%;width:1px;background:rgba(0,0,0,.45)}
.ebe-stam u+u{left:50%}.ebe-stam u+u+u{left:75%}
/* the cost of the move that was refused, under the fill */
.ebe-stam b{position:absolute;top:0;bottom:0;left:0;border-right:2px solid #fff;background:repeating-linear-gradient(115deg,#ff785a 0 4px,#78200f 4px 8px);opacity:0}
.ebe-stam.low i{background:linear-gradient(#ffb48f,#e8663f)}
.ebe-stam.no{outline:2px solid #ff8a6b}
.ebe-stam.no b{opacity:1}

.ebe-strip{display:flex;gap:9px;margin-top:6px}
.ebe-group{position:relative;display:flex;gap:2px;padding:10px 5px 5px;border-radius:13px;background:var(--plate);border:1px solid color-mix(in srgb,var(--c) 55%,transparent)}
.ebe-head{position:absolute;left:10px;top:-9px;display:flex;align-items:center;gap:5px;height:18px;padding:0 8px 0 5px;border-radius:9px;background:var(--dark);border:1px solid color-mix(in srgb,var(--c) 55%,transparent);color:var(--c);font-size:10px;letter-spacing:.1em;text-transform:uppercase}
.ebe-group[hidden]{display:none}
/* Earth and Stone, Water and Ice: the side the stance is on */
.ebe-group.act{border-color:var(--c);box-shadow:0 0 0 1px color-mix(in srgb,var(--c) 70%,transparent)}
.ebe-group.act>.ebe-head{background:var(--c);color:var(--dark)}.ebe-group.act>.ebe-head .ebe-sw{color:var(--dark)}
.ebe-sw{font-style:normal;letter-spacing:.02em;text-transform:none;color:#f9f1dd;margin-left:3px}
.ebe-head svg{width:12px!important;height:12px!important}
.ebe-cell{position:relative;min-width:77px;display:grid;justify-items:center;align-content:start;gap:4px;padding:5px 5px 4px;border-radius:9px;border:1.5px solid transparent}
.ebe-ic{position:relative;width:40px;height:40px;padding:6px;border-radius:12px;color:var(--c);background:rgba(255,246,224,.07)}
.ebe-name{white-space:nowrap;font-size:11px;letter-spacing:-.01em;text-align:center}
#ebe-hud kbd{display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 4px;box-sizing:border-box;border-radius:5px;background:#f4ead2;color:#1a140d;font:700 11px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:0;box-shadow:0 1px 0 #8c7a55}
#ebe-hud kbd[hidden]{display:none}
.ebe-cell kbd{position:absolute;left:0;top:2px}
/* the second set of keys, as an empty key so it is not taken for a count of seconds */
.ebe-cell em{position:absolute;right:1px;top:4px;min-width:13px;height:13px;padding:0 2px;font:600 9px/13px system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;color:#d6caad;border:1px solid rgba(214,202,173,.45);border-radius:4px}
.ebe-cell em:empty{display:none}
/* controller: round face buttons; the family of the shoulder being held stands out */
.ebe-sw kbd{width:auto!important}
#ebe-hud.ebe-pad :is(.ebe-cell,.ebe-held) kbd{border-radius:50%;min-width:20px;width:20px;height:20px;padding:0;font-size:12px}
#ebe-hud.ebe-pad .ebe-held kbd{width:27px;height:27px;font-size:16px}
.ebe-pad .ebe-cell em{border:0;font-size:10px}
.ebe-pad .ebe-group.lit{border-color:var(--c);box-shadow:0 0 0 1px var(--c),0 0 18px color-mix(in srgb,var(--c) 55%,transparent)}
/* ... the others step back, but their names stay readable over a bright meadow */
.lit>.ebe-group:not(.lit) :is(.ebe-ic,kbd){opacity:.62}
.lit>.ebe-group:not(.lit) :is(.ebe-name,em){color:#b8ad95}
.lit>.ebe-group:not(.lit) .ebe-head kbd{opacity:1}

/* a controller on a phone: small icons, names on two lines */
.ebe-small .ebe-strip{gap:5px}
.ebe-small .ebe-group{gap:0;padding:10px 3px 2px}
.ebe-small .ebe-cell{width:57px;min-width:0;gap:2px;padding:2px 0;border-width:1px}
.ebe-small .ebe-ic{width:33px;height:33px;padding:4px;border-radius:10px;left:4px}
.ebe-small .ebe-name{display:grid;place-items:center;height:21px;white-space:normal;font-size:10px;line-height:1.02}
.ebe-small .ebe-cell kbd{left:1px;top:1px}
.ebe-small .ebe-cell em{display:none}
.ebe-small .ebe-sec{font-size:16px}
.ebe-small .ebe-stam div{width:200px}

/* a move, in the strip or under the thumb: the ring runs down as it cools */
#ebe-hud .ebe-ring,#ebe-touch .ebe-ring{position:absolute;inset:0;width:100%;height:100%;margin:0;fill:none;stroke:var(--c);opacity:0;overflow:visible}
.ebe-ring path:first-child{stroke:#fff6e0;opacity:.2}
.cool .ebe-ring{opacity:1!important}
.ebe-sec{position:absolute;inset:0;display:grid;place-items:center;font:800 19px/1 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;text-shadow:0 0 3px #000,0 1px 2px #000;opacity:0}
.cool .ebe-sec{opacity:1}
.cool .ebe-pic{opacity:.28}
.dear .ebe-pic{filter:grayscale(1);opacity:.4}
.dear .ebe-name{color:#bdb39b}
.ebe-cell.on{border-color:var(--c);background:color-mix(in srgb,var(--c) 26%,transparent)}
.ebe-cell.on .ebe-ic{background:var(--c);color:var(--dark)}
.ebe-cell.on .k{stroke:var(--c)!important}
.on .ebe-pic{opacity:1!important;filter:none!important}
.on .ebe-sec,.on .ebe-ring{opacity:0!important}
.ebe-cell.no{border-color:#ff8a6b;background:rgba(140,30,18,.6)}
.no .ebe-name{color:#fff!important}
.no .ebe-pic{opacity:.8!important;filter:none!important}

/* held: the line and the time left */
.ebe-held{display:grid;justify-items:center;gap:7px;margin-bottom:2px;padding:10px 18px 11px;border-radius:14px;white-space:nowrap;
  background:rgba(10,26,40,.9);border:1.5px solid #8fdcff;box-shadow:0 0 26px rgba(110,205,255,.45);font-size:17px}
.ebe-held p{margin:0}
.ebe-held.stun{background:rgba(44,28,10,.92);border-color:#ffd479;box-shadow:0 0 26px rgba(255,205,110,.35)}
.ebe-held[hidden]{display:none}
.ebe-held b{font-size:21px;color:#bfeaff;margin-right:5px}
.ebe-held.stun b{color:#ffe0a0}
#ebe-hud .ebe-held kbd{height:24px;min-width:24px;padding:0 6px;font-size:15px;margin:0 3px;vertical-align:1px}
.ebe-left{display:flex;align-items:center;gap:8px;font-size:12px;font-variant-numeric:tabular-nums}
.ebe-left div{width:190px;height:6px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden}
.ebe-left i{display:block;height:100%;transform-origin:0 50%;background:#8fdcff}
.stun .ebe-left{display:none}
.going .ebe-left{visibility:hidden}

/* ---- the phone ---- */
#ebe-touch{position:absolute;inset:0;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
#ebe-touch button,body.eb-bend #touch #pad>:is(#btn-attack,#btn-jump){position:absolute;display:grid;place-items:center;margin:0;padding:0;min-height:0;min-width:0;pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;
  right:calc(max(4px,env(safe-area-inset-right)) + (var(--x) - var(--w)/2)*var(--ebe-u,1px));bottom:calc(max(4px,env(safe-area-inset-bottom)) + (var(--y) - var(--h)/2)*var(--ebe-u,1px));width:calc(var(--w)*var(--ebe-u,1px));height:calc(var(--h)*var(--ebe-u,1px))}
/* a finger a little off the button still counts */
#ebe-touch button::before{content:'';position:absolute;inset:-4px;border-radius:inherit}
#ebe-touch button{border:0;color:var(--txt);background:var(--plate);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--c) 60%,transparent),0 1px 5px rgba(0,0,0,.4);font-size:calc(11*var(--ebe-u,1px))}
#ebe-touch .ebe-mv{border-radius:calc(19*var(--ebe-u,1px))}
#ebe-touch .ebe-mv[hidden]{display:none}
.ebe-mv .ebe-pic{position:absolute;left:50%;top:calc(8*var(--ebe-u,1px));width:calc(29*var(--ebe-u,1px));height:calc(29*var(--ebe-u,1px));margin-left:calc(-14.5*var(--ebe-u,1px));color:var(--c)}
.ebe-mv .ebe-name{position:absolute;left:0;right:0;bottom:calc(9*var(--ebe-u,1px));font-size:inherit}
.ebe-mv .ebe-sec{inset:calc(3*var(--ebe-u,1px)) 0 calc(20*var(--ebe-u,1px));font-size:calc(21*var(--ebe-u,1px))}
#ebe-touch :is(.ebe-dodge,.ebe-block){border-radius:50%}
#ebe-touch .ebe-block{--c:#ffe3a6}
.ebe-block :is(.ebe-ring,.ebe-sec){display:none}
.ebe-block .ebe-pic{top:calc(10*var(--ebe-u,1px))}
.ebe-block .ebe-name{bottom:calc(12*var(--ebe-u,1px))}
.ebe-stam.guard{outline:2px solid #ffe3a6}
.ebe-dodge .ebe-pic{top:calc(12*var(--ebe-u,1px))}
.ebe-dodge .ebe-name{bottom:calc(15*var(--ebe-u,1px))}
.ebe-dodge .ebe-sec{inset:calc(8*var(--ebe-u,1px)) 0 calc(27*var(--ebe-u,1px))}
.ebe-cell.next,#ebe-touch button.next{border-color:#ffe08a;box-shadow:inset 0 0 0 2px #ffe08a,0 0 14px rgba(255,214,110,.75);animation:ebe-next .36s ease-in-out infinite alternate}
@keyframes ebe-next{to{filter:brightness(1.35)}}
.ebe-calm .ebe-cell.next,#ebe-touch.ebe-calm button.next{animation:none}
#ebe-touch button.on{background:color-mix(in srgb,var(--c) 42%,var(--dark));box-shadow:inset 0 0 0 3px var(--c),0 0 16px color-mix(in srgb,var(--c) 70%,transparent)}
#ebe-touch button.down{transform:scale(.93);background:color-mix(in srgb,var(--c) 34%,var(--dark))}
#ebe-touch button.no{background:rgba(140,30,18,.92);box-shadow:inset 0 0 0 3px #ff8a6b}
#ebe-touch .ebe-tab{border-radius:calc(13*var(--ebe-u,1px))}
.ebe-tab .ebe-pic{position:absolute;left:50%;top:calc(6*var(--ebe-u,1px));width:calc(17*var(--ebe-u,1px));height:calc(17*var(--ebe-u,1px));margin-left:calc(-8.5*var(--ebe-u,1px));color:var(--c)}
.ebe-tab .ebe-name{position:absolute;left:0;right:0;bottom:calc(10*var(--ebe-u,1px));font-size:inherit}
/* short lines under a tab: which of its moves are ready */
.ebe-pips{position:absolute;left:0;right:0;bottom:calc(4.5*var(--ebe-u,1px));display:flex;justify-content:center;gap:calc(3*var(--ebe-u,1px))}
.ebe-pips i[hidden]{display:none}
.ebe-pips i{width:calc(8*var(--ebe-u,1px));height:calc(2.5*var(--ebe-u,1px));border-radius:2px;background:rgba(255,246,224,.24)}
.ebe-pips i.up{background:var(--c)}
#ebe-touch .ebe-tab.pick{background:var(--c);color:var(--dark);box-shadow:0 0 0 2px var(--dark),0 0 0 3.5px var(--c)}
.ebe-tab.pick .ebe-pic{color:var(--dark)}
.ebe-tab.pick .k{stroke:var(--c)!important}
.ebe-tab.pick i{background:rgba(23,19,15,.25)}
.ebe-tab.pick i.up{background:var(--dark)}
#ebe-touch .ebe-free{--c:#8fdcff;display:none;border-radius:calc(26*var(--ebe-u,1px));font-size:calc(19*var(--ebe-u,1px));background:rgba(12,40,62,.94);box-shadow:inset 0 0 0 3px #8fdcff,0 0 26px rgba(110,205,255,.75);color:#eaf8ff;animation:ebe-call .7s ease-in-out infinite alternate}
.ebe-free .ebe-pic{position:absolute;left:50%;top:calc(14*var(--ebe-u,1px));width:calc(44*var(--ebe-u,1px));height:calc(44*var(--ebe-u,1px));margin-left:calc(-22*var(--ebe-u,1px));color:#8fdcff}
.ebe-free .ebe-name{position:absolute;left:0;right:0;bottom:calc(17*var(--ebe-u,1px));font-size:inherit}
#ebe-touch.held .ebe-free{display:block}
#ebe-touch.going .ebe-free{background:#8fdcff;color:#0a2233;animation:none}
#ebe-touch.going .ebe-free .ebe-pic{color:#0a2233}
#ebe-touch.held :is(.ebe-mv,.ebe-tab){opacity:0}
@keyframes ebe-call{to{box-shadow:inset 0 0 0 4px #d6f3ff,0 0 40px rgba(150,225,255,1)}}

/* Punch and Jump are the page's own buttons, put where the rest sit */
body.eb-bend #touch #pad{display:contents}
body.eb-bend #touch #pad>button{display:none}
body.eb-bend #touch #pad>:is(#btn-attack,#btn-jump){border-radius:50%;border:2px solid rgba(243,230,200,.75);background:rgba(18,15,12,.8);color:#f9f1dd;font:700 calc(17*var(--ebe-u,1px))/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
body.eb-bend #touch #pad>#btn-jump{font-size:calc(14*var(--ebe-u,1px))}
body.eb-bend #touch #pad>:is(#btn-attack,#btn-jump):active{transform:scale(.94);background:rgba(120,90,40,.85)}
body.eb-bend :is(#btn-attack,#btn-jump)::before,body.eb-bend :is(#btn-attack,#btn-jump)::after{content:none!important}
body.eb-bend:not(.ebe-ontouch) #touch #pad>button{display:none!important}
.ebe-ontouch .ebe-strip{display:none}
/* between the stick and the buttons */
.ebe-ontouch .ebe-base{bottom:max(10px,env(safe-area-inset-bottom));left:calc(env(safe-area-inset-left) + 130px);right:calc(max(4px,env(safe-area-inset-right)) + 326*var(--ebe-u,1px));zoom:1;gap:5px}
.ebe-ontouch .ebe-stam div{width:clamp(96px,17vw,190px);height:8px}
.ebe-ontouch .ebe-held{font-size:14px;padding:8px 14px 9px;gap:5px;text-align:center}
.ebe-ontouch .ebe-held b{display:block;font-size:19px;margin:0 0 2px}
.ebe-ontouch .ebe-left div{width:110px}
/* the tabs are where the Sound button and the kill feed sit: the first joins the row at the top, a duel needs no second */
body.eb-bend.ebe-ontouch:not(.ebe-open) #hud .ebc-feed{display:none!important}
body.ebe-open.ebe-ontouch.eb-bend #hud .ebc-feed{top:calc(max(8px,env(safe-area-inset-top)) + 58px)!important;left:max(10px,env(safe-area-inset-left))!important;right:auto!important;align-items:flex-start}
.ebe-ontouch.eb-phone #hud #mute{top:max(6px,env(safe-area-inset-top));left:calc(50% + 74px);right:auto;height:36px;min-height:0;padding:0 11px;border-radius:18px;font-size:12px}
/* the duel's bars keep clear of what stands beside them: on a phone the round clock would be under the row at the top
   and the foe's bar under the radar; a small window has the buttons on the left and the radar in the way */
body.eb-bend.eb-phone #ebd-hud{top:calc(max(6px,env(safe-area-inset-top)) + 40px);width:min(600px,72vw,calc(100vw - 2*(max(8px,env(safe-area-inset-right)) + 98px)))}
body.eb-bend:not(.eb-phone) #ebd-hud{width:min(860px,calc(100vw - 316px))}
/* no room for the radar over the tabs (a phone's browser with its bars showing); there is one foe */
@media (max-height:350px){.ebe-ontouch #hud .ebm-minimap{display:none!important}}
/* the start card stands under your own bar, so the round's call ("Hajime!") has the middle to itself */
body.eb-bend.eb-phone[data-state='play'] #ebx-brief.show{top:calc(max(6px,env(safe-area-inset-top)) + 84px);left:max(10px,env(safe-area-inset-left));transform:none;max-width:min(270px,calc(50vw - 104px - max(10px,env(safe-area-inset-left))));text-align:left}
/* ... and on a phone the call stands right under the clock, above the buttons; its longest ("K.O. · You win the round")
   stays on one line */
@media (max-height:500px){body.eb-bend.eb-phone #ebd-call{top:calc(max(6px,env(safe-area-inset-top)) + 102px);width:max-content;font-size:clamp(20px,3.6vw,30px)}}
/* (a phone's browser with its bars showing: the buttons reach up beside it, so it keeps to the space between them and
   grows downwards) */
@media (max-height:350px){body.ebe-ontouch.eb-phone #ebd-call{top:calc(max(6px,env(safe-area-inset-top)) + 84px);transform:translateX(-50%);font-size:20px;max-width:max(120px,calc(100vw - 2*(max(4px,env(safe-area-inset-right)) + 257*var(--ebe-u,1px))))}}
/* a small window on a computer has those buttons at its left: the call goes under their row; and anywhere the note about
   catching the mouse waits until the call has been said */
@media (max-height:500px){body.eb-bend:not(.eb-phone) #ebd-call{top:136px;width:max-content;font-size:20px}}
body.eb-bend:has(#ebd-call:not([hidden])) #lookmsg{visibility:hidden}
/* the small round buttons at the top (and Sound, wherever it is) take a thumb a little off them */
body.eb-bend.eb-phone :is(.ebs-settings-button,.ebt-help,.ebf-pause-btn,#mute)::after{content:'';position:absolute;inset:-6px}
body.eb-bend.eb-phone:not(.ebe-ontouch) #mute::after{inset:-12px -6px}

/* the page's tip line goes over the strip; it and the start card make way for the Break-Free line */
body.eb-bend:not(.ebe-ontouch) #hint{bottom:var(--ebe-tip,176px);width:max-content;padding:6px 14px;border-radius:10px;background:rgba(18,15,12,.6)}
body.eb-bend #hint:empty{display:none}
/* every move finds the foe by itself: no aim mark */
body.eb-bend #crosshair{display:none}
.ebe-caught :is(#hint,#ebx-brief){visibility:hidden}

/* what makes no sense here: the usual element, skill, swap, dash, block, heavy and Surge buttons, the move wheel, the
   Storm and Challenge buttons, the controller's move strip and card, the vitals (the duel's bars show health) and the
   duel's empty Balance and Surge rows */
body.eb-bend :is(#btn-block,#btn-dodge,#btn-dash,#btn-art,#btn-art2,#btn-swap,#ebb-heavy,#ebu-block,#ebu-btn,#ebu-wheel,#ebz-moves,#ebo-strip,#ebo-card){display:none!important}
body.eb-bend:not(.ebe-open) :is(#ebb-surge-btn,#ebz-btn,#ebb-challenge,#vitals,#ebb-vit,#ebb-target,.ebd-bal,.ebd-surge){display:none!important}
/* every other mode has the health bar, the target, Surge and the Storm too; its Energy and flight rows are the stamina's now */
body.ebe-open.eb-bend #vitals :is(.art,#trait){display:none!important}
body.ebe-open.eb-bend:not(.eb-phone) #vitals{bottom:calc(max(10px,env(safe-area-inset-bottom)) + 104px);width:230px;min-width:0;box-sizing:border-box}
body.ebe-open.eb-bend.ebe-ontouch :is(#ebb-surge-btn,#ebz-btn){right:calc(max(4px,env(safe-area-inset-right)) + 336*var(--ebe-u,1px))!important;width:56px;height:56px}
body.ebe-open.eb-bend.ebe-ontouch #ebb-surge-btn{bottom:calc(max(4px,env(safe-area-inset-bottom)) + 112*var(--ebe-u,1px))}
body.ebe-open.eb-bend.ebe-ontouch #ebz-btn{bottom:calc(max(4px,env(safe-area-inset-bottom)) + 176*var(--ebe-u,1px))}

.ebe-shake{animation:ebe-no .26s linear}
.ebe-pop .ebe-pic{animation:ebe-back .3s ease-out}
@keyframes ebe-no{20%{translate:-5px}45%{translate:4px}70%{translate:-3px}}
@keyframes ebe-back{0%{filter:brightness(2.1);scale:1.25}}
.ebe-calm,.ebe-calm *{animation:none!important;transition:none!important}
`

/** What the jump pillar's readout shows. */
export interface PillarView {
  /** seconds until another may rise, of how many; used: this airtime has had its one */
  left: number
  cooldown: number
  used: boolean
  /** presses refused so far, and why the last was */
  denied: number
  why: 'air' | 'cooldown' | 'high'
}
const PILLAR_WORDS: Record<PillarView['why'], string> = {
  air: 'One pillar a jump: land first',
  cooldown: 'The pillar is not ready yet',
  high: 'Too high for a pillar',
}

/** Steps the cooldown ring moves in: finer cannot be seen, and each step redraws the button. */
const RING_STEPS = 60
/** A refused press stays marked this long, the reason a little longer (s). */
const NO_TIME = 0.45
const NOTE_TIME = 1.1
/** After the ice the Break Free button swallows touches this long (s): the last tap of a hurried thumb would otherwise
 * land on the move under it. */
const FREE_LINGER = 0.3
/** The strip's own width (px): it shrinks to fit a narrower window. */
const STRIP_W = 1204
/** ... and in its small form, for a controller on a phone: small icons, names on two lines. */
const STRIP_SMALL_W = 830

/** Where a move stands in the view's list. */

/** The cooldown ring of a w x h button with corners r: a faint track and the part still to run, from the top round. */
function ring(w: number, h: number, r: number, line: number): string {
  const a = line / 2
  const q = r - a
  const d = `M${w / 2} ${a}H${w - r}A${q} ${q} 0 0 1 ${w - a} ${r}V${h - r}A${q} ${q} 0 0 1 ${w - r} ${h - a}H${r}A${q} ${q} 0 0 1 ${a} ${h - r}V${r}A${q} ${q} 0 0 1 ${r} ${a}Z`
  return `<svg class="ebe-ring" viewBox="0 0 ${w} ${h}" stroke-width="${line}"><path d="${d}"/><path d="${d}" pathLength="100"/></svg>`
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** One move on screen: a cell of the strip, or a phone button (whose move changes with the family). */
interface Slot {
  el: HTMLElement
  id: BendMoveId
  arc: SVGPathElement
  sec: HTMLElement
  /** what it shows, packed into one number: the page is only touched when that changes */
  shown: number
  cooling: boolean
}

function slot(el: HTMLElement, id: BendMoveId): Slot {
  return { el, id, arc: el.querySelector('.ebe-ring path:last-child') as SVGPathElement, sec: el.querySelector('.ebe-sec') as HTMLElement, shown: -1, cooling: false }
}

export class BendHud {
  private on = false
  private readonly root: HTMLElement
  private readonly touch: HTMLElement
  private readonly strip: HTMLElement
  private readonly groups: Record<BendFamily, HTMLElement>
  private readonly cells: Slot[]
  private readonly thumbs: Slot[]
  private readonly dodge: Slot
  private readonly tabs: { family: BendFamily; el: HTMLElement; pips: HTMLElement[]; shown: number }[]
  private readonly stam: HTMLElement
  private readonly fill: HTMLElement
  private readonly need: HTMLElement
  private readonly note: HTMLElement
  private readonly held: HTMLElement
  private readonly heldText: HTMLElement
  private readonly heldFill: HTMLElement
  private readonly heldSec: HTMLElement

  /** the moves of this HUD (the player's element) and where each stands in the controller's list */
  private readonly kit = bendKit()
  private readonly at = Object.fromEntries(this.kit.order.map((id, i) => [id, i])) as Record<BendMoveId, number>
  private readonly gone = new AbortController()
  /** the family under the thumb; the third stands for the other stance too */
  private family: BendFamily = this.kit.families[0]
  private readonly stances = stancesOf(this.kit)
  /** the two groups are the two stances (Earth and Stone, Water and Ice): both always on screen, the stance's lit */
  private readonly pair = this.kit.families.length === 2
  private stance: BendStance = this.stances[0]
  private blockEl: HTMLElement
  private device: BendDevice | null = null
  private style: PadStyle = 'xbox'
  private capsN = -1
  private lit: PadShoulder = null
  private stamShown = -1
  private heldBy: BendHudState['held'] = null
  /** the press to break free has counted; the ice bursts in a moment */
  private breaking = false
  private heldShown = -1
  private linger = 0
  private deniedT = Infinity
  private off: () => void = () => {}
  private noT = 0
  private noteT = 0
  private marked: HTMLElement | null = null
  private refitT = 0
  private refused = 0
  private readonly els: HTMLElement
  private readonly pillar: HTMLElement
  private pillarShown = ''
  private pillarNo = 0
  private pillarNoT = 0
  private elsShown = ''
  private lastNo: { id: BendMoveId | null; why: BendDeny } | null = null

  constructor(
    parent: HTMLElement,
    private input: BendInput,
  ) {
    if (!document.getElementById('ebe-css')) {
      const st = document.createElement('style')
      st.id = 'ebe-css'
      st.textContent = CSS
      document.head.appendChild(st)
    }
    const cell = (id: BendMoveId): string =>
      `<div class="ebe-cell" data-move="${id}"><div class="ebe-ic"><div class="ebe-pic">${icon(id)}</div>${ring(40, 40, 12, 3)}<span class="ebe-sec"></span></div><kbd></kbd><em></em><span class="ebe-name">${STRIP[id] ?? BEND_MOVES[id].name}</span></div>`
    const group = (f: BendFamily): string =>
      `<div class="ebe-group ebe-${f}" data-family="${f}"><div class="ebe-head">${icon(f)}${FAMILY_NAME[f]}<kbd hidden></kbd>${stancesOf(this.kit).includes(f as BendStance) ? '<span class="ebe-sw"></span>' : ''}</div>${groupMoves(this.kit, f).map(cell).join('')}</div>`
    this.root = document.createElement('div')
    this.root.id = 'ebe-hud'
    this.root.hidden = true
    this.root.innerHTML = `<div class="ebe-base"><div class="ebe-held" role="status" hidden><p></p><div class="ebe-left"><div><i></i></div><span></span></div></div><div class="ebe-note"></div><div class="ebe-els" hidden></div><div class="ebe-row"><div class="ebe-stam"><span>Stamina</span><div><b></b><i></i><u></u><u></u><u></u></div></div><div class="ebe-pillar" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 22 8 7l3-3 4 2 2 16zM3 22h18"/></svg><span></span><i></i></div></div><div class="ebe-strip">${this.kit.families.map(group).join('')}</div></div>`
    parent.appendChild(this.root)
    const q = (sel: string): HTMLElement => this.root.querySelector(sel) as HTMLElement
    this.strip = q('.ebe-strip')
    this.stam = q('.ebe-stam')
    this.fill = q('.ebe-stam i')
    this.need = q('.ebe-stam b')
    this.note = q('.ebe-note')
    this.held = q('.ebe-held')
    this.els = q('.ebe-els')
    this.pillar = q('.ebe-pillar')
    this.heldText = q('.ebe-held p')
    this.heldFill = q('.ebe-left i')
    this.heldSec = q('.ebe-left span')
    this.groups = Object.fromEntries(this.kit.families.map((f) => [f, q(`.ebe-group.ebe-${f}`)])) as Record<BendFamily, HTMLElement>
    if (this.pair) this.groups[this.stances[0]].classList.add('act')
    else this.groups[this.stances[1]].hidden = true
    this.cells = [...this.root.querySelectorAll<HTMLElement>('.ebe-cell')].map((el) => slot(el, el.dataset.move as BendMoveId))

    // the phone's buttons, in the page's own touch layer beside Punch and Jump
    this.touch = document.createElement('div')
    this.touch.id = 'ebe-touch'
    this.touch.hidden = true
    ;(document.getElementById('touch') ?? parent).appendChild(this.touch)
    this.tabs = this.kit.families.slice(0, 3).map((family, i) => {
      const own = thumbMoves(family)
      const el = this.button(TAB_SPOT[i], `ebe-tab ebe-${family}`, `<div class="ebe-pic">${icon(family)}</div><span class="ebe-name">${FAMILY_NAME[family]}</span><div class="ebe-pips">${'<i></i>'.repeat(own.length)}</div>`, () => {
        if (this.shut) return
        // the stance's tab again: the other side, and back
        if (this.pair) {
          if (this.family === family) this.input.toggleStance()
          else this.input.setStance(family as BendStance)
        } else if (i === 2 && this.family === family) this.input.toggleStance()
        else this.pick(family)
      })
      return { family, el, pips: [...el.querySelectorAll<HTMLElement>('i')], shown: -1 }
    })
    const thumb = (spot: PhoneSpot, cls: string): Slot => {
      const p = PHONE_PAD[spot]
      const el = this.button(spot, `ebe-mv ${cls}`, `<div class="ebe-pic"></div>${ring(p.w, p.h, p.round ? p.w / 2 : 19, 4)}<span class="ebe-sec"></span><span class="ebe-name"></span>`, () => {
        if (!this.shut) this.input.push(s.id)
      })
      const s = slot(el, 'dodge')
      return s
    }
    this.thumbs = (['m0', 'm1', 'm2', 'm3', 'm4'] as const).map((spot) => thumb(spot, ''))
    this.dodge = thumb('dodge', 'ebe-dodge')
    this.dress(this.dodge, 'dodge')
    // Block: up for as long as the finger stays
    this.blockEl = this.button('block', 'ebe-mv ebe-block', '<div class="ebe-pic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.800 20.600 5v6.200c0 5.200-3.400 9-8.600 11-5.200-2-8.600-5.800-8.600-11V5z"/><path class="k" d="M12 5v14M6 9.600h12"/></svg></div><span class="ebe-name">Block</span>', () => {
      this.input.blockTouch = true
    })
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.blockEl.addEventListener(ev, () => (this.input.blockTouch = false))
    this.button('free', 'ebe-free', `<div class="ebe-pic">${icon('break-free')}</div><span class="ebe-name">Break Free</span>`, () => {
      if (this.linger <= 0) this.input.push('break-free')
    })
    this.pick(this.family)
    for (const [id, spot] of [['btn-attack', 'punch'], ['btn-jump', 'jump']] as const) {
      const el = document.getElementById(id)
      if (el) place(el, spot)
    }
    // a mark that has played is taken off, so the next one plays again
    const done = (e: AnimationEvent): void => {
      if (e.animationName === 'ebe-no' || e.animationName === 'ebe-back') (e.target as Element).closest('.ebe-shake,.ebe-pop')?.classList.remove('ebe-shake', 'ebe-pop')
    }
    this.root.addEventListener('animationend', done)
    this.touch.addEventListener('animationend', done)
    window.addEventListener('resize', () => this.fit(true), { signal: this.gone.signal })
    this.off = onSettingsChange(() => this.fit())
  }

  /** Another bender takes over: this one's buttons go. */
  dispose(): void {
    this.show(false)
    this.gone.abort()
    this.off()
    this.root.remove()
    this.touch.remove()
  }

  /** adds / removes body.eb-bend; hidden costs nothing */
  show(on: boolean): void {
    if (on === this.on) return
    this.on = on
    this.root.hidden = this.touch.hidden = !on
    document.body.classList.toggle('eb-bend', on)
    this.device = null
    this.lit = null
    this.deniedT = Infinity
    this.setHeld(null)
    this.free()
    this.unmark()
    this.note.classList.remove('on')
    this.noteT = 0
    if (on) this.fit(true)
    else document.body.classList.remove('ebe-ontouch')
  }

  /** Chooses the family under the thumb (its tab does this; the game may, to start with the player's own element). */
  pick(family: BendFamily): void {
    this.family = family
    const shown = !this.pair && family === this.stances[0] ? this.stance : family
    const moves = thumbMoves(shown)
    this.thumbs.forEach((s, i) => {
      s.el.hidden = !moves[i]
      if (moves[i]) this.dress(s, moves[i])
    })
    for (const t of this.tabs) {
      t.el.classList.toggle('pick', t.family === family)
      t.el.setAttribute('aria-pressed', `${t.family === family}`)
    }
  }

  /** The other stance: its moves take their places on the same buttons. */
  private turn(stance: BendStance): void {
    this.stance = stance
    if (this.pair) {
      for (const s of this.stances) this.groups[s].classList.toggle('act', s === stance)
      this.caps()
      this.pick(stance)
      return
    }
    for (const s of this.stances) this.groups[s].hidden = s !== stance
    const t = this.tabs[2]
    for (const s of this.stances) t.el.classList.toggle(`ebe-${s}`, s === stance)
    ;(t.el.querySelector('.ebe-pic') as HTMLElement).innerHTML = icon(stance)
    ;(t.el.querySelector('.ebe-name') as HTMLElement).textContent = FAMILY_NAME[stance]
    t.el.setAttribute('aria-label', `${FAMILY_NAME[stance]}: tap again for ${FAMILY_NAME[this.stances[stance === this.stances[0] ? 1 : 0]]}`)
    t.shown = -1
    for (const s of this.cells) s.shown = -1
    this.pick(this.family)
  }

  update(v: BendHudView, dt: number): void {
    if (!this.on) return
    if (this.refitT > 0 && (this.refitT -= dt) <= 0) this.fit()
    if (v.device !== this.device || v.padStyle !== this.style || this.input.capsN !== this.capsN) this.label(v)

    // (the press shows at once: the fighter's own stance follows in the next step)
    if (this.input.stance !== this.stance) this.turn(this.input.stance)
    this.stam.classList.toggle('guard', v.guard)
    this.blockEl.classList.toggle('on', v.guard)

    if (v.device === 'touch') {
      for (const s of this.thumbs) if (!s.el.hidden) this.paint(s, v)
      this.paint(this.dodge, v)
      for (const t of this.tabs) {
        let up = 0
        const moves = thumbMoves(!this.pair && t.family === this.stances[0] ? this.stance : t.family)
        t.pips.forEach((p, i) => (p.hidden = !moves[i]))
        for (let i = 0; i < moves.length; i++) if (v.moves[this.at[moves[i]]].ready) up |= 1 << i
        if (up === t.shown) continue
        t.shown = up
        t.pips.forEach((p, i) => p.classList.toggle('up', !!(up & (1 << i))))
      }
    } else {
      for (const s of this.cells) this.paint(s, v)
      const lit = this.input.shoulder()
      if (lit !== this.lit) {
        this.lit = lit
        for (const f of this.kit.families) this.groups[f].classList.toggle('lit', shoulderOf(f) === lit || (lit === 'RB' && f === this.stance))
        this.strip.classList.toggle('lit', !!lit)
      }
    }

    const st = Math.round(Math.max(0, Math.min(1, v.stamina)) * 200)
    if (st !== this.stamShown) {
      this.stamShown = st
      this.fill.style.transform = `scaleX(${st / 200})`
      this.stam.classList.toggle('low', st < 50)
    }

    const breaking = !!v.held && v.active === 'break-free'
    if (v.held !== this.heldBy || breaking !== this.breaking) this.setHeld(v.held, breaking)
    if (v.held === 'ice') {
      const tenths = Math.ceil(v.heldShare * BENDING.held.freeze * 10)
      if (tenths !== this.heldShown) {
        this.heldShown = tenths
        this.heldSec.textContent = `${(tenths / 10).toFixed(1)} s`
        this.heldFill.style.transform = `scaleX(${v.heldShare.toFixed(3)})`
      }
    }
    if (this.linger > 0 && (this.linger -= dt) <= 0) this.free()

    // a refusal is new when its clock has jumped back
    if (v.denied && v.deniedT < this.deniedT && v.deniedT < 0.25) this.refuse(v.denied)
    this.deniedT = v.deniedT
    if (this.noT > 0 && (this.noT -= dt) <= 0) this.unmark()
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.note.classList.remove('on')
  }

  /** Earth's jump pillar under the stamina's bar: ready, the seconds until it is, or why a press did nothing (null: another element). */
  setPillar(v: PillarView | null, dt: number): void {
    this.pillar.hidden = !v
    if (!v) {
      this.pillarNo = 0
      return
    }
    if (v.denied > this.pillarNo) {
      this.pillarNoT = NOTE_TIME
      this.pillar.classList.remove('ebe-shake')
      void this.pillar.offsetWidth
      this.pillar.classList.add('ebe-shake')
      this.note.textContent = PILLAR_WORDS[v.why]
      this.note.classList.add('on')
      this.note.classList.remove('go')
      this.noteT = NOTE_TIME
    }
    this.pillarNo = v.denied
    this.pillarNoT = Math.max(0, this.pillarNoT - dt)
    const tenths = Math.ceil(v.left * 10)
    const state = v.left > 0 ? 'cool' : v.used ? 'used' : 'ready'
    if (state === 'ready') this.pillarNoT = 0
    const shown = `${state}${tenths}${this.pillarNoT > 0}`
    if (shown === this.pillarShown) return
    this.pillarShown = shown
    this.pillar.classList.toggle('cooling', state !== 'ready')
    this.pillar.classList.toggle('deny', this.pillarNoT > 0)
    ;(this.pillar.querySelector('span') as HTMLElement).textContent = state === 'cool' ? `Pillar ${(tenths / 10).toFixed(1)} s` : state === 'used' ? 'Land first' : 'Pillar ready'
    ;(this.pillar.querySelector('i') as HTMLElement).style.transform = `scaleX(${(1 - Math.min(1, v.left / Math.max(0.01, v.cooldown))).toFixed(3)})`
  }

  /** The Harmonist's four elements, the one in use lit; a tap (or its key) goes on to another. Null: a bender of one element. */
  setElements(list: readonly { id: string; name: string }[] | null, now: string, pick: (id: string) => void): void {
    const shown = list ? now : ''
    if (shown === this.elsShown) return
    this.elsShown = shown
    this.els.hidden = !list
    if (!list) return
    if (!this.els.childElementCount) {
      for (const e of list) {
        const b = document.createElement('button')
        b.type = 'button'
        b.tabIndex = -1
        b.className = `ebe-${e.id}`
        b.dataset.el = e.id
        b.textContent = e.name
        b.addEventListener('pointerdown', (ev) => {
          ev.preventDefault()
          ev.stopPropagation()
          pick(e.id)
        })
        this.els.appendChild(b)
      }
      const key = document.createElement('kbd')
      key.textContent = 'Y'
      this.els.appendChild(key)
    }
    for (const b of this.els.querySelectorAll<HTMLElement>('button')) b.classList.toggle('pick', b.dataset.el === now)
  }

  /** for the test hook */
  info(): Record<string, unknown> {
    const box = (el: Element): number[] => {
      const r = el.getBoundingClientRect()
      return [r.left, r.top, r.width, r.height].map((n) => Math.round(n))
    }
    const slots = this.device === 'touch' ? [...this.thumbs.filter((s) => !s.el.hidden), this.dodge] : this.cells.filter((s) => !(s.el.closest('.ebe-group') as HTMLElement).hidden)
    return {
      on: this.on,
      device: this.device,
      family: this.family,
      stance: this.stance,
      held: this.held.hidden ? '' : this.heldText.textContent,
      note: this.note.classList.contains('on') ? this.note.textContent : '',
      refused: this.refused,
      lastNo: this.lastNo,
      moves: slots.map((s) => ({ id: s.id, label: s.el.querySelector('kbd')?.textContent ?? '', state: s.el.className.replace(/ebe-\S+/g, '').trim(), box: box(s.el) })),
      size: document.body.style.getPropertyValue(this.device === 'touch' ? '--ebe-u' : '--ebe-zoom'),
    }
  }

  // ---- the pieces --------------------------------------------------------------------------------------------------

  /** Held, or just out of it: Break Free lies over the moves and the tabs, and they do nothing. */
  private get shut(): boolean {
    return !!this.heldBy || this.linger > 0
  }

  /** A phone button: it acts as the finger lands, and the finger is its own until it lifts (the camera never sees it). */
  private button(spot: PhoneSpot, cls: string, html: string, act: () => void): HTMLElement {
    const el = document.createElement('button')
    el.type = 'button'
    el.tabIndex = -1 // Space and the controller's menu focus stay away from it
    el.className = cls
    el.innerHTML = html
    place(el, spot)
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.classList.add('down')
      act()
    })
    const up = (): void => el.classList.remove('down')
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(ev, up)
    // no zoom on a double tap, no text loupe, no focus, no menu on a long press
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
    for (const ev of ['mousedown', 'contextmenu'] as const) el.addEventListener(ev, (e) => e.preventDefault())
    this.touch.appendChild(el)
    return el
  }

  /** Gives a phone button its move. */
  private dress(s: Slot, id: BendMoveId): void {
    s.id = id
    s.shown = -1
    s.cooling = false
    for (const f of this.kit.families) s.el.classList.toggle(`ebe-${f}`, BEND_MOVES[id].family === f)
    s.el.classList.remove('no', 'next', 'ebe-shake', 'ebe-pop')
    ;(s.el.querySelector('.ebe-pic') as HTMLElement).innerHTML = icon(id)
    ;(s.el.querySelector('.ebe-name') as HTMLElement).textContent = shortName(id)
    s.el.setAttribute('aria-label', BEND_MOVES[id].name)
  }

  private paint(s: Slot, v: BendHudView): void {
    const m = v.moves[this.at[s.id]]
    const cooling = m.seconds > 0.02
    const step = cooling ? Math.max(1, Math.ceil(m.cd * RING_STEPS)) : 0
    const sec = cooling ? Math.min(99, Math.ceil(m.seconds)) : 0
    const on = v.active === s.id
    const shown = step + sec * 128 + (m.dear ? 1 << 14 : 0) + (on ? 1 << 15 : 0) + (m.next ? 1 << 16 : 0)
    if (shown === s.shown) return
    s.shown = shown
    s.el.classList.toggle('cool', cooling)
    s.el.classList.toggle('dear', m.dear)
    s.el.classList.toggle('on', on)
    s.el.classList.toggle('next', !!m.next)
    if (m.next && this.noT <= 0) {
      // (for as long as the window is open)
      this.note.textContent = `Again: ${m.next}`
      this.note.classList.add('on', 'go')
      this.noteT = 0.45
    }
    if (cooling) {
      const left = (100 * step) / RING_STEPS
      s.arc.style.strokeDasharray = `${left} 200`
      s.arc.style.strokeDashoffset = `${left - 100}`
      const text = `${sec}`
      if (s.sec.textContent !== text) s.sec.textContent = text
    } else if (s.cooling && !m.dear) s.el.classList.add('ebe-pop') // ready again
    s.cooling = cooling
  }

  private label(v: BendHudView): void {
    const device = v.device
    this.device = device
    this.style = v.padStyle
    this.capsN = this.input.capsN
    document.body.classList.toggle('ebe-ontouch', device === 'touch')
    this.root.classList.toggle('ebe-pad', device === 'pad')
    this.caps()
    if (this.heldBy) this.setHeld(this.heldBy, this.breaking)
    for (const s of [...this.cells, ...this.thumbs, this.dodge]) s.shown = -1
    this.fit()
  }

  /** What each button is called on the device in use. */
  private caps(): void {
    for (const s of this.cells) {
      const main = s.el.querySelector('kbd') as HTMLElement
      const other = s.el.querySelector('em') as HTMLElement
      if (this.device === 'pad') {
        const caps = padCaps(s.id, this.style)
        main.textContent = caps.face
        other.textContent = caps.alone ? `or ${caps.alone}` : ''
      } else {
        const [first, second] = moveKeys(s.id, this.stance)
        main.textContent = this.input.keyCap(first)
        other.textContent = second ? this.input.keyCap(second) : ''
      }
    }
    for (const f of this.kit.families) {
      const kbd = this.groups[f].querySelector('.ebe-head kbd') as HTMLElement
      kbd.hidden = this.device !== 'pad'
      const sw = this.groups[f].querySelector('.ebe-sw')
      if (sw) sw.innerHTML = `<kbd>${this.device === 'pad' ? PAD_NAMES[this.style].r3 : STANCE_KEY}</kbd> ${this.pair && f !== this.stance ? '' : FAMILY_NAME[this.stances[f === this.stances[0] ? 1 : 0]]}`
      kbd.textContent = PAD_NAMES[this.style][shoulderOf(f).toLowerCase() as 'lb' | 'lt' | 'rb']
    }
  }

  /** The moment after the ice is over: every button does its own job again. */
  private free(): void {
    this.linger = 0
    this.input.caught = false
    this.touch.classList.remove('held', 'going')
  }

  private setHeld(by: BendHudState['held'], breaking = false): void {
    const was = this.heldBy
    this.heldBy = by
    this.breaking = breaking
    this.heldShown = -1
    this.held.hidden = !by
    document.body.classList.toggle('ebe-caught', !!by)
    if (by) {
      this.linger = 0
      this.input.caught = true
      this.noteT = 0
      this.note.classList.remove('on')
      this.held.classList.toggle('stun', by === 'stun')
      this.held.classList.toggle('going', breaking)
      this.touch.classList.add('held')
      this.touch.classList.toggle('going', breaking) // (stays lit till the button goes)
      // the first word stands out and the buttons look like buttons
      const line = breaking ? breakingLine(by) : heldLine(by, this.device ?? 'keys', this.style, this.input.keyCap, (cap) => `<kbd>${escapeHtml(cap)}</kbd>`)
      this.heldText.innerHTML = line.replace(/^\S+/, '<b>$&</b>')
    } else if (was) this.linger = FREE_LINGER
  }

  /** The press that did nothing: its button shakes, the reason is said, and for stamina the bar shows what it costs. */
  private refuse(why: BendDeny): void {
    const id = this.input.asked
    this.refused++
    this.lastNo = { id, why }
    this.unmark()
    const s = (this.device === 'touch' ? [...this.thumbs, this.dodge] : this.cells).find((c) => c.id === id && !c.el.hidden)
    if (s) {
      this.marked = s.el
      s.el.classList.add('no', 'ebe-shake')
    }
    if (why === 'stamina' && id) {
      this.need.style.width = `${BEND_MOVES[id].cost}%`
      this.stam.classList.add('no')
    }
    this.noT = NO_TIME
    this.note.textContent = DENY_WORDS[why]
    this.note.classList.remove('go')
    this.note.classList.add('on')
    this.noteT = NOTE_TIME
  }

  private unmark(): void {
    this.noT = 0
    this.marked?.classList.remove('no', 'ebe-shake')
    this.marked = null
    this.stam.classList.remove('no')
  }

  /** Sizes for this screen and the HUD size setting. `again`: once more shortly after (a phone being turned tells its
   * new notch a moment later than its new size). */
  private fit(again = false): void {
    if (!this.on) return
    if (again) this.refitT = 0.5
    const { hudScale, reduceMotion } = getSettings()
    const pad = getComputedStyle(this.touch) // its padding is the notch and the home bar
    const w = window.innerWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight)
    const h = window.innerHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom)
    document.body.style.setProperty('--ebe-u', `${phoneScale(w, h, hudScale).toFixed(3)}px`)
    const small = w < 900 || h < 480
    this.root.classList.toggle('ebe-small', small)
    const zoom = Math.min(hudScale, (w - 16) / (small ? STRIP_SMALL_W : STRIP_W))
    document.body.style.setProperty('--ebe-zoom', zoom.toFixed(3))
    // the page's tip line stands over the strip, the stamina bar and the reason of a refused press
    document.body.style.setProperty('--ebe-tip', `${Math.round(16 + (small ? 138 : 160) * zoom)}px`)
    this.root.classList.toggle('ebe-calm', reduceMotion)
    this.touch.classList.toggle('ebe-calm', reduceMotion)
  }
}

/** Puts a phone button in its place (bending-input.ts PHONE_PAD; the CSS above does the sums). */
function place(el: HTMLElement, spot: PhoneSpot): void {
  const p = PHONE_PAD[spot]
  for (const k of ['x', 'y', 'w', 'h'] as const) el.style.setProperty(`--${k}`, `${p[k]}`)
}
