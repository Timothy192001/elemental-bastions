// Small checks for tables of plain data. A check gets a value and says what is wrong with it, one line per problem; an
// empty list means it is fine. Nothing here throws, so one bad entry shows every mistake in it at once. Pure.

export type Check = (value: unknown, path: string) => string[]

/** One check per field of `T`. A field added to `T` that nobody checks is a type error in the table's own file. */
export type Schema<T> = { readonly [K in keyof T]-?: Check }

const show = (v: unknown): string => (typeof v === 'string' ? `'${v}'` : Array.isArray(v) ? 'a list' : v !== null && typeof v === 'object' ? 'an object' : String(v))
const wants = (what: string) => (v: unknown, path: string): string[] => [`${path}: ${show(v)} is not ${what}`]
const when = (ok: (v: unknown) => boolean, what: string): Check => (v, path) => (ok(v) ? [] : wants(what)(v, path))
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export const number = (min = -Infinity, max = Infinity): Check => when((v) => isNumber(v) && v >= min && v <= max, `a number from ${min} to ${max}`)
export const whole = (min = 0, max = Infinity): Check => when((v) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max, `a whole number from ${min} to ${max}`)
/** More than nothing. */
export const positive: Check = when((v) => isNumber(v) && v > 0, 'a number above 0')
export const flag: Check = when((v) => typeof v === 'boolean', 'true or false')
export const text = (most = 120): Check => when((v) => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= most, `a text of 1 to ${most} letters without spaces round it`)
export const color: Check = whole(0, 0xffffff)
/** `lower-case-with-dashes`. */
export const slug: Check = when((v) => typeof v === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v), 'an id like stone-wall')
export const oneOf = (values: readonly unknown[]): Check => when((v) => values.includes(v), `one of ${values.join(', ')}`)

export const optional = (check: Check): Check => (v, path) => (v === undefined ? [] : check(v, path))
export const orNull = (check: Check): Check => (v, path) => (v === null ? [] : check(v, path))
export const list = (check: Check, least = 0): Check => (v, path) => {
  if (!Array.isArray(v) || v.length < least) return wants(`a list of ${least} or more`)(v, path)
  return v.flatMap((item, i) => check(item, `${path}[${i}]`))
}
/** Two numbers, the smaller one first. */
export const span = (min: number, max = Infinity): Check => (v, path) => {
  if (!Array.isArray(v) || v.length !== 2) return wants('two numbers')(v, path)
  const wrong = v.flatMap((n, i) => number(min, max)(n, `${path}[${i}]`))
  return wrong.length || v[0] < v[1] ? wrong : [`${path}: ${v[0]} is not below ${v[1]}`]
}

/** An object with exactly these fields: a misspelt one is found too. */
export function shape<T extends object>(schema: Schema<T>): Check {
  return (v, path) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return wants('an object')(v, path)
    const o = v as Record<string, unknown>
    const known = schema as Readonly<Record<string, Check>>
    return [
      ...Object.keys(known).flatMap((k) => known[k](Object.hasOwn(o, k) ? o[k] : undefined, `${path}.${k}`)),
      ...Object.keys(o).filter((k) => !Object.hasOwn(known, k)).map((k) => `${path}.${k}: nobody knows this field`),
    ]
  }
}

/**
 * A whole table: every entry against `check`, no id twice, and then, for the entries that are sound, `also`: what only
 * makes sense between two fields. Paths read `trap 'ember-pit'.cost.gold`.
 */
export function checkTable<T extends { readonly id: string }>(what: string, entries: readonly T[], check: Check, also?: (entry: T, path: string) => string[]): string[] {
  const seen = new Set<unknown>()
  return entries.flatMap((e, i) => {
    const id: unknown = (e as T | null)?.id
    const path = typeof id === 'string' ? `${what} '${id}'` : `${what} ${i}`
    const wrong = check(e, path)
    if (!wrong.length && also) wrong.push(...also(e, path))
    if (id !== undefined && seen.has(id)) wrong.push(`${path}: this id is there twice`)
    seen.add(id)
    return wrong
  })
}

/** Finds an entry by its id; undefined when there is none. */
export function lookup<T extends { readonly id: string }>(entries: readonly T[]): (id: string) => T | undefined {
  const by = new Map(entries.map((e) => [e.id, e]))
  return (id) => by.get(id)
}
