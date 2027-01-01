// The four loading cinematics as data: what each is called, its colours, its beats and its lines. Pure.
//
// Every scene is one exchange on the faction's own ramparts, told in the same order: the foe strikes, the hero wards it
// off, gathers the element, and answers. `choreography.ts` moves the two fighters by these beats, `cinematicShaders.ts`
// draws them.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'

/** When things happen in a scene (s from its start). */
export interface CinematicBeats {
  /** the foe's blow leaves their hands, and meets the ward */
  foeLoose: number
  foeHit: number
  /** the hero draws the element in, lets it go, and it lands */
  gather: number
  loose: number
  hit: number
  /** the scene has come to rest, and it begins again at `loop` */
  rest: number
  loop: number
}

export interface CinematicScene {
  faction: FactionId
  /** the headline, unless the host gives the city's own name */
  title: string
  kicker: string
  /** who the hero is fighting */
  foe: FactionId
  beats: CinematicBeats
  /** the painted sky: up before the first frame is drawn, and all there is without WebGL2 (top, middle, horizon, ground) */
  backdrop: readonly [string, string, string, string]
  /** the bar and the kicker */
  accent: string
  /** what is being done, by how far loading has come */
  stages: readonly (readonly [from: number, line: string])[]
}

export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`

const scene = (faction: FactionId, rest: Omit<CinematicScene, 'faction' | 'accent'>): CinematicScene => ({
  faction,
  accent: hex(FACTION_COLORS[faction].accent),
  ...rest,
})

export const CINEMATIC_SCENES: Readonly<Record<FactionId, CinematicScene>> = {
  flame: scene('flame', {
    title: 'The Ember Breach',
    kicker: 'Flame city',
    foe: 'tide',
    beats: { foeLoose: 0.9, foeHit: 1.55, gather: 2.2, loose: 3.7, hit: 4.35, rest: 6.6, loop: 8 },
    backdrop: ['#0d0608', '#38100f', '#b2401a', '#0a0506'],
    stages: [
      [0, 'Opening the ember gate'],
      [0.15, 'Raising the black walls'],
      [0.35, 'Filling the lava channels'],
      [0.55, 'Stoking the forges'],
      [0.75, 'Calling the garrison to the walls'],
      [0.92, 'Lighting the braziers'],
      [1, 'The city burns bright'],
    ],
  }),
  tide: scene('tide', {
    title: 'The Winter Tide',
    kicker: 'Tide city',
    foe: 'flame',
    beats: { foeLoose: 0.8, foeHit: 1.5, gather: 2.1, loose: 3.4, hit: 4.7, rest: 7, loop: 8.4 },
    backdrop: ['#040a18', '#0d2a4c', '#5d9cc0', '#040810'],
    stages: [
      [0, 'Breaking the harbour ice'],
      [0.15, 'Raising the frost walls'],
      [0.35, 'Filling the canals'],
      [0.55, 'Lighting the lanterns'],
      [0.75, 'Calling the garrison to the walls'],
      [0.92, 'Turning the tide'],
      [1, 'The harbour is open'],
    ],
  }),
  stone: scene('stone', {
    title: 'The Waking Wall',
    kicker: 'Stone city',
    foe: 'gale',
    beats: { foeLoose: 0.9, foeHit: 1.6, gather: 2.3, loose: 3.6, hit: 4.6, rest: 6.8, loop: 8.2 },
    backdrop: ['#0b1110', '#33402c', '#c08a45', '#080a07'],
    stages: [
      [0, 'Drawing the great bolts'],
      [0.15, 'Setting the foundation stones'],
      [0.35, 'Laying the streets'],
      [0.55, 'Heating the anvils'],
      [0.75, 'Calling the garrison to the walls'],
      [0.92, 'Waking the mountain'],
      [1, 'The city stands'],
    ],
  }),
  gale: scene('gale', {
    title: 'The Sky Rampart',
    kicker: 'Gale city',
    foe: 'stone',
    beats: { foeLoose: 0.8, foeHit: 1.55, gather: 2.1, loose: 3.4, hit: 4.1, rest: 6.4, loop: 7.8 },
    backdrop: ['#1c3050', '#6a86a6', '#f0cfa6', '#121a26'],
    stages: [
      [0, 'Parting the clouds'],
      [0.15, 'Raising the cliff walls'],
      [0.35, 'Hanging the bridges'],
      [0.55, 'Ringing the wind bells'],
      [0.75, 'Calling the garrison to the walls'],
      [0.92, 'Loosing the banners'],
      [1, 'The sky is clear'],
    ],
  }),
}

/** The line for a share: the last one reached. */
export function stageFor(scene: CinematicScene, share: number): string {
  let line = scene.stages[0][1]
  for (const [from, text] of scene.stages) if (share >= from) line = text
  return line
}

export interface SceneMoment {
  /** the foe's blow: how far along its way (0..1), and how strong */
  foeHead: number
  foePower: number
  ward: number
  gather: number
  /** the hero's answer: how far along its way (0..1), and how strong */
  head: number
  power: number
  /** the light of it landing, and seconds since */
  hit: number
  hitAge: number
  shake: number
}

const step = (a: number, b: number, t: number): number => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

/** What each element is doing at `time` (any number of seconds; a scene repeats). */
export function momentAt({ beats: b }: CinematicScene, time: number): SceneMoment {
  const t = ((time % b.loop) + b.loop) % b.loop
  const line = (from: number, to: number) => Math.max(0, Math.min(1, (t - from) / (to - from)))
  const age = (since: number) => (t < since ? 99 : t - since)
  const hitAge = age(b.hit)
  const wardAge = age(b.foeHit)
  return {
    foeHead: line(b.foeLoose, b.foeHit),
    foePower: step(b.foeLoose - 0.35, b.foeLoose, t) * (1 - step(b.foeHit, b.foeHit + 0.3, t)),
    ward: step(b.foeLoose - 0.05, b.foeHit - 0.15, t) * (1 - step(b.foeHit + 0.25, b.gather + 0.3, t)),
    gather: step(b.gather, b.loose - 0.1, t) * (1 - step(b.loose, b.hit, t)),
    head: line(b.loose, b.hit),
    power: step(b.loose - 0.1, b.loose + 0.12, t) * (1 - step(b.hit + 0.9, b.rest, t)),
    hit: step(b.hit - 0.05, b.hit + 0.04, t) * Math.exp(-Math.max(0, t - b.hit) * 1.9) * (1 - step(b.rest, b.loop, t)),
    hitAge,
    shake: Math.exp(-hitAge * 3.2) + 0.35 * Math.exp(-wardAge * 5),
  }
}
