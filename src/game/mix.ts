// Pure sound-mix rules (MASTER_PLAN 4.1). No Web Audio here: mixer.ts and audio.ts read these numbers.
//
// Groups, loudest priority first: voice and ui on top, then effects (hits, parries, bending, footsteps),
// then music and ambience underneath. Music and ambience duck under big hits and finishers.

export type MixGroup = 'music' | 'effects' | 'ambience' | 'voice' | 'ui'

export const MIX_GROUPS: readonly MixGroup[] = ['music', 'effects', 'ambience', 'voice', 'ui']

export interface MixVolumes {
  masterVolume: number
  musicVolume: number
  sfxVolume: number
  ambienceVolume: number
  voiceVolume: number
  /** off = silent, whatever its slider says (left out = on) */
  masterOn?: boolean
  musicOn?: boolean
  sfxOn?: boolean
}

export const MIX = {
  // Fixed trim per group (on top of the player's slider) so the default sliders give a balanced mix.
  trim: { music: 1, effects: 1, ambience: 1, voice: 1, ui: 0.9 } as Record<MixGroup, number>,
  // Brick-wall-ish limiter on the master: loud fights are squashed, never clipped.
  limiter: { threshold: -6, knee: 2, ratio: 20, attack: 0.002, release: 0.2 },
  // Safety ceiling after the limiter: straight up to `knee`, then bends smoothly to `ceiling` (never above).
  clip: { knee: 0.7, ceiling: 0.98 },
  // Short room tail for parries and blocks (a send; 0.7 s, falling off fast).
  reverb: { seconds: 0.7, decay: 3, level: 0.6 },
  // A little headroom before the limiter so many sounds at once rarely reach it.
  preGain: 0.85,
  // Ducking: music and ambience drop about 4 dB under big hits and finishers.
  duck: {
    db: -4,
    attack: 0.03, // seconds to reach the dip
    hold: 0.22, // seconds at the dip after the last big hit
    release: 0.6, // seconds to come back
    groups: ['music', 'ambience'] as MixGroup[],
  },
  // Distance: full volume within `near`, fading to silence at `far`; far sounds lose their highs.
  falloff: {
    near: 5,
    far: 70,
    cull: 0.02, // below this gain the sound is not played at all (saves voices)
    lowpassNear: 18000,
    lowpassFar: 1300,
    pan: 0.7, // how far left / right a sound to the side is panned (0..1)
  },
  // A hill or ridge between the listener and the sound: quieter and duller.
  muffle: { gain: 0.55, lowpass: 900, samples: 6, clearance: 0.6 },
  // Repeated sounds vary by up to ±5% in pitch so they never sound copy-pasted.
  pitchJitter: 0.05,
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20)
}

export function gainToDb(gain: number): number {
  return 20 * Math.log10(Math.max(1e-6, gain))
}

// Final gain for one group's bus from the settings (mute wins over every slider).
export function groupLevel(vol: MixVolumes, group: MixGroup, muted: boolean): number {
  if (muted || vol.masterOn === false) return 0
  if (group === 'music' ? vol.musicOn === false : (group === 'effects' || group === 'ui') && vol.sfxOn === false) return 0
  const slider =
    group === 'music'
      ? vol.musicVolume
      : group === 'ambience'
        ? vol.ambienceVolume
        : group === 'voice'
          ? vol.voiceVolume
          : vol.sfxVolume // effects and ui share the effects slider
  return clamp01(vol.masterVolume) * clamp01(slider) * MIX.trim[group]
}

// Duck multiplier `since` seconds after the latest big hit (Infinity = no hit yet). strength 0..1.
export function duckGain(since: number, strength = 1): number {
  if (!(since >= 0) || !Number.isFinite(since)) return 1
  const d = MIX.duck
  const low = dbToGain(d.db * clamp01(strength))
  let k: number // 0 = no duck, 1 = full dip
  if (since < d.attack) k = since / d.attack
  else if (since < d.attack + d.hold) k = 1
  else if (since < d.attack + d.hold + d.release) k = 1 - (since - d.attack - d.hold) / d.release
  else k = 0
  return 1 + (low - 1) * k
}

export interface Falloff {
  gain: number
  lowpass: number
  pan: number // -1 left .. 1 right
}

export interface Ear {
  x: number
  y: number
  z: number
  yaw: number // 0 faces +Z; right is (-cos yaw, sin yaw), as the camera
}

// Loudness, brightness and pan of a sound at (x, y, z) heard from `ear`.
export function falloff(ear: Ear, x: number, y: number, z: number): Falloff {
  const f = MIX.falloff
  const dx = x - ear.x
  const dy = y - ear.y
  const dz = z - ear.z
  const d = Math.hypot(dx, dy, dz)
  const t = clamp01((d - f.near) / (f.far - f.near))
  // Smooth, roughly inverse-distance shaped curve that reaches 0 at `far`.
  const gain = (1 - t) * (1 - t) * (1 / (1 + 3 * t))
  // Highs roll off on a log scale between near and far.
  const lowpass = f.lowpassNear * Math.pow(f.lowpassFar / f.lowpassNear, Math.sqrt(t))
  const flat = Math.hypot(dx, dz)
  let pan = 0
  if (flat > 0.5) {
    const right = (-Math.cos(ear.yaw) * dx + Math.sin(ear.yaw) * dz) / flat
    pan = Math.max(-1, Math.min(1, right)) * f.pan * Math.min(1, flat / f.near)
  }
  return { gain, lowpass, pan }
}

// True when the ground rises above the straight line from ear to sound somewhere between them.
export function hillBetween(
  ear: { x: number; y: number; z: number },
  x: number,
  y: number,
  z: number,
  groundAt: (x: number, z: number) => number,
): boolean {
  const m = MIX.muffle
  for (let i = 1; i < m.samples; i++) {
    const s = i / m.samples
    const px = ear.x + (x - ear.x) * s
    const pz = ear.z + (z - ear.z) * s
    const py = ear.y + (y - ear.y) * s
    if (groundAt(px, pz) > py + m.clearance) return true
  }
  return false
}

// Applies the hill muffle to a falloff result.
export function muffled(f: Falloff): Falloff {
  return { gain: f.gain * MIX.muffle.gain, lowpass: Math.min(f.lowpass, MIX.muffle.lowpass), pan: f.pan }
}

// The safety ceiling's curve for one sample: unchanged below the knee, smoothly bent to the ceiling above it.
export function softClip(v: number): number {
  const { knee, ceiling } = MIX.clip
  const a = Math.abs(v)
  if (a <= knee) return v
  const room = ceiling - knee
  return Math.sign(v) * (knee + room * Math.tanh((a - knee) / room))
}

// Pitch multiplier from a random number in [0, 1): 0.95 .. 1.05.
export function pitchVary(rand: number): number {
  return 1 + (clamp01(rand) * 2 - 1) * MIX.pitchJitter
}
