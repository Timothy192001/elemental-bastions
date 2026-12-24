// What the loading screen says while the city is built. Pure.

export const TIPS: readonly string[] = [
  'Climb the ramparts to fire elemental wall cannons during a siege.',
  'Use the Orders button to switch your army between Hold Ramparts and Forward Sally.',
  'Visit the Training Ground to add new soldiers to your army.',
  'The Blacksmith forges weapons and gear for your hero.',
  'The War Gate asks one question: attack a rival base, or defend your own?',
  'Stone holds the line with high Defense and Strength, but gives up Agility.',
  'Tide outlasts its foes with high Health and Recovery, but has less raw Power.',
  'Flame strikes hardest of all, but is the slowest to recover.',
  'Gale is the quickest on its feet. Do not let it be pinned down.',
]

/** The line under the bar when the caller names no stage: the last one whose share has been reached. */
export const STAGES: readonly (readonly [from: number, line: string])[] = [
  [0, 'Opening the gates'],
  [0.12, 'Raising the ramparts'],
  [0.3, 'Laying the streets'],
  [0.48, 'Lighting the forges'],
  [0.64, 'Mustering the garrison'],
  [0.8, 'Waking the elements'],
  [0.94, 'Taking the walls'],
  [1, 'The city stands'],
]

export function stageFor(share: number): string {
  let line = STAGES[0][1]
  for (const [from, text] of STAGES) if (share >= from) line = text
  return line
}

/** The bar never runs backwards, and nonsense leaves it where it is. */
export function nextShare(shown: number, asked: number): number {
  return Number.isFinite(asked) ? Math.max(shown, Math.min(1, asked)) : shown
}

/** Tips in an order that begins somewhere else each time (`start` 0..1). */
export function tipAt(tips: readonly string[], start: number, turn: number): string {
  if (tips.length === 0) return ''
  return tips[(Math.floor(start * tips.length) + turn) % tips.length]
}
