// Is store-listing.json fit to send? Lengths as Apple and Google count them, and no franchise word in it.
//   node storefront/web-portals/listing.mjs
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const MOST = { title: 30, subtitle: 30, shortDescription: 80, appleKeywords: 100 }
const NEVER = /\b(avatar|\w*bend(er|ers|ing|s)?|korra|aang|nations?|king(?:dom)s?|scooters?|sekiro|tsushima|battlefront|genshin|star wars)\b/i

export function checkListing() {
  const l = JSON.parse(readFileSync(new URL('./store-listing.json', import.meta.url), 'utf8'))
  const bad = []
  for (const [k, n] of Object.entries(MOST)) if (!l[k] || l[k].length > n) bad.push(`store-listing.json: ${k} must have 1 to ${n} characters (${l[k]?.length ?? 0})`)
  if (l.description.join('\n\n').length > 4000) bad.push('store-listing.json: description is over 4000 characters')
  const { title, subtitle, tagline, shortDescription, description, tags, appleKeywords, controls } = l
  const hit = NEVER.exec(JSON.stringify({ title, subtitle, tagline, shortDescription, description, tags, appleKeywords, controls }))
  if (hit) bad.push(`store-listing.json: "${hit[0]}" must not be in a listing`)
  return bad
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const bad = checkListing()
  const todo = (readFileSync(new URL('./store-listing.json', import.meta.url), 'utf8').match(/: "TODO/g) ?? []).length
  console.log(bad.length ? bad.join('\n') : `store-listing.json is fit to send, but for ${todo} TODO(s).`)
  process.exitCode = bad.length ? 1 : 0
}
