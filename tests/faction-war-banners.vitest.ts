// Runs the feature's own plain node test with `npm test` (docs/LESSONS_LEARNED.md: one that no script names fails unseen).
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('faction-war-banners', async () => {
  const said = await new Promise<string>((done) => {
    const args = ['--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/faction-war-banners/faction-war-banners.test.ts']
    execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(said).toContain('faction-war-banners: ok')
}, 120_000)
