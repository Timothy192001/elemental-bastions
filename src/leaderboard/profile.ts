// The player as other players see them: a clean name, a crest and a public key. The account itself (account.ts) stays the
// one place a name is stored and changed; this only reads it. Pure.

import { nameProblem, tidyName, type Account } from '../game/account.ts'
import { playElement, type PlayElement } from '../telemetry/names.ts'

export interface Profile {
  /** Who this is on a leaderboard. Made from the account's id, which is never shown or sent. */
  key: string
  name: string
  crest: PlayElement
}

/** Whole words not allowed in a public name. Only a first sieve: a server that shows names needs its own moderation. */
export const BLOCKED: readonly string[] = ['admin', 'administrator', 'moderator', 'official', 'anthropic', 'fuck', 'fucker', 'fucking', 'motherfucker', 'shit', 'bitch', 'cunt', 'whore', 'slut', 'rapist', 'nazi', 'hitler']

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' }

/** One spelling for each name: full-width letters made plain, invisible and stacked-up marks taken out, spaces tidied. */
export function cleanName(raw: string): string {
  return tidyName(raw.normalize('NFKC').replace(/[\p{C}\p{M}]/gu, (c) => (/\s/.test(c) ? ' ' : '')))
}

/** Why a name cannot be shown to others, or null if it can. */
export function publicNameProblem(raw: string, blocked: readonly string[] = BLOCKED): string | null {
  const name = cleanName(raw)
  const problem = nameProblem(name)
  if (problem) return problem
  const plain = name.toLowerCase().replace(/[013457]/g, (c) => LEET[c])
  // the words as written, and all of it run together ("f.u.c.k"); never a part of a word, or Scunthorpe could not play
  const words = [...plain.split(/[^\p{L}]+/u), plain.replace(/[^\p{L}]/gu, '')]
  return words.some((w) => blocked.includes(w)) ? 'Please pick another name.' : null
}

/** FNV-1a over the text, `seed` giving independent halves. */
function hash(text: string, seed: number): number {
  let h = seed >>> 0
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
  return h
}

/** The same key every time for one account, and no way to read the account's id back from it in practice. */
export function publicKey(accountId: string): string {
  return `p-${[2166136261, 3339675911].map((s) => hash(accountId, s).toString(36).padStart(7, '0')).join('')}`
}

export function profileOf(a: Pick<Account, 'id' | 'name' | 'crest'>): Profile {
  const key = publicKey(a.id)
  return {
    key,
    name: publicNameProblem(a.name) === null ? cleanName(a.name) : `Ronin ${key.slice(-4).toUpperCase()}`,
    crest: playElement(a.crest) ?? 'flame',
  }
}
