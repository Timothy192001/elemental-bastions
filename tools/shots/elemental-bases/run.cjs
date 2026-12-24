// The Elemental Bases launch QA: runs every check at 1280x800 and 844x390, keeps the pictures, writes summary.md and
// summary.json, prints the table and exits with 1 if anything failed. What each check does: README.md.
//   npm run build && node tools/shots/elemental-bases/run.cjs [ids ...] [--full] [--desktop | --phone]
// env: OUT (shots/elemental-bases; git ignores it), JOBS (2 checks at a time), ROOT (dist)
const { spawn } = require('child_process')
const fs = require('fs')
const http = require('http')
const path = require('path')
const { judge, summary, exitCode } = require('./report.cjs')

const repo = path.resolve(__dirname, '../../..')
const out = path.resolve(process.env.OUT || path.join(repo, 'shots/elemental-bases'))
const dist = path.resolve(repo, process.env.ROOT || 'dist')
const args = process.argv.slice(2)
const flag = (f) => args.includes(f)
const only = args.filter((a) => !a.startsWith('--'))

const here = (f) => path.join(__dirname, f)
const shots = (f) => path.join(repo, 'tools/shots', f)
const CHECKS = [
  { id: 'picker', area: 'Faction picker', script: shots('faction.cjs') },
  { id: 'walk', area: 'Base walk, buildings by their prompts', script: here('walk.cjs') },
  { id: 'buildings', area: 'Building screens in the game', script: shots('base-hub.cjs') },
  { id: 'gates', area: 'Arena doors and War Gate', script: here('gates.cjs') },
  { id: 'siege-attack', area: 'Siege, attacking', script: here('siege.cjs'), env: { SIDE: 'attack' } },
  { id: 'siege-defend', area: 'Siege, defending', script: here('siege.cjs'), env: { SIDE: 'defend' } },
  { id: 'queue', area: 'Queue and AI fallback', script: here('queue.cjs') },
  { id: 'trial2', area: 'Trial 2', script: shots('every-mode.cjs'), env: { MODES: 'trial2' } },
  // every other mode's HUD, movement and guard, without its moves one by one
  ...['siege', 'conquest', 'depth', 'stand', 'assault', 'duel', 'trial'].map((m) => (
    { id: `mode-${m}`, area: `Mode: ${m}`, script: shots('every-mode.cjs'), env: { MODES: m, MOVES: '0' }, full: true })),
]
const MINUTES = 12

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' }
function serveDist() {
  const server = http.createServer((req, res) => {
    let f = path.join(dist, decodeURIComponent(req.url.split('?')[0]))
    if (f.endsWith(path.sep)) f += 'index.html'
    if (!f.startsWith(dist + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
    fs.createReadStream(f).pipe(res)
  })
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)))
}

/** The source as pages, for the checks that import modules, and the duel server its Online 1v1 talks to. */
async function serveSource() {
  const duel = spawn(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', here('duel-server.ts')], { cwd: repo, stdio: ['pipe', 'pipe', 'inherit'] })
  const port = await new Promise((r, no) => {
    duel.stdout.on('data', (d) => { const m = /port (\d+)/.exec(String(d)); if (m) r(m[1]) })
    duel.on('exit', (c) => no(new Error(`the duel server stopped (${c})`)))
  })
  process.env.VITE_DUEL_SERVER = `ws://127.0.0.1:${port}`
  const { createServer } = await import('vite')
  const vite = await createServer({
    root: repo, configFile: path.join(repo, 'vite.config.ts'), logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null },
    // (found before the first page asks, or that page would be loaded again in the middle of a check)
    optimizeDeps: { entries: ['index.html', 'tools/shots/elemental-bases/lab/index.html'] },
  })
  await vite.listen()
  return { url: `http://127.0.0.1:${vite.httpServer.address().port}`, close: async () => { await vite.close(); duel.kill() } }
}

const pictures = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(jpg|png)$/.test(f)).map((f) => path.relative(out, path.join(dir, f))) : [])

function run(job, urls, port) {
  const dir = path.join(out, job.size, job.id)
  // only this check's own pictures of the last run
  for (const f of pictures(dir)) fs.rmSync(path.join(out, f))
  fs.mkdirSync(dir, { recursive: true })
  const env = { ...process.env, ...urls, ...job.env, OUT: dir, SHOTS: dir, ROOT: path.relative(repo, dist), PORT: String(port) }
  delete env.PHONE
  if (job.size === 'phone') env.PHONE = '1'
  const t0 = Date.now()
  return new Promise((done) => {
    const child = spawn(process.execPath, [job.script], { cwd: repo, env })
    let text = ''
    let late = false
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { text += d })
    const timer = setTimeout(() => { late = true; child.kill() }, MINUTES * 60000)
    child.on('close', (code) => {
      clearTimeout(timer)
      fs.writeFileSync(path.join(dir, 'log.txt'), text)
      const r = { ...judge(job, text, late ? 'timeout' : code ?? 1), shots: pictures(dir), seconds: (Date.now() - t0) / 1000 }
      console.log(`${r.result} ${r.id} ${r.size}: ${r.passed} passed, ${r.failures.length} failed, ${r.skipped.length} skipped, ${r.shots.length} pictures (${Math.round(r.seconds)} s)`)
      for (const f of r.failures) console.log(`     ${f.slice(0, 300)}`)
      done(r)
    })
  })
}

;(async () => {
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('there is no built game: npm run build first')
  const unknown = only.filter((id) => !CHECKS.some((c) => c.id === id))
  if (unknown.length) throw new Error(`no check called ${unknown.join(', ')}; there are ${CHECKS.map((c) => c.id).join(', ')}`)
  const sizes = flag('--desktop') ? ['desktop'] : flag('--phone') ? ['phone'] : ['desktop', 'phone']
  const chosen = CHECKS.filter((c) => (only.length ? only.includes(c.id) : flag('--full') || !c.full))
  const jobs = chosen.flatMap((c) => sizes.map((size) => ({ ...c, size })))
  const game = await serveDist()
  const source = await serveSource()
  const urls = { DIST_URL: `http://127.0.0.1:${game.address().port}`, VITE_URL: source.url }
  const results = []
  let next = 0
  const worker = async () => { while (next < jobs.length) { const i = next++; results[i] = await run(jobs[i], urls, 47700 + i) } }
  await Promise.all(Array.from({ length: Math.max(1, Number(process.env.JOBS) || 2) }, worker))
  await source.close()
  game.close()
  const text = summary(results)
  fs.writeFileSync(path.join(out, 'summary.md'), text)
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(results, null, 2))
  console.log(`\n${text}\n${path.join(out, 'summary.md')}`)
  process.exit(exitCode(results))
})().catch((e) => { console.error(String(e.message ?? e)); process.exit(1) })
