// A bump map worked out from how a surface changes across the picture, `normalize(abs(det) * normal - slope)`, has nothing to
// normalize where a triangle is seen edge-on: both terms are 0. That pixel is no number, and the bloom spreads it over the whole
// picture: a black screen, in sieges about a second in (the turrets on the wall). A hair of the normal added keeps it one.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const BUMP = /normalize\(\s*abs\(\s*\w+\s*\)\s*\*\s*(\w+)\s*-[^\n]*/gi
/** Has it still: the dojo's canyon, a folder of its own (AGENTS.md). Take it off the list with the fix. */
const KNOWN = [join('src', 'features', 'training-combos-dojo', 'canyon.ts')]
const guarded = (line: string, normal: string): boolean => new RegExp(`\\+\\s*${normal}\\s*\\*\\s*1e-\\d+\\s*\\)`).test(line)

function bumps(dir: string): { file: string; line: string; ok: boolean }[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).flatMap((f) => {
    const file = join(dir, f)
    return [...readFileSync(file, 'utf8').matchAll(BUMP)].map((m) => ({ file, line: m[0], ok: guarded(m[0], m[1]) }))
  })
}

describe('bump maps from screen derivatives', () => {
  it('are a number on a sliver seen edge-on', () => {
    const all = bumps('src')
    // (the wall's turrets among them, or the pattern has gone blind)
    expect(all.map((b) => b.file)).toContain(join('src', 'bases', 'siege', 'turrets-visuals', 'models.ts'))
    expect(all.length).toBeGreaterThanOrEqual(8)
    expect(all.filter((b) => !b.ok && !KNOWN.includes(b.file))).toEqual([])
  })

  it('lean as before wherever there is something to see', () => {
    // a pixel of a wall 2 m off, one 60 m off, and one of those almost edge-on: metres a pixel, squared
    for (const det of [4e-6, 3e-3, 1e-5]) {
      const lean = det * 0.4
      const angle = Math.atan2(lean, det)
      expect(Math.abs(Math.atan2(lean, det + 1e-9) - angle)).toBeLessThan(1e-3)
    }
  })
})
