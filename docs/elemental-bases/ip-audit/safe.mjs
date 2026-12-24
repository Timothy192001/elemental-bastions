// Pure: what to write instead of a found word, and where a finding really stands. Used by audit.mjs, tested in
// safe.test.mjs. The scan itself is docs/ip-audit/scan.mjs, unchanged.

/** What may never stand in a replacement (or in anything new). */
export const BANNED = /avatar|bend(?:er|ers|ing|s)?(?![a-z])|bend(?=[A-Z_])|\b(?:korra|aang|katara|sokka|zuko|toph|azula|iroh)\b|\bnations?\b|\bkingdom\b|scooter/i

const OWN = { air: 'Gale', fire: 'Flame', water: 'Tide', earth: 'Stone' }

/** Code: BendWorld -> WieldWorld, bendEl -> wieldEl, BEND_MOVES -> WIELD_MOVES, bending-run -> wield-run. */
const stem = (w) => w
  .replace(/BENDING|BENDERS?|BENDS?/g, 'WIELD')
  .replace(/Bending|Benders?|Bends?/g, 'Wield')
  .replace(/bending|benders?|bends?/g, 'wield')

/** The scanner calls these ids, but a player reads them; and the other way round. */
export function place(row) {
  if (row.where === 'id' && row.found === 'bender' && /'bender' : 'captain'/.test(row.text)) return 'on screen'
  if (row.where === 'id' && row.found === 'Bend' && /addLine\('Bend:'/.test(row.text)) return 'on screen'
  if (row.where === 'on screen' && row.found === 'bender' && /data-row="bender"/.test(row.text)) return 'id'
  if (row.where === 'on screen' && row.file.endsWith('motion-roles.ts')) return 'id' // labels of the clip library
  return row.where
}

/** What to write instead. `where` as `place` gives it. */
export function safe({ group, found, where, instead }) {
  const name = where === 'id' || where === 'code' || where === 'file name' || where === 'shipped name'
  if (group === 'game') return instead
  if (group === 'move') return instead
  if (group === 'kingdom') return 'city / bastion'
  if (group === 'plain') return 'throw / raise / command / move (leave it where something really curves)'
  if (group === 'show') {
    if (/^avatars$/i.test(found)) return 'keep (a word the file reader accepts), or drop it from the list'
    if (/^avatar/i.test(found)) return 'take out (say "four elements" or name the element)'
    const el = OWN[/^(air|fire|water|earth)/i.exec(found)?.[1].toLowerCase()]
    if (el && /benders?$/i.test(found)) return `${el} warrior${/s$/i.test(found) ? 's' : ''}`
    if (el && /bending$/i.test(found)) return `${el} arts`
    if (el && /bends?$/i.test(found)) return `${el} move${/s$/i.test(found) ? 's' : ''}`
    if (el && /temple/i.test(found)) return 'slim towers under cone roofs'
    if (el) return `${el} city`
    if (/nation/i.test(found)) return 'city / bastion'
    return 'take out'
  }
  // plain words
  if (/^benders?$/i.test(found) && !name) return found.replace(/bender/, 'warrior').replace(/Bender/, 'Warrior').replace(/BENDER/, 'WARRIOR')
  if (/^bending$/i.test(found) && !name) return /^B/.test(found) ? 'Elemental arts' : 'elemental arts'
  if (/^bends?$/i.test(found) && !name) return 'throw / raise / command / move'
  if (where === 'shipped name' && /^bending$/i.test(found)) return 'arts'
  return stem(found)
}
