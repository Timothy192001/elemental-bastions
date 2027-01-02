// The numbers of one continuous front (pure: no page, no Three). An attack on a base at the War Gate is one battle from the
// first step out of the camp to the Citadel: nobody is held back to arrive in a numbered batch, and nothing on the screen
// counts batches. What was a batch every so many seconds is the same men, one or two at a time, as often as that adds up to.

/** Every number this feature has. */
export const FLOW = {
  /** Inside the walls the attackers' reserve came four at a time every 15 s, the garrison's relief two every 25 s: here the
   *  same men a second come one at a time (so neither side is stronger for it), the first of them sooner. */
  reserve: { each: 1, every: 3.75, first: 1.5 },
  relief: { each: 1, every: 12.5, first: 9 },
  /** s the fight stands still while the wall comes down (the siege's own is 4): long enough to see it fall and cheer. */
  breach: 2,
  /** Where a man of the reserve inside is first seen: so far before the wall's face, beside the breach, so that he comes in
   *  through it instead of standing up out of the Gate Court's stones. m. */
  walkIn: { back: 9, rank: 1.3, gap: 2 },
  /** The enemy's champion is one of the garrison from the first moment, as tall as a man (m; a soldier is about 1.8), and its
   *  health and blows are this share of the giant's that came with the third wave. It stands in the way for the whole
   *  fight before the wall instead of its last minute, and a man's arm is not a giant's (lab/balance.ts, 2 seeds a
   *  pairing at 800 trophies: waves 21/24 won, 150 s; continuous at 0.8 / 1 17/24, 172 s; at 0.4 / 0.4 20/24, 158 s). */
  champion: { tall: 1.92, hp: 0.4, damage: 0.4 },
} as const

/** What the announcer says, each once in a siege. Never a word of counting. */
export const SAID = {
  march: 'Fresh squads march up from the camp to the front.',
  breach: 'Our reserves follow through the breach.',
} as const
export type Said = keyof typeof SAID

/** How far an attack came, for the end card: the ground it took. `stage` 0 the field, 1 the wall, 2 the Plaza, 3 all of it. */
export function groundTaken(won: boolean, breached: boolean, plaza: boolean): { label: string; value: string } {
  // The portrait result strip gives each value about 95 px and forbids wrapping.
  const value = won ? 'Base' : plaza ? 'Plaza' : breached ? 'Wall' : 'Field'
  return { label: 'Ground taken', value }
}

/** The line under an attack's last word, by how far it came. */
export function attackVerdict(won: boolean, breached: boolean, plaza: boolean): string {
  if (won) return 'The base is taken'
  return plaza ? 'Stopped at the Citadel' : breached ? 'Stopped at the Plaza' : 'Stopped before the wall'
}

/** What a stage taken is called on the banner that tells of it (`n` 1 the wall, 2 the Plaza, 3 the Citadel). */
export function takenTitle(n: number): string {
  return n <= 1 ? 'The wall is broken' : n === 2 ? 'The Plaza is taken' : 'The Citadel is taken'
}

/** Does this text count batches? (What the checks look for on the page and in the announcer.) */
export const counts = (text: string): boolean => /\bwaves?\b/i.test(text)
