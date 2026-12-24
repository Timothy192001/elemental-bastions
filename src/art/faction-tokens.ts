// Detached from the renderer. Hex colors are sRGB, distances are metres, UI measures are CSS px.
export type FactionId = 'stone' | 'tide' | 'flame' | 'gale'
export type Hex = `#${string}`

interface Surface {
  albedo: Hex
  roughness: number
  metalness: number
  emissive: Hex
  emissiveIntensity: number
}

interface Light {
  color: Hex
  intensity: number
  /** Unit vector from subject to source, +Y up. */
  direction: readonly [number, number, number]
}

interface Look {
  lighting: {
    /** Portrait rig in camera space (+Z toward viewer). */
    key: Light
    fill: Light
    rim: Light
    /** World space, moon at night. */
    sun: Light
    hemisphere: { sky: Hex; ground: Hex; intensity: number }
    exposure: number
    envIntensity: number
  }
  fog: { color: Hex; near: number; far: number }
  sky: { zenith: Hex; horizon: Hex; ground: Hex; sun: Hex }
}

export interface FactionVisualTokens {
  materials: Record<'primaryStone' | 'trim' | 'metal' | 'ground' | 'glow', Surface>
  details: { banner: Hex; weathering: Hex }
  day: Look
  night: Look
  proportions: {
    wallHeightToThickness: number
    towerHeightToBaseWidth: number
    roofRiseToRun: number
    windowHeightToWidth: number
    doorHeightToWidth: number
    merlonToCrenelWidth: number
    landmarkToWallHeight: number
    secondaryToWallHeight: number
    propToWallHeight: number
  }
  hud: { panel: Hex; text: Hex; accent: Hex; border: Hex }
}

function surface(albedo: Hex, roughness: number, metalness = 0, emissive: Hex = '#000000', emissiveIntensity = 0): Surface {
  return { albedo, roughness, metalness, emissive, emissiveIntensity }
}

// Same angles as sky.ts sunDirection. Positive azimuth turns +Z toward +X.
function light(color: Hex, intensity: number, azimuth: number, elevation: number): Light {
  const a = azimuth * Math.PI / 180
  const e = elevation * Math.PI / 180
  return { color, intensity, direction: [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)] }
}

function portrait(key: Hex, fill: Hex, rim: Hex, scale: number) {
  return {
    key: light(key, 2 * scale, -40, 35),
    fill: light(fill, 0.7 * scale, 35, 12),
    rim: light(rim, 0.9 * scale, 145, 28),
  }
}

// SKIES.night keeps the same visibility across factions. Only the portrait edge changes hue.
function night(rim: Hex): Look {
  return {
    lighting: {
      ...portrait('#c9d3ee', '#8a98bb', rim, 0.6),
      sun: light('#c9d3ee', 1.8, -35, 38),
      hemisphere: { sky: '#8a98bb', ground: '#322b26', intensity: 4 },
      exposure: 1.5, envIntensity: 3,
    },
    fog: { color: '#0b1019', near: 8, far: 70 },
    sky: { zenith: '#03050e', horizon: '#1c2133', ground: '#28221e', sun: '#c9d3ee' },
  }
}

function hud(accent: Hex): FactionVisualTokens['hud'] {
  return { panel: '#14110e', text: '#f3e6c8', accent, border: '#e2b84a' }
}

