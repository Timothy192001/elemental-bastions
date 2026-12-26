// Stands beside a function of the game's that runs every tick. `follow` (arena-combat-balance) does the same for the rare
// ones; it gathers the arguments into a new array on each call, and these are called sixty times a second.
type Fn = (this: unknown, a: unknown, b: unknown, c: unknown, d: unknown) => unknown

/** Runs `after` once `target[name]` (four arguments at most) has run. Undone by what it returns, unless wrapped again since. */
export function beside<T extends object, K extends keyof T, A>(target: T, name: K, after: (self: T, a: A, b: unknown, c: unknown) => void): () => void {
  const had = Object.prototype.hasOwnProperty.call(target, name)
  const own = target[name] as unknown as Fn
  const mine: Fn = function (a, b, c, d) {
    const result = own.call(this, a, b, c, d)
    after(this as T, a as A, b, c)
    return result
  }
  target[name] = mine as unknown as T[K]
  return () => {
    if ((target[name] as unknown) !== mine) return
    if (had) target[name] = own as unknown as T[K]
    else delete target[name]
  }
}
