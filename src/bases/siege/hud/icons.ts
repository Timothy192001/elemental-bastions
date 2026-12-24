// Line icons for the siege HUD, drawn for it (24 x 24, in the button's own colour).
import type { StanceId } from '../../war-gate/index.ts'
import type { OrderId, TrapId } from './rules.ts'

const svg = (d: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`

export const ORDER_ICONS: Readonly<Record<OrderId, string>> = {
  'flank-left': svg('<path d="M18 21C18 12 14 8 5 8m5-5L5 8l5 5"/>'),
  'shield-march': svg('<path d="M12 3l8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6zM12 16V9m-3 3 3-3 3 3"/>'),
  'attack-wall': svg('<path d="M3 21V9h4v3h3V9h4v3h3V9h4v12zM3 16h18M9 16v5m6-5v5M12 2v4"/>'),
  'flank-right': svg('<path d="M6 21C6 12 10 8 19 8m-5-5 5 5-5 5"/>'),
  'focus-turrets': svg('<circle cx="12" cy="12" r="6"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/>'),
  scatter: svg('<path d="M10 10 4 4m0 5V4h5m5 6 6-6m-5 0h5v5m-10 5-6 6m0-5v5h5m5-6 6 6m-5 0h5v-5"/>'),
  regroup: svg('<path d="M3 3l6 6m0-5v5H4m17-6-6 6m0-5v5h5M3 21l6-6m0 5v-5H4m17 6-6-6m0 5v-5h5"/>'),
  'follow-hero': svg('<path d="M12 2l3 6-3-1.5L9 8zM6 13l2 4-2-1-2 1zm12 0 2 4-2-1-2 1zm-6 3 2 4-2-1-2 1z"/>'),
}

export const TRAP_ICONS: Readonly<Record<TrapId, string>> = {
  sinkpit: svg('<ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M6 14l2 6m4-5v6m6-7-2 6"/>'),
  'bramble-snare': svg('<path d="M3 15c3-9 6 3 9-3s6 6 9-3M7 10 5 6m6 7 1 5m4-7 2-5m-3 7 3 4"/>'),
  'cinder-cache': svg('<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9zM5 21h14"/>'),
}

export const STANCE_ICONS: Readonly<Record<StanceId, string>> = {
  sally: svg('<path d="M4 21V9a7 7 0 0 1 14 0M4 21h4M11 15h10m-4-4 4 4-4 4"/>'),
  lockdown: svg('<path d="M4 21V10a8 8 0 0 1 16 0v11zM4 14h16M4 18h16M9 3v18m6-18v18"/>'),
}