export const FACTION_TOKENS: Record<FactionId, FactionVisualTokens> = {
  flame: {
    materials: {
      primaryStone: surface('#343135', 0.84),
      trim: surface('#8c0c17', 0.5),
      metal: surface('#3b3a3d', 0.45, 0.9),
      ground: surface('#4b4542', 0.74),
      glow: surface('#8c0c17', 0.35, 0, '#ff3a08', 1.8),
    },
    details: { banner: '#8c0c17', weathering: '#2a2526' },
    day: {
      lighting: {
        ...portrait('#ffaa6b', '#c4bcdc', '#ff6a34', 1),
        sun: light('#ffaa6b', 4.15, 128, 16),
        hemisphere: { sky: '#c4bcdc', ground: '#bb7659', intensity: 1.48 },
        exposure: 1.08, envIntensity: 0.78,
      },
      fog: { color: '#e28d68', near: 54, far: 275 },
      sky: { zenith: '#1b173b', horizon: '#ff7a26', ground: '#965e47', sun: '#ffaa6b' },
    },
    night: night('#ff6a34'),
    proportions: {
      wallHeightToThickness: 2.5, towerHeightToBaseWidth: 2.1, roofRiseToRun: 1.2,
      windowHeightToWidth: 3, doorHeightToWidth: 2.2, merlonToCrenelWidth: 1.5,
      landmarkToWallHeight: 3.4, secondaryToWallHeight: 1.65, propToWallHeight: 0.24,
    },
    hud: hud('#ff7a3c'),
  },
  tide: {
    materials: {
      primaryStone: surface('#b3c3cd', 0.46),
      trim: surface('#66747f', 0.32),
      metal: surface('#5a6672', 0.55, 0.75),
      ground: surface('#8d9ba5', 0.6),
      glow: surface('#1b4a7c', 0.22, 0, '#1f7dff', 1.2),
    },
    details: { banner: '#1b4a7c', weathering: '#edf3f8' },
    day: {
      lighting: {
        ...portrait('#c4e3ff', '#99d4ed', '#81deff', 1),
        sun: light('#c4e3ff', 3.05, 218, 24),
        hemisphere: { sky: '#99d4ed', ground: '#878ea2', intensity: 1.4 },
        exposure: 1.06, envIntensity: 0.71,
      },
      fog: { color: '#91c6d9', near: 62, far: 310 },
      sky: { zenith: '#091a3e', horizon: '#91d4e8', ground: '#6c7282', sun: '#c4e3ff' },
    },
    night: night('#81deff'),
    proportions: {
      wallHeightToThickness: 2.4, towerHeightToBaseWidth: 1.9, roofRiseToRun: 0.8,
      windowHeightToWidth: 2.4, doorHeightToWidth: 1.9, merlonToCrenelWidth: 1.2,
      landmarkToWallHeight: 3.2, secondaryToWallHeight: 1.55, propToWallHeight: 0.22,
    },
    hud: hud('#8ee7ff'),
  },
  stone: {
    materials: {
      primaryStone: surface('#857d70', 0.9),
      trim: surface('#a9714b', 0.72),
      metal: surface('#9c7448', 0.55, 1),
      ground: surface('#8f887a', 0.86),
      glow: surface('#1a0d06', 1, 0, '#ff8a34', 1.6),
    },
    details: { banner: '#2f6e2b', weathering: '#59632c' },
    day: {
      lighting: {
        ...portrait('#ffce91', '#c2d2ec', '#ffb870', 1),
        sun: light('#ffce91', 4.35, 125, 21),
        hemisphere: { sky: '#c2d2ec', ground: '#bc825a', intensity: 1.05 },
        exposure: 1.02, envIntensity: 0.69,
      },
      fog: { color: '#e5ad82', near: 65, far: 335 },
      sky: { zenith: '#2e528a', horizon: '#ffab52', ground: '#966848', sun: '#ffce91' },
    },
    night: night('#ffb870'),
    proportions: {
      wallHeightToThickness: 2.25, towerHeightToBaseWidth: 1.65, roofRiseToRun: 0.45,
      windowHeightToWidth: 1.5, doorHeightToWidth: 1.7, merlonToCrenelWidth: 2,
      landmarkToWallHeight: 2.8, secondaryToWallHeight: 1.4, propToWallHeight: 0.25,
    },
    hud: hud('#8dff78'),
  },
  gale: {
    materials: {
      primaryStone: surface('#fbf4e8', 0.88),
      trim: surface('#d39c6c', 0.76),
      metal: surface('#e6bd72', 0.42, 0.85),
      ground: surface('#ece4d6', 0.84),
      glow: surface('#f6eedb', 0.68, 0, '#ffdca0', 0.65),
    },
    details: { banner: '#2a9093', weathering: '#86805a' },
    day: {
      lighting: {
        ...portrait('#ffdfb0', '#d1e7ff', '#ffdca6', 1),
        sun: light('#ffdfb0', 3.65, 57, 14),
        hemisphere: { sky: '#d1e7ff', ground: '#b6a185', intensity: 1.02 },
        exposure: 0.98, envIntensity: 0.61,
      },
      fog: { color: '#f2d9bd', near: 78, far: 385 },
      sky: { zenith: '#3075bb', horizon: '#ffcf8f', ground: '#92816a', sun: '#ffdfb0' },
    },
    night: night('#ffdca6'),
    proportions: {
      wallHeightToThickness: 2.65, towerHeightToBaseWidth: 2.35, roofRiseToRun: 0.65,
      windowHeightToWidth: 2, doorHeightToWidth: 2.1, merlonToCrenelWidth: 0.9,
      landmarkToWallHeight: 3.6, secondaryToWallHeight: 1.7, propToWallHeight: 0.2,
    },
    hud: hud('#f3f7fb'),
  },
}

