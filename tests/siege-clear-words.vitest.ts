// A base siege's words can be read: the announcer's lines on a plate of their own, the clock inside its card. No page needed;
// measured on the drawn game at three phone sizes: src/features/siege-clear-words/lab/check.cjs.
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin from '../src/features/siege-clear-words/register.ts'
import { CSS, WORDS } from '../src/features/siege-clear-words/styles.ts'
import { CSS as COMPACT_CSS } from '../src/features/astra-siege-compact-hud/styles.ts'
import { COMPACT } from '../src/features/astra-siege-compact-hud/rules.ts'

const lin = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
const lum = (c: readonly number[]): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const contrast = (a: readonly number[], b: readonly number[]): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

/** Each rule's selectors (comments out), and what it sets. */
const rules = (css: string): { on: string[]; sets: string }[] =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: m[1].split(',').map((s) => s.trim()), sets: m[2] }))
const classes = (selector: string): number => selector.split('.').length - 1

describe('the announcer in a siege', () => {
  it('can be read whatever is behind it, a white sky or a dark wall', () => {
    for (const behind of [[255, 255, 255], [226, 178, 120], [90, 90, 90], [0, 0, 0]]) {
      const seen = WORDS.plate.map((p, i) => p * WORDS.plateAlpha + behind[i] * (1 - WORDS.plateAlpha))
      expect(contrast(WORDS.ink, seen), String(behind)).toBeGreaterThan(4.5)
    }
  })

  it('has a plate a line, on Safari too, and room between two of them', () => {
    const span = rules(CSS).find((r) => r.on.includes('body.eb-siege #ebf-call span'))!.sets
    expect(span).toContain('display:inline;')
    expect(span).toMatch(/-webkit-box-decoration-break:clone;box-decoration-break:clone/)
    // (letters take up to 1.2 times their size; 15 px on a phone)
    expect(WORDS.line * 15).toBeGreaterThan(1.2 * 15 + 2 * WORDS.pad.y)
  })
})

describe('the clock', () => {
  it('has a card as wide as its longest row, never narrower than the compact one', () => {
    expect(CSS).toContain('width:max-content')
    expect(WORDS.card.phone).toBe(COMPACT.status.phone)
    expect(WORDS.card.desk).toBe(COMPACT.status.desk)
  })

  it("outweighs the compact HUD's fixed width, whichever style comes last", () => {
    const most = (css: string, prop: RegExp): number =>
      Math.max(...rules(css).filter((r) => prop.test(r.sets)).flatMap((r) => r.on.filter((s) => s.endsWith('.ebsg-status')).map(classes)))
    expect(most(COMPACT_CSS, /(^|;)width:\d/)).toBeGreaterThan(0)
    expect(most(CSS, /;width:max-content/)).toBeGreaterThan(most(COMPACT_CSS, /(^|;)width:\d/))
  })
})

describe('the plugin', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('touches nothing outside a base siege, and nothing that is pressed', () => {
    for (const { on, sets } of rules(CSS)) {
      for (const s of on) {
        expect(s).toMatch(/^body\.eb-siege[ .]/)
        expect(s).toMatch(/#ebf-call( span)?$|\.ebsg-status( \.ebsg-top)?$/)
      }
      expect(sets).not.toMatch(/pointer-events|visibility|display:none/)
    }
  })

  it('is one style that comes and goes, with nothing to do in a frame', () => {
    const head: unknown[] = []
    vi.stubGlobal('document', {
      createElement: () => ({ remove(this: unknown) { head.splice(head.indexOf(this), 1) } }),
      head: { append: (e: unknown) => head.push(e) },
    })
    const off = plugin.mount!({} as never) as () => void
    expect(head).toHaveLength(1)
    expect((head[0] as { textContent: string }).textContent).toBe(CSS)
    off()
    expect(head).toHaveLength(0)
    expect(plugin.update).toBeUndefined()
    expect(plugin.onModeChange).toBeUndefined()
  })
})
