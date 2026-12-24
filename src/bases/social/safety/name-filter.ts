// The word filter for names and chat (pure). It is made for names first: a listed word counts only where it stands
// as a word of its own, because so many good names have one inside (Yoshitaka, Matsushita, Cassandra, Dickens).
// Only the few words in ANYWHERE are looked for inside other words too. English only; a server should check again.
import { nameProblem, tidyName } from '../../../game/account.ts'

/** Never fine, wherever they stand. */
const ANYWHERE = ['fuck', 'nigger', 'nigga', 'faggot', 'cunt', 'bitch', 'asshole', 'arsehole', 'dickhead', 'bullshit', 'shithead', 'blowjob', 'hitler']

/** Only as a word of their own, with or without a plural s. */
const WORDS = [
  'shit', 'shitty', 'fck', 'fuk', 'ass', 'arse', 'dick', 'cock', 'cum', 'jizz', 'penis', 'vagina', 'pussy', 'tit', 'boob', 'anal',
  'anus', 'dildo', 'porn', 'slut', 'whore', 'wank', 'wanker', 'twat', 'fag', 'dyke', 'tranny', 'retard', 'retarded', 'spic',
  'chink', 'gook', 'kike', 'paki', 'wetback', 'nazi', 'kkk', 'heil', 'rape', 'raped', 'rapist', 'molester', 'pedo', 'paedo',
  'pedophile', 'paedophile', 'kys',
]

/** Good words that hold one of ANYWHERE. */
const FINE = /scunthorpe|snigger/g

/** Names that would pass for the people who run the game. */
const STAFF = ['admin', 'administrator', 'mod', 'moderator', 'gamemaster', 'staff', 'official', 'developer', 'elementalbases', 'elementalbastions']

/** Digits and signs that stand in for a letter. */
const STANDS_FOR: Readonly<Record<string, string>> = {
  a: 'a4@', b: 'b8', e: 'e3', g: 'g69', i: 'i1!|', l: 'l1|', o: 'o0', s: 's5$', t: 't7+',
}

/** Letters of other scripts that look like a Latin one. */
const LOOKS_LIKE: Readonly<Record<string, string>> = {
  а: 'a', в: 'b', с: 'c', е: 'e', һ: 'h', і: 'i', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', ѕ: 's', т: 't', у: 'y', х: 'x', ј: 'j',
  α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ı: 'i', ł: 'l', ø: 'o', ß: 'ss',
}

/** A word as a pattern: every letter in any of its disguises, and drawn out as long as they like. */
function spelled(word: string): string {
  return word.replace(/(.)\1*/g, (run, c: string) => `[${STANDS_FOR[c] ?? c}]{${run.length},}`)
}

const anywhere = new RegExp(`(${ANYWHERE.map(spelled).join('|')})`, 'g')
const alone = (words: readonly string[]): RegExp => new RegExp(`^[^\\p{L}]*(${words.map(spelled).join('|')})[s5$]*[^\\p{L}]*$`, 'gu')
const whole = alone(WORDS)
const staff = alone(STAFF)

/** Accents, invisible characters and look-alike letters taken out; capitals stay, they show where a word begins. */
function plain(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/[^\x00-\x7f]/g, (c) => LOOKS_LIKE[c.toLowerCase()] ?? c)
}

/** The words of `text`: as typed, split at inner capitals, and single letters in a row put together ("s h i t"). */
function wordsOf(text: string): string[] {
  const out: string[] = []
  let row = ''
  for (const word of text.split(/[^\p{L}\p{N}@$!|+]+/u)) {
    if (word.length === 1) row += word
    else {
      if (row) out.push(row)
      row = ''
      if (word) out.push(word, ...word.split(/(?<=\p{Ll})(?=\p{Lu})/u))
    }
  }
  if (row) out.push(row)
  return out
}

/** True if `words` stands in `text` and is meant: a few digits in it are a disguise, mostly digits are a number
 *  ("Ronin1664", "455"). */
function says(text: string, words: RegExp): boolean {
  for (const [, word] of text.matchAll(words)) {
    if (/[\p{L}@]/u.test(word) && word.replace(/\D/g, '').length * 2 <= word.length) return true
  }
  return false
}

const finds = (text: string, words: RegExp): boolean => wordsOf(text).some((w) => says(w.toLowerCase(), words))

const joined = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}@$!|+]/gu, '')

/** True if a name or a single word holds something nobody should have to read. */
export function isOffensive(text: string): boolean {
  const t = plain(text)
  const all = joined(t)
  return says(all.replace(FINE, ' '), anywhere) || says(all, whole) || finds(t, whole)
}

/** Why a name cannot be used, or null if it is fine. Takes in the account's own rules (length, letters). */
export function nameIssue(raw: string): string | null {
  const problem = nameProblem(raw)
  if (problem) return problem
  if (isOffensive(raw)) return 'Please choose a different name.'
  const t = plain(raw)
  if (says(joined(t), staff) || finds(t, staff)) return 'That name is kept for the game team.'
  return null
}

/** Another player's name as it may be shown: `fallback` if it breaks the rules here, whatever their game let through. */
export function safeName(raw: string, fallback = 'Player'): string {
  return nameIssue(raw) === null ? tidyName(raw) : fallback
}

/** The longest message `maskText` keeps. */
export const TEXT_MAX = 300

/** A chat message with its bad words starred out. */
export function maskText(raw: string): string {
  // every other part is the space between two words
  const parts = raw.slice(0, TEXT_MAX).split(/(\s+)/)
  const star = (from: number, to: number): void => {
    for (let i = from; i <= to; i += 2) parts[i] = '*'.repeat(parts[i].length)
  }
  let row = -1
  for (let i = 0; i <= parts.length + 1; i += 2) {
    const word = parts[i] ?? ''
    if ([...word].length === 1) {
      if (row < 0) row = i
      continue
    }
    if (row >= 0 && i - row > 2 && isOffensive(parts.slice(row, i).join(''))) star(row, i - 2)
    row = -1
    if (word && isOffensive(word)) star(i, i)
  }
  return parts.join('')
}
