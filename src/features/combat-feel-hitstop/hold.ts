// Holds the world still for a moment through a hook of the game's that does just that: `freezeSim` in a match (a press waits
// for the next step of the fight) and `cityHold` in the walkable city. Others use the same two (the city's stations, the
// scripts in tools/), so while this is mounted the hook is listened to: what somebody else holds stays held.
type Hook = (on: boolean) => void
type Hooks = Record<string, unknown>

export class Holder {
  private readonly hooks: Hooks
  private readonly name: string
  private readonly own: Hook | null
  private theirs = false
  private held = false

  constructor(hooks: Hooks | undefined, name: string) {
    this.hooks = hooks ?? {}
    this.name = name
    const own = this.hooks[name]
    this.own = typeof own === 'function' ? (own as Hook) : null
    if (this.own) this.hooks[name] = this.listen
  }

  private readonly listen: Hook = (on) => {
    this.theirs = on
    this.apply()
  }

  /** Somebody else has the world standing still. */
  get taken(): boolean {
    return this.theirs
  }

  set(on: boolean): void {
    if (on === this.held) return
    this.held = on
    this.apply()
  }

  private apply(): void {
    this.own?.call(this.hooks, this.theirs || this.held)
  }

  dispose(): void {
    this.set(false)
    // (somebody may listen on top of this by now: theirs stays, and goes on through ours)
    if (this.own && this.hooks[this.name] === this.listen) this.hooks[this.name] = this.own
  }
}
