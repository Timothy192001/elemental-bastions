/**
 * What a body can play of character-forge's export, and how to say it (motion-loader.ts loads it, tools/forge/check.ts
 * prints it): the manifest held against the clips that are really there, which clip plays which of the 100 roles, how
 * many of them are real, and the export's clips the way the bending moves' timing takes them. Pure; tested in
 * motion-loader.test.ts.
 */
import { wholeParts } from './motion-fallback.ts'
import type { Drop, DropFile } from './motion-files.ts'
import { fileMeant, fitManifest, rolesFrom, type FoundClips, type RolePick } from './motion-manifest.ts'
import type { PlanClip } from './motion-plans.ts'
import { ROLES, extraFor, roleById, type ExtraId, type RoleId } from './motion-roles.ts'
import type { Manifest } from './motion-types.ts'

export interface Kit {
  /** every clip of its packs and of its own file, by its exact name, with its role and its real length */
  manifest: Manifest
  picks: RolePick
  /** the roles an exported clip plays (a one-piece move plays all of its parts) */
  real: ReadonlySet<RoleId>
}

const found = (f: DropFile): FoundClips => ({ file: f.path, clips: f.info.clips.map(([name, seconds]) => ({ name, seconds })) })

/** The roles played by an export with these clips: what motion-library.ts would answer `real` to. */
export function realRoles(picks: RolePick, names: Iterable<string>): Set<RoleId> {
  const out = new Set(picks.roles.keys())
  for (const n of names) for (const r of wholeParts(n) ?? []) out.add(r)
  return out
}

/**
 * What one body plays: the packs and the clips in its own file (`file`; none for the game's own captains). What the
 * manifest says of other characters' clips is left out.
 */
export function kitFor(drop: Drop, file: DropFile | null, packs: readonly DropFile[] = drop.packs): Kit {
  const bodies = drop.characters.flatMap((c) => c.files)
  const all = [...packs, ...bodies]
  const others = (name: string): boolean => {
    const f = fileMeant(name, all, (x) => x.path)
    return !!f && f !== file && bodies.includes(f)
  }
  const has = [...packs, ...(file ? [file] : [])].filter((f) => f.info.clips.length).map(found)
  const mine = drop.manifest.clips.filter((c) => !c.file || !others(c.file))
  const m = fitManifest({ ...drop.manifest, clips: mine, notes: [] }, has)
  const names = [...new Set(has.flatMap((f) => f.clips.map((c) => c.name)))]
  const picks = rolesFrom(m, names)
  return { manifest: { ...m, clips: m.clips.map((c) => ({ ...c, role: picks.by.get(c.name) ?? null })) }, picks, real: realRoles(picks, names) }
}

/** Everything worth telling the people who made the export, in plain lines: about all of it, whoever plays it. */
export function kitNotes(drop: Drop, kit: Kit): string[] {
  const all = [...drop.packs, ...drop.characters.flatMap((c) => c.files.slice(0, 1))].filter((f) => f.info.clips.length).map(found)
  return [...new Set([...drop.notes, ...fitManifest(drop.manifest, all).notes, ...kit.picks.notes])]
}

/** Which files to fetch first: the ones with the most of what any fight shows, then this body's own bending. */
export function packOrder(packs: readonly DropFile[], kit: Kit, bends: readonly string[]): DropFile[] {
  const role = new Map(kit.manifest.clips.map((c) => [c.name, c.role]))
  const worth = (f: DropFile): number =>
    f.info.clips.reduce((n, [name]) => {
      const r = role.get(name)
      if (!r) return n
      const group = roleById(r)!.group
      return n + (group === 'move' || group === 'defend' ? 3 : bends.length === 0 || bends.includes(r.split('.')[0]) ? 2 : 0.1)
    }, 0)
  return packs.map((f) => ({ f, w: worth(f) })).sort((a, b) => b.w - a.w).map((x) => x.f)
}

export interface Said {
  /** the body's name, or null when the captains play on */
  body: string | null
  /** there are characters, none of them fetched yet */
  waiting?: boolean
  /** why the character that was dropped in cannot be worn */
  trouble: string | null
  /** other characters that were dropped in beside it */
  others: readonly string[]
  packs: number
  /** files that could not be used */
  left: number
  real: number
  /** something the player should know about the body (too heavy, was turned) */
  extra?: string
}

const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

/** One plain line for the setup row: "V68 and 4 packs: 96 of the 100 moves are real, 4 use stand-ins". */
export function sayForge(s: Said): string {
  const all = ROLES.length
  const packs = s.packs ? [`${s.packs} ${s.packs === 1 ? 'pack' : 'packs'}`] : []
  const who = list([...(s.body ? [s.body] : []), ...s.others, ...packs])
  const out: string[] = []
  if (s.trouble) out.push(`Not used: ${s.trouble}`)
  if (who) {
    const moves = s.real === all ? `all ${all} moves are real` : s.real ? `${s.real} of the ${all} moves are real, ${all - s.real} use stand-ins` : `all ${all} moves use stand-ins`
    out.push(`${who}${s.body || s.waiting ? '' : ` on the game's samurai`}: ${moves}${s.trouble || s.left || s.extra ? '.' : ''}`)
  }
  if (s.extra) out.push(s.extra.trim())
  if (s.left) out.push(`${s.left} ${s.left === 1 ? 'file was' : 'files were'} left out.`)
  return out.join(' ')
}

/** The export's clips as the bending moves' timing takes them (`bookFrom`). `path`: where a clip carries the body. */
export function planClips(kit: Kit, path: (name: string, role: RoleId | ExtraId) => PlanClip['path'] = () => undefined): PlanClip[] {
  return kit.manifest.clips.flatMap((c): PlanClip[] => {
    const extra = c.role ? null : extraFor(c.name)
    if (!(c.role ?? extra) || !c.seconds) return []
    return [{ name: c.name, role: c.role, extra, seconds: c.seconds, fx: c.fx, hit: c.hit, cancel: c.cancel, combo: c.combo, stamina: c.stamina, cooldown: c.cooldown, shake: c.shake, hitStop: c.hitStop, path: path(c.name, (c.role ?? extra)!) }]
  })
}
