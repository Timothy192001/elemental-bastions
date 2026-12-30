// Does a hero who slows down in the base still run (pure)? README.md.

export const RUN_ON = {
  /** the legs run on down to this; from here the body's own way of coming to a stand slides least (m/s) */
  from: 4.6,
  /** slowing harder than this is a stop, not an easing off (m/s each second; the walker eases by 9.5 and brakes by 27) */
  brake: 16,
} as const

/** `was`, `now`: speeds over the ground, a frame of `dt` seconds apart. */
export function runsOn(was: number, now: number, dt: number): boolean {
  return now > RUN_ON.from && now < was && was - now < RUN_ON.brake * dt
}
