// Everything earned, kept twice: Stage 2 stores its profile, and this copies it (with the saved defense) into the whole
// save of EB 4.8, which is checked against damage, has the save before it, and can be taken along as a backup code.
import { DEFENSE_KEY } from '../../defense-async/index.ts'
import { loadBasesSave, writeBasesSave } from '../../factions/save/index.ts'
import { basesPart, importBackup, loadSave, updateSave, type BackupRead, type GameSave } from '../../save/index.ts'

/** Stage 2's own entry (`stage2/profile.ts` PROFILE_KEY); whatever is in it is made safe when it is read there. */
export const PROFILE_KEY = 'elemental-bases-progress-v1'
const PARTS = { profile: PROFILE_KEY, defense: DEFENSE_KEY } as const
type Part = keyof typeof PARTS
const NAMES = Object.keys(PARTS) as Part[]

function get(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function put(key: string, v: unknown): void {
  try {
    if (v === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* the device keeps nothing: it lasts until the page closes */
  }
}
/** What a text holds; undefined when there is none or it is damaged. */
function read(text: string | null): unknown {
  try {
    const v: unknown = JSON.parse(text ?? 'null')
    return typeof v === 'object' && v !== null ? v : undefined
  } catch {
    return undefined
  }
}

let last = ''

/** Copies what changed since the last time. True if there was anything to copy. */
export function mirror(): boolean {
  const small = loadBasesSave()
  if (!small.faction) return false
  const texts = NAMES.map((n) => get(PARTS[n]))
  const now = JSON.stringify([small, texts])
  if (now === last) return false
  last = now
  updateSave((s) => {
    s.faction = small.faction
    s.hero.level = small.hero.level
    s.hero.outfit = small.hero.outfit
    s.base.level = small.base.level
    s.currencies.gold = small.resources.gold
    s.currencies.essence = small.resources.essence
    NAMES.forEach((n, i) => {
      const v = read(texts[i])
      if (v !== undefined) s.more[n] = v
    })
  })
  return true
}

function lay(save: GameSave, all: boolean): boolean {
  let any = false
  for (const n of NAMES) {
    if (!all && (save.more[n] === undefined || read(get(PARTS[n])) !== undefined)) continue
    put(PARTS[n], save.more[n])
    any = true
  }
  return any
}

/** At the start of the page: what is lost or damaged comes back from the copy. True if anything did. */
export function heal(): boolean {
  const { save } = loadSave()
  if (!save.faction) return false
  const small = !loadBasesSave().faction
  if (small) writeBasesSave(basesPart(save))
  return lay(save, false) || small
}

/** A backup code in place of everything here; load the page again after it. */
export function restore(code: string): BackupRead {
  const back = importBackup(code)
  if (!('error' in back)) {
    lay(back.save, true)
    last = ''
  }
  return back
}

/** A new game: only the looks stay. (The title screen has already stored the new faction and its starter purse.) */
export function freshProfile(cosmetics: unknown): void {
  put(PROFILE_KEY, { cosmetics })
}
