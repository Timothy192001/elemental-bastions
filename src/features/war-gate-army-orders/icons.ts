const svg = (d: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`

/** Out through the arch, a cannon on its wheel, two swords, a wall behind a shield. */
export const ICONS = {
  charge: svg('<path d="M4 20V9a5 5 0 0 1 10 0v2M4 20h4M9 15h12M17 11l4 4-4 4"/>'),
  cannon: svg('<path d="M4 11 17 5l2.4 5L7 16zM19 3l2.6 6"/><circle cx="8" cy="17.5" r="3"/><path d="M3 21h14"/>'),
  attack: svg('<path d="M4 4l11 11M20 4 9 15M13 17l4-4M11 17l-4-4M16 16l4 4M8 16l-4 4"/>'),
  defend: svg('<path d="M12 21c-5-2-8-5.200-8-10V5l8-2 8 2v6c0 4.800-3 8-8 10z"/><path d="M8 13v-3h2v1h4v-1h2v3z"/>'),
} as const
