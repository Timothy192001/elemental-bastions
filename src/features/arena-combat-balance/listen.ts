// Two ways to stand beside a function of the game's while the feature is on; both are undone by what they return, unless
// somebody else wrapped the same function after us.
type AnyFn = (...args: never[]) => unknown
type Args<F> = Parameters<Extract<F, AnyFn>>
type Result<F> = ReturnType<Extract<F, AnyFn>>

/** Puts `make(own)` in the place of `target[name]`. */
export function around<T extends object, K extends keyof T>(target: T, name: K, make: (own: (self: T, args: Args<T[K]>) => Result<T[K]>) => (self: T, args: Args<T[K]>) => Result<T[K]>): () => void {
  const had = Object.prototype.hasOwnProperty.call(target, name)
  const own = target[name] as unknown as (...args: unknown[]) => unknown
  const run = make((self, args) => own.apply(self, args) as Result<T[K]>)
  const mine = function (this: T, ...args: unknown[]): unknown {
    return run(this, args as Args<T[K]>)
  }
  target[name] = mine as unknown as T[K]
  return () => {
    if ((target[name] as unknown) !== mine) return
    if (had) target[name] = own as unknown as T[K]
    else delete target[name]
  }
}

/** Runs `after` once `target[name]` has run. */
export const follow = <T extends object, K extends keyof T>(target: T, name: K, after: (self: T, args: Args<T[K]>, result: Result<T[K]>) => void): (() => void) =>
  around(target, name, (own) => (self, args) => {
    const result = own(self, args)
    after(self, args, result)
    return result
  })
