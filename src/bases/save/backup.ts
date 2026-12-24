// The save as a code to copy: a backup, or the way to another device. Reading one changes nothing, so a screen can show
// what is in it and ask before `importBackup` puts it in place of what is there.
import { loadSave, writeSave } from './store.ts'
import { seal, unseal } from './seal.ts'
import { GAME_SAVE_VERSION, normalizeSave, type GameSave } from './shape.ts'

export const BACKUP_PREFIX = 'EBS1-'
const MOST_LETTERS = 1_000_000

export function encodeBackup(save: GameSave, now = Date.now()): string {
  // (plain letters only: btoa takes no others)
  const json = JSON.stringify({ savedAt: now, save })
    .replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return BACKUP_PREFIX + seal(btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''))
}

export type BackupRead = { save: GameSave; savedAt: number } | { error: string }

/** The save in a code, or why it cannot be used, in one plain line. Line breaks and spaces from a chat do not matter. */
export function readBackup(code: string): BackupRead {
  if (code.length > MOST_LETTERS) return { error: 'That is too long to be a backup code.' }
  const text = code.replace(/\s+/g, '')
  if (!text.startsWith(BACKUP_PREFIX)) return { error: 'That is not an Elemental Bases backup code.' }
  const { body, whole } = unseal(text.slice(BACKUP_PREFIX.length))
  if (!whole) return { error: 'The code has a typo or is cut short. Copy all of it.' }
  try {
    const v = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))) as { savedAt?: unknown; save?: { version?: unknown } }
    const version = v.save?.version
    if (typeof version === 'number' && version > GAME_SAVE_VERSION) {
      return { error: 'That backup is from a newer version of the game. Load the page again to update it.' }
    }
    const save = normalizeSave(v.save)
    if (!save?.faction) return { error: 'The code holds no player.' }
    return { save, savedAt: typeof v.savedAt === 'number' ? v.savedAt : 0 }
  } catch {
    return { error: 'The code could not be read.' }
  }
}

/** This device's save as a code. */
export const exportBackup = (now = Date.now()): string => encodeBackup(loadSave().save, now)

/** Puts the save in the code in place of this device's (which stays as the one before). A code that is no good changes nothing. */
export function importBackup(code: string): BackupRead {
  const back = readBackup(code)
  if ('error' in back) return back
  return writeSave(back.save) ? back : { error: 'This device would not store it. It lasts until you close the page.' }
}
