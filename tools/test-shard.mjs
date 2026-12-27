import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
// Only split simple chains. Keep npm sub-scripts intact, including their hooks.
const commands = ['pretest', 'test', 'posttest'].flatMap(name => {
  const parts = scripts[name].split(/\s+&&\s+/)
  for (const command of parts) {
    assert(/^(node|npm run) [\w ./=:-]+$/.test(command), 'Review shard parsing for ' + name)
  }
  return parts
})

const [index, count] = process.argv.slice(2).map(Number)
assert(Number.isInteger(count) && count >= 2 && count <= commands.length)
assert(Number.isInteger(index) && index >= 0 && index < count)
const shards = Array.from({ length: count }, () => [])
// Vitest launches many more test processes. Reserve the last runner for it.
commands.forEach((command, i) => {
  const target = command === 'npm run test:features' ? count - 1 : i % (count - 1)
  shards[target].push(command)
})

// Compare multisets so even repeated commands retain their original counts.
assert.deepEqual(shards.flat().sort(), commands.slice().sort())
console.log('Verified', commands.length, 'commands across shards', shards.map(s => s.length))
for (const command of shards[index]) {
  console.log('>', command)
  if (process.argv[4] !== '--list') execSync(command, { stdio: 'inherit' })
}
