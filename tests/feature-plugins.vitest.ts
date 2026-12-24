// Every feature folder has a `register.ts` whose default export the registry can use. The registry only names a bad one
// in the console and goes on without it, so a typo would ship as a feature that is silently not there. Found by the same
// pattern as in registry.ts: a new feature is checked without a line here. `npm run test:features`
// (Not in `src`: Vitest's types bring in @types/node, whose `assert` breaks the typecheck of the plain node tests there.)
import { describe, expect, it } from 'vitest'

const found = import.meta.glob<{ default?: unknown }>('../src/features/*/register.ts', { eager: true })
const folders = [...new Set(Object.keys(import.meta.glob('../src/features/*/**/*.ts')).map((path) => path.split('/')[3]))]

const CALLS = ['mount', 'update', 'onModeChange'] as const

/** What is wrong with a feature's default export, as plain lines; empty when it is sound. */
function problems(folder: string, plugin: unknown): string[] {
  if (typeof plugin !== 'object' || plugin === null) return ['no FeaturePlugin as the default export']
  const p = plugin as Record<string, unknown>
  const bad: string[] = []
  if (p.id !== folder) bad.push(`id is ${JSON.stringify(p.id)}, not the folder's name`)
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(folder)) bad.push('the folder is not in kebab-case')
  if (typeof p.label !== 'string' || !p.label.trim()) bad.push('no label')
  for (const call of CALLS) if (p[call] !== undefined && typeof p[call] !== 'function') bad.push(`${call} is not a function`)
  if (!CALLS.some((call) => p[call] !== undefined)) bad.push(`none of ${CALLS.join(', ')}: it would do nothing`)
  return bad
}

describe('feature plugins', () => {
  it('are found', () => {
    expect(folders.length).toBeGreaterThan(0)
  })

  // (the id is the folder's name, so no two can be the same)
  it.each(folders)('%s exports valid metadata', (folder) => {
    const module = found[`../src/features/${folder}/register.ts`]
    expect(module, `src/features/${folder}/ has no register.ts`).toBeDefined()
    expect(problems(folder, module.default)).toEqual([])
  })

  it('are refused when their metadata is wrong', () => {
    const good = { id: 'rain-bell', label: 'Rain bell', mount() {} }
    expect(problems('rain-bell', good)).toEqual([])
    for (const bad of [undefined, {}, { ...good, id: 'rainbell' }, { ...good, label: ' ' }, { ...good, update: 1 }, { id: good.id, label: good.label }])
      expect(problems('rain-bell', bad), JSON.stringify(bad)).not.toEqual([])
    expect(problems('Rain_Bell', { ...good, id: 'Rain_Bell' })).not.toEqual([])
  })
})
