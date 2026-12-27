// Runs something after a method of the game's has run, and puts the method back when it is no longer wanted. For what happens
// now and then: on a path that runs every frame the list of arguments made here would be garbage (register.ts writes those out).
type AnyFn = (...args: never[]) => unknown

export function after<T extends object, K extends keyof T>(on: T, name: K, tell: (self: T, ...args: Parameters<Extract<T[K], AnyFn>>) => void): () => void {
  const had = Object.prototype.hasOwnProperty.call(on, name)
  const own = on[name] as unknown as (...args: unknown[]) => unknown
  let live = true
  const mine = function (this: T, ...args: unknown[]): unknown {
    const result = own.apply(this, args)
    if (live) tell(this, ...(args as Parameters<Extract<T[K], AnyFn>>))
    return result
  }
  on[name] = mine as unknown as T[K]
  return () => {
    live = false
    // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
    if ((on[name] as unknown) !== mine) return
    if (had) on[name] = own as unknown as T[K]
    else delete (on as Partial<T>)[name]
  }
}
