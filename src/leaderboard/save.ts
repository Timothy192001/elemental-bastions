// The whole save as one file: every part of a player's progress on this device, with a version and a check, ready to be
// written to a file or kept by a cloud. Pure but for the storage it is given.
//
// The parts are the game's own storage entries, copied as they are. The game tidies each one when it reads it, so a save
// from another build is as safe as what is already on the device. After `applySave` the page has to be loaded again:
// the game holds some of these in memory.

import { normalizeAccount } from '../game/account.ts'
import type { KeyStore } from '../telemetry/ring.ts'

/** What goes into a save. Not here on purpose: what belongs to the device (hand fits, mute, the telemetry, a duel seat). */
export const SAVE_KEYS = ['eb_account', 'eb_progress', 'eb_progression_v1', 'eb_character', 'eb_loadouts', 'eb_warband', 'eb_match', 'eb_settings', 'eb_tutorial_seen'] as const
export type SaveKey = (typeof SAVE_KEYS)[number]

export const SAVE = { format: 'elemental-bastions-save', version: 1, maxChars: 1_000_000, metaKey: 'eb_save_meta' } as const

export interface SaveFile {
  format: typeof SAVE.format
  version: number
  /** ISO time it was made */
  savedAt: string
  data: Partial<Record<SaveKey, string>>
  /** over `data`: tells a damaged file from a good one, and one save from another. No protection against cheating. */
  check: string
}

function checksum(data: SaveFile['data']): string {
  const text = SAVE_KEYS.map((k) => `${k}=${data[k] === undefined ? '-' : JSON.stringify(data[k])}`).join('\n')
  return [2166136261, 3339675911]
    .map((h) => {
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
      return h.toString(36).padStart(7, '0')
    })
    .join('')
}

/** Everything this device holds of the player. */
export function takeSave(store: KeyStore, now = new Date()): SaveFile {
  const data: SaveFile['data'] = {}
  for (const k of SAVE_KEYS) {
    const v = store.getItem(k)
    if (v !== null) data[k] = v
  }
  return { format: SAVE.format, version: SAVE.version, savedAt: now.toISOString(), data, check: checksum(data) }
}

export const saveText = (s: SaveFile): string => JSON.stringify(s)

/** A save read back from text, or why it cannot be used, in one plain line. */
export function readSave(text: string): { save: SaveFile } | { error: string } {
  if (text.length > SAVE.maxChars) return { error: 'That file is too big to be a save.' }
  let v: Record<string, unknown>
  try {
    v = JSON.parse(text) as Record<string, unknown>
  } catch {
    return { error: 'That file is not a save, or it is cut short.' }
  }
  if (typeof v !== 'object' || v === null || v.format !== SAVE.format) return { error: 'That is not an Elemental Bastions save.' }
  if (typeof v.version !== 'number' || v.version > SAVE.version) return { error: 'That save is from a newer version of the game. Load the page again to update it.' }
  if (typeof v.data !== 'object' || v.data === null || typeof v.savedAt !== 'string' || Number.isNaN(Date.parse(v.savedAt))) return { error: 'The save is damaged.' }
  const from = v.data as Record<string, unknown>
  const data: SaveFile['data'] = {}
  for (const k of SAVE_KEYS) if (typeof from[k] === 'string') data[k] = from[k]
  if (checksum(data) !== v.check) return { error: 'The save is damaged.' }
  try {
    if (!normalizeAccount(JSON.parse(data.eb_account ?? ''))) throw 0
  } catch {
    return { error: 'The save holds no player.' }
  }
  return { save: { format: SAVE.format, version: v.version, savedAt: v.savedAt, data, check: v.check as string } }
}

/** Puts a save in place of what is on the device. All of it or, if the storage refuses, none of it (false). */
export function applySave(store: KeyStore, save: SaveFile): boolean {
  const put = (data: SaveFile['data']) => {
    // (what goes first makes room for what comes)
    for (const k of SAVE_KEYS) store.removeItem(k)
    for (const k of SAVE_KEYS) if (data[k] !== undefined) store.setItem(k, data[k])
  }
  let was: SaveFile['data'] | null = null
  try {
    was = takeSave(store).data
    put(save.data)
    return true
  } catch {
    try {
      if (was) put(was)
    } catch {
      /* the storage is gone altogether */
    }
    return false
  }
}

// ---- the cloud ----

export interface CloudSave {
  /** the cloud's own number for this save; another one means somebody saved in between */
  rev: string
  save: SaveFile
}

/** Any backend or storefront cloud. */
export interface SaveAdapter {
  /** The save it holds; null when there is none. Throws when it cannot be reached. */
  pull(): Promise<CloudSave | null>
  /** Saves only if the cloud still holds `rev` (null: nothing yet) and gives the new number; null if it holds another. */
  push(save: SaveFile, rev: string | null): Promise<string | null>
}

export type SyncResult =
  | { state: 'same' | 'pushed' }
  /** the device now holds the cloud's save: load the page again */
  | { state: 'pulled' }
  /** both were played on since they last agreed: ask the player, then `syncSave` again with their answer */
  | { state: 'conflict'; local: SaveFile; cloud: SaveFile }
  | { state: 'failed' }

interface Meta {
  rev: string
  check: string
}

function readMeta(store: KeyStore): Meta | null {
  try {
    const m = JSON.parse(store.getItem(SAVE.metaKey) ?? 'null') as Meta | null
    return m && typeof m.rev === 'string' && typeof m.check === 'string' ? m : null
  } catch {
    return null
  }
}

/** Makes device and cloud agree. It never overwrites progress on either side without `keep`, the player's answer. */
export async function syncSave(store: KeyStore, cloud: SaveAdapter, keep?: 'local' | 'cloud'): Promise<SyncResult> {
  const agree = (rev: string, check: string) => {
    try {
      store.setItem(SAVE.metaKey, JSON.stringify({ rev, check }))
    } catch {
      /* the next sync asks again */
    }
  }
  try {
    const there = await cloud.pull()
    const local = takeSave(store)
    const send = async (rev: string | null): Promise<SyncResult> => {
      const now = await cloud.push(local, rev)
      if (now === null) return { state: 'failed' } // (somebody was quicker: the next sync sees their save)
      agree(now, local.check)
      return { state: 'pushed' }
    }
    if (!there) return await send(null)
    const read = readSave(saveText(there.save))
    if ('error' in read) return { state: 'failed' }
    const save = read.save
    if (save.check === local.check) {
      agree(there.rev, local.check)
      return { state: 'same' }
    }
    const last = readMeta(store)
    const localMoved = !last || last.check !== local.check
    const cloudMoved = !last || last.rev !== there.rev
    if (keep === 'local' || (!keep && !cloudMoved)) return await send(there.rev)
    if (!keep && localMoved) return { state: 'conflict', local, cloud: save }
    if (!applySave(store, save)) return { state: 'failed' }
    agree(there.rev, save.check)
    return { state: 'pulled' }
  } catch {
    return { state: 'failed' }
  }
}
