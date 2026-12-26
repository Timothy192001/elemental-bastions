// Runs something after a method of the game's has run, and puts the method back when it is no longer wanted.
type AnyFn = (...args: never[]) => unknown
type Args<T, K extends keyof T> = Parameters<Extract<T[K], AnyFn>>

type After<T, K extends keyof T, B> = (self: T, args: Args<T, K>, result: ReturnType<Extract<T[K], AnyFn>>, before: B) => void

export const follow = <T extends object, K extends keyof T>(proto: T, name: K, after: After<T, K, void>): (() => void) => around(proto, name, () => undefined, after)

/** `before` looks at things as they still are; what it returns is handed to `after`. */
export function around<T extends object, K extends keyof T, B>(proto: T, name: K, before: (self: T, args: Args<T, K>) => B, after: After<T, K, B>): () => void {
  const own = proto[name] as unknown as (...args: unknown[]) => unknown
  let on = true
  const mine = function (this: T, ...args: unknown[]): unknown {
    if (!on) return own.apply(this, args)
    const was = before(this, args as never)
    const result = own.apply(this, args)
    if (on) after(this, args as never, result as never, was)
    return result
  }
  proto[name] = mine as unknown as T[K]
  return () => {
    on = false
    // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
    if ((proto[name] as unknown) === mine) proto[name] = own as unknown as T[K]
  }
}
