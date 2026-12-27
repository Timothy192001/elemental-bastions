import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('ov83-gatehouse-portcullis: its own test', async () => {
  const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/ov83-gatehouse-portcullis/ov83-gatehouse-portcullis.test.ts']
  const said = await new Promise<string>((done) => {
    execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(said).toContain('ov83-gatehouse-portcullis: ok')
}, 180_000)