type Edge = 'top' | 'right' | 'bottom' | 'left'
type Zone = 'status' | 'utilities' | 'factions' | 'baseMenu' | 'movement' | 'actions'
interface PhoneLayout {
  width: number
  height: number
  insetFloor: Record<Edge, number>
  zones: Record<Zone, { x: number; y: number; width: number; height: number; columns: number; rows: number }>
}

// Reference hit boxes in viewport coordinates. Apply max(insetFloor, env) once per edge.
export const PHONE_HUD = {
  safeArea: {
    top: 'env(safe-area-inset-top)',
    right: 'env(safe-area-inset-right)',
    bottom: 'env(safe-area-inset-bottom)',
    left: 'env(safe-area-inset-left)',
  },
  minTouchPx: 44,
  gapPx: 8,
  layouts: {
    landscape: {
      width: 844, height: 390,
      insetFloor: { top: 10, right: 48, bottom: 24, left: 48 },
      zones: {
        status:    { x: 48,  y: 10,  width: 376, height: 44,  columns: 1, rows: 1 },
        utilities: { x: 466, y: 10,  width: 330, height: 148, columns: 4, rows: 1 },
        factions:  { x: 48,  y: 62,  width: 104, height: 200, columns: 1, rows: 4 },
        baseMenu:  { x: 48,  y: 270, width: 376, height: 96,  columns: 3, rows: 2 },
        movement:  { x: 160, y: 118, width: 144, height: 144, columns: 1, rows: 1 },
        actions:   { x: 466, y: 174, width: 330, height: 192, columns: 4, rows: 3 },
      },
    },
    portrait: {
      width: 390, height: 844,
      insetFloor: { top: 48, right: 13, bottom: 36, left: 13 },
      zones: {
        status:    { x: 13,  y: 48,  width: 152, height: 44,  columns: 1, rows: 1 },
        utilities: { x: 173, y: 48,  width: 204, height: 148, columns: 4, rows: 1 },
        factions:  { x: 13,  y: 316, width: 364, height: 44,  columns: 4, rows: 1 },
        baseMenu:  { x: 13,  y: 368, width: 364, height: 96,  columns: 3, rows: 2 },
        movement:  { x: 13,  y: 664, width: 136, height: 136, columns: 1, rows: 1 },
        actions:   { x: 173, y: 488, width: 204, height: 320, columns: 3, rows: 4 },
      },
    },
  } satisfies Record<'landscape' | 'portrait', PhoneLayout>,
} as const
