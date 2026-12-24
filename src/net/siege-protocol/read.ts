// Small readers for untrusted JSON: each gives a safe copy of what it was asked to read, or undefined when it is not
// one. Fields nobody asked for are left behind. The types make sure that no field of a message is forgotten.

export type Obj = Record<string, unknown>
export type Read<T> = (v: unknown) => T | undefined
/** A field that may be left out. */
export interface Opt<T> { opt: Read<T> }

/** One reader for every field. */
export type Shape<T> = { [K in keyof T]-?: undefined extends T[K] ? Opt<Exclude<T[K], undefined>> : Read<T[K]> }

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

export const opt = <T>(r: Read<T>): Opt<T> => ({ opt: r })
export const orNull = <T>(r: Read<T>): Read<T | null> => (v) => (v === null ? null : r(v))

export const flag: Read<boolean> = (v) => (typeof v === 'boolean' ? v : undefined)
export const num = (min: number, max: number): Read<number> => (v) =>
  typeof v === 'number' && v >= min && v <= max ? v : undefined
export const int = (min: number, max: number = Number.MAX_SAFE_INTEGER): Read<number> => (v) =>
  Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : undefined
export const text = (pattern: RegExp): Read<string> => (v) => (typeof v === 'string' && pattern.test(v) ? v : undefined)

/** One of a fixed set of words; the record has to name them all. */
export function word<T extends string>(all: Readonly<Record<T, true>>): Read<T> {
  return (v) => (typeof v === 'string' && Object.hasOwn(all, v) ? (v as T) : undefined)
}

export function obj<T>(shape: Shape<T>, sound?: (v: T) => boolean): Read<T> {
  const fields = Object.entries(shape) as [string, Read<unknown> | Opt<unknown>][]
  return (v) => {
    if (!isObj(v)) return undefined
    const out: Obj = {}
    for (const [key, r] of fields) {
      const raw = Object.hasOwn(v, key) ? v[key] : undefined
      if (typeof r !== 'function' && raw === undefined) continue
      const got = typeof r === 'function' ? r(raw) : r.opt(raw)
      if (got === undefined) return undefined
      out[key] = got
    }
    return !sound || sound(out as T) ? (out as T) : undefined
  }
}

/** A list of `min` to `max`; with `key`, no two may share it. */
export function list<T>(r: Read<T>, max: number, min = 0, key?: (v: T) => unknown): Read<T[]> {
  return (v) => {
    if (!Array.isArray(v) || v.length < min || v.length > max) return undefined
    const out: T[] = []
    for (const raw of v) {
      const got = r(raw)
      if (got === undefined) return undefined
      out.push(got)
    }
    return key && new Set(out.map(key)).size !== out.length ? undefined : out
  }
}

type Tagged<D extends string> = { [K in D]: string }
/** The fields of each kind of a union, by the word in its `tag`. */
export type Kinds<M extends Tagged<D>, D extends string> = { [K in M[D]]: Shape<Omit<Extract<M, { [P in D]: K }>, D>> }

export function kinds<M extends Tagged<D>, D extends string>(tag: D, table: Kinds<M, D>): Read<M> {
  const readers = new Map<unknown, Read<unknown>>()
  for (const [kind, shape] of Object.entries(table)) {
    const same: Read<string> = (v) => (v === kind ? kind : undefined)
    readers.set(kind, obj({ ...(shape as object), [tag]: same } as unknown as Shape<Obj>))
  }
  return (v) => (isObj(v) ? (readers.get(v[tag])?.(v) as M | undefined) : undefined)
}
