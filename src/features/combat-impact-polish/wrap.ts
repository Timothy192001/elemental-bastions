// Stands before one of the game's own methods while the plugin is mounted, and steps aside when it goes.

/** `of`: a class's prototype, or one object. `make` is given the method as it was and returns what takes its place, which calls
 *  it itself. `on()` is false once the plugin has gone: somebody may have wrapped it again after us, and then theirs goes on
 *  through ours. */
export function around<T extends object, K extends keyof T>(of: T, name: K, make: (own: T[K], on: () => boolean) => T[K]): () => void {
  const had = Object.prototype.hasOwnProperty.call(of, name)
  const own = of[name]
  let live = true
  const mine = make(own, () => live)
  of[name] = mine
  return () => {
    live = false
    if (of[name] !== mine) return
    if (had) of[name] = own
    else delete (of as Partial<T>)[name]
  }
}
