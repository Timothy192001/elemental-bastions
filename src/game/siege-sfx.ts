// Fortress Siege 10.9 sounds (chat B). Pure: what each siege sound is made of, as layers of tones and filtered
// noise bursts, and which sound a part breaking or a siege tool moving makes. audio.ts `siege(cue, size, at?)`
// plays a cue's layers; the game says when (chat A wires it with the siege tools and `setBreak`).

export type SiegeCue =
  | 'ramBoom' // the ram's log striking a gate: a deep hollow boom, wood groan, iron rattle
  | 'creak' // timber under strain: a ladder swung up, the ram's cart rolling
  | 'splinter' // planks giving way: a gate stage or a palisade run breaking
  | 'grind' // stone on stone: the Earth ramp heaving up
  | 'collapse' // a wall section falling into rubble
  | 'iceForm' // the ice bridge crystallising
  | 'burn' // a palisade run catching and burning
  | 'throne' // the Hollow Throne shattering
  | 'draft' // the Air updraft starting

export interface SiegeLayer {
  kind: 'tone' | 'burst'
  freq: number // Hz (a burst's filter centre)
  dur: number // seconds
  gain: number // before distance and size
  delay?: number
  wave?: OscillatorType // tones
  slide?: number // tones: Hz added by the end
  filter?: BiquadFilterType // bursts
  q?: number
  attack?: number
  sweep?: number // bursts: filter pitch at the end as a multiple of the start
  /** play this many copies spread over `spread` seconds after `delay` (cracks, pops, falling stones) */
  count?: number
  spread?: number
}

const t = (freq: number, dur: number, gain: number, o: Partial<SiegeLayer> = {}): SiegeLayer => ({ kind: 'tone', freq, dur, gain, wave: 'sine', ...o })
const b = (freq: number, dur: number, gain: number, o: Partial<SiegeLayer> = {}): SiegeLayer => ({ kind: 'burst', freq, dur, gain, ...o })

/** Every siege sound as layers. Gains are a voice's peak at size 1 before distance; keep each under 0.12. */
export const SIEGE_SFX: Record<SiegeCue, SiegeLayer[]> = {
  ramBoom: [
    t(46, 0.75, 0.11, { slide: -14 }), // the body of the gate
    t(92, 0.4, 0.05, { wave: 'triangle', slide: -30 }),
    b(240, 0.5, 0.09, { filter: 'lowpass', q: 0.9, sweep: 0.5 }),
    b(1400, 0.05, 0.05, { q: 0.8 }), // the log's knock
    b(4200, 0.05, 0.018, { q: 9, delay: 0.06, count: 3, spread: 0.25 }), // bands and bolts rattling
    b(600, 0.35, 0.03, { q: 3, delay: 0.12, sweep: 0.7 }), // a groan of timber after
  ],
  creak: [
    b(520, 0.55, 0.035, { q: 14, attack: 0.12, sweep: 1.35 }),
    b(780, 0.35, 0.02, { q: 16, attack: 0.08, delay: 0.25, sweep: 0.8 }),
    t(150, 0.12, 0.015, { wave: 'triangle', slide: -20, delay: 0.5 }),
  ],
  splinter: [
    b(2600, 0.03, 0.05, { filter: 'highpass', q: 0.7, count: 6, spread: 0.3 }), // fibres snapping
    b(900, 0.25, 0.06, { q: 1.1, sweep: 0.6 }),
    t(120, 0.3, 0.05, { wave: 'triangle', slide: -50 }),
    b(300, 0.4, 0.04, { filter: 'lowpass', delay: 0.18, q: 0.7 }), // planks landing
  ],
  grind: [
    b(160, 1.4, 0.07, { filter: 'lowpass', q: 1.4, attack: 0.25, sweep: 1.6 }),
    b(700, 1.2, 0.03, { q: 4, attack: 0.3, sweep: 0.8 }),
    t(38, 1.3, 0.07, { slide: 6 }),
    b(1900, 0.03, 0.02, { q: 2.5, delay: 0.2, count: 8, spread: 1 }), // grit
  ],
  collapse: [
    t(40, 1.1, 0.1, { slide: -10 }),
    b(200, 1.4, 0.09, { filter: 'lowpass', q: 0.8, sweep: 0.55 }),
    b(1200, 0.06, 0.04, { q: 1.8, delay: 0.1, count: 10, spread: 1.2 }), // stones tumbling
    b(3000, 1.6, 0.015, { filter: 'highpass', delay: 0.4, attack: 0.3 }), // dust settling
  ],
  iceForm: [
    t(1800, 0.25, 0.012, { wave: 'triangle', slide: 400, count: 5, spread: 0.6 }), // crystals ringing
    b(5200, 0.04, 0.03, { q: 6, count: 7, spread: 0.7 }),
    b(900, 0.6, 0.025, { q: 2, attack: 0.15, sweep: 2 }),
  ],
  burn: [
    b(260, 0.3, 0.06, { filter: 'lowpass', q: 1.2, attack: 0.08, sweep: 3 }), // whoomp
    b(500, 1.4, 0.04, { filter: 'lowpass', q: 0.8, attack: 0.2 }),
    b(3400, 0.012, 0.03, { filter: 'highpass', delay: 0.1, count: 8, spread: 1.2 }), // knots popping
  ],
  throne: [
    t(55, 1.3, 0.1, { slide: -18 }),
    t(330, 1.6, 0.03, { wave: 'triangle', slide: -120 }), // the iron seat's ring
    t(497, 1.2, 0.018, { slide: -160 }),
    b(1600, 0.08, 0.05, { q: 1.5, count: 6, spread: 0.6 }),
    b(220, 1.2, 0.08, { filter: 'lowpass', q: 0.9, sweep: 0.5 }),
  ],
  draft: [
    b(400, 1.2, 0.05, { q: 0.8, attack: 0.35, sweep: 4 }),
    b(1800, 0.9, 0.02, { filter: 'highpass', q: 0.6, attack: 0.3, delay: 0.2 }),
  ],
}

/** The sound of a breakable part reaching break stage `stage` (fortress-visuals `breakStage`); null for stage 0. */
export function breakCue(id: string, stage: number): SiegeCue | null {
  if (stage <= 0) return null
  if (id === 'throne') return 'throne'
  if (id.startsWith('palisade')) return stage >= 3 ? 'burn' : 'splinter'
  if (id.startsWith('weak')) return 'collapse'
  return 'splinter' // the gates
}

/** How a cue's layers scale with size (1 normal): louder by the square root, longer, and lower when bigger. */
export function siegeScale(size: number): { gain: number; dur: number; pitch: number } {
  const k = Math.min(2, Math.max(0.3, size))
  return { gain: Math.sqrt(k), dur: k, pitch: 1 / (0.75 + 0.25 * k) }
}

/** Voices a cue starts (copies counted), so the mixer's budget can be checked. */
export function siegeVoices(cue: SiegeCue): number {
  return SIEGE_SFX[cue].reduce((n, l) => n + (l.count ?? 1), 0)
}
