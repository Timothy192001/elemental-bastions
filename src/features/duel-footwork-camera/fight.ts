// The fight as the camera needs it: who stands on the other side, who winds up a heavy blow, and what is solid. No hook
// tells this without making new objects each time, so four functions the game calls anyway are listened to while the
// feature is on. Each goes on to the original first, and is put back unless somebody has wrapped it after us.
// (an older name of the game's; it goes no further than this line)
import { BendRunner as MoveRunner } from '../../game/bending-run.ts'
import { CombatRunner, type CombatHost, type CombatUnit } from '../../game/combat-run.ts'
import { HEAVY } from '../../game/heavy.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { Input } from '../../game/input.ts'
import { FOOTWORK, type Body, type Post } from './rules.ts'

type AnyFn = (this: never, ...args: never[]) => unknown

/** Runs `after` once `proto[name]` has run, with what it was called on, its arguments and its result. */
export function listen<T extends object, K extends keyof T>(proto: T, name: K, after: (self: T, args: Parameters<Extract<T[K], AnyFn>>, result: ReturnType<Extract<T[K], AnyFn>>) => void): () => void {
  const own = proto[name] as unknown as (...args: unknown[]) => unknown
  const mine = function (this: T, ...args: unknown[]): unknown {
    const result = own.apply(this, args)
    after(this, args as never, result as never)
    return result
  }
  proto[name] = mine as unknown as T[K]
  return () => {
    if ((proto[name] as unknown) === mine) proto[name] = own as unknown as T[K]
  }
}

type SolidAt = (kind: 'sign', half: number, x: number, z: number) => boolean

export class Fight {
  readonly foes: Body[] = []
  /** the player's own blow, 0..1, and seconds since a foe near them began a heavy (-1: none) */
  charge = 0
  threat = -1
  private host: CombatHost | null = null
  private runner: MoveRunner | null = null
  private input: Input | null = null
  /** the walls somebody has raised, as round posts with a top */
  posts: readonly Post[] = []
  private held = -1
  private readonly off: (() => void)[]

  constructor() {
    this.off = [
      listen(CombatRunner.prototype, 'update', (self) => {
        this.host = (self as unknown as { host: CombatHost }).host
      }),
      listen(CombatRunner.prototype, 'event', (self, [kind, by, , note]) => {
        if (kind === 'heavy' && note === 'neutral') this.heavy((self as unknown as { host: CombatHost }).host, by)
      }),
      listen(MoveRunner.prototype, 'walls', (self, _args, posts) => {
        this.runner = self
        this.posts = posts
      }),
      listen(Input.prototype, 'sample', (self) => {
        this.input = self
      }),
    ]
  }

  private heavy(host: CombatHost, by: number): void {
    const me = host.player()
    if (!me) return
    if (by === me.id) {
      this.held = 0
      return
    }
    // (`units` lends its list: nothing of it is kept)
    for (const u of host.units()) if (u.id === by && host.foe(me.faction, u.faction) && Math.hypot(u.x - me.x, u.z - me.z) < FOOTWORK.braceIn) this.threat = 0
  }

  /** Once a frame, before the camera is placed. */
  step(dt: number): void {
    const { host, foes } = this
    let me: CombatUnit | null = null
    let n = 0
    if (host) {
      const all = host.units()
      for (const u of all) if (u.player) me = u
      if (me?.alive)
        for (const u of all) {
          if (!u.alive || u.player || !host.foe(me.faction, u.faction)) continue
          const f = (foes[n] ??= { x: 0, z: 0 })
          f.x = u.x
          f.z = u.z
          n++
        }
    }
    foes.length = n
    if (this.threat >= 0 && (this.threat += dt) > FOOTWORK.braceFor) this.threat = -1
    if (this.held >= 0) {
      this.held += dt
      if (!this.input?.heavy || !me?.alive || me.staggered || this.held > HEAVY.autoRelease) this.held = -1
    }
    const move = chargeNow.match
    this.charge = !me?.alive ? 0 : Math.max(move.on ? move.level : 0, this.held > 0 ? Math.min(1, this.held / FOOTWORK.wound) : 0)
  }

  /** The arena's own stones stand there. Nothing known: all of it is solid, and the camera stays the game's. */
  readonly solid = (x: number, z: number, pad: number): boolean => {
    const at = (this.runner as unknown as { open: { solid: SolidAt } | null } | null)?.open?.solid
    if (!at) return true
    // (asks for a point: the camera's width is felt round it. This kind and width stop at everything.)
    if (at('sign', 0.4, x, z)) return true
    const d = pad * Math.SQRT1_2
    return at('sign', 0.4, x + pad, z) || at('sign', 0.4, x - pad, z) || at('sign', 0.4, x, z + pad) || at('sign', 0.4, x, z - pad)
      || at('sign', 0.4, x + d, z + d) || at('sign', 0.4, x - d, z + d) || at('sign', 0.4, x + d, z - d) || at('sign', 0.4, x - d, z - d)
  }

  /** A match has ended: nothing of it is kept. */
  clear(): void {
    this.foes.length = 0
    this.host = this.runner = null
    this.posts = []
    this.charge = 0
    this.threat = this.held = -1
  }

  dispose(): void {
    for (const off of this.off) off()
    this.clear()
  }
}
