// Every move of an element against a foe who stands still, in the built game (npm run build first): the health it takes from near,
// middling and far. A move that takes nothing from anywhere is marked
// (a wall that only shelters is not: it strikes when it is sent off).
// env: SIDES=stone,tide,... (default all), FOE (the next one), MODE (duel; trial), ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const EL = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const list = (v) => (v ? v.split(',') : Object.keys(EL))
const avg = (a) => (a.reduce((n, v) => n + v, 0) / Math.max(1, a.length)).toFixed(1)
const mode = env.MODE || 'duel'
const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
; (async () => {
  const { BEND_KITS, WALL_MOVES } = await import('../../../game/bending-moves.ts')
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 320, height: 200 }, serviceWorkers: 'block' })).newPage()
  page.setDefaultTimeout(280000)
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 300 })
  let bad = 0
  for (const me of list(env.SIDES)) {
    const foe = env.FOE || (me === 'gale' ? 'tide' : 'gale')
    await page.evaluate(([e, f, m, map]) => { const h = window.__bastions; h.freezeSim(false); if (h.state !== 'menu' && h.state !== 'ended') h.forceEnd('win'); return h.startMode(e, { mode: m, map, difficulty: 'samurai', duel: { foe: f, rounds: 5, standoff: false, dojo: null } }) }, [EL[me], EL[foe], mode, map])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && !i.launching && window.__bastions.duelInfo().active }, null, { polling: 300 })
    // (the sim steps by hand only once the fly-in is over)
    await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); return h.state === 'play' }, null, { polling: 100 })
    const rows = await page.evaluate((kit) => {
      const h = window.__bastions
      h.skipIntro(); h.freezeSim(true); h.release()
      for (let i = 0; i < 60 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.1)
      h.stillFoes(9999)
      const out = kit.map((id) => [id])
      // (each distance in turn, so that a move has cooled down again)
      for (const d of [1.6, 3.2, 5.5]) for (const row of out) {
        const place = () => { h.warp(-8, 11); h.warpFoe(-8 + d, 11); h.healFoes(); h.setHealth(1); h.stillFoes(9999, true) }
        h.hold({ yaw: Math.PI / 2 })
        h.advanceSim(1.2)
        place(); h.advanceSim(0.2); place()
        let was = h.duelInfo().foe.hp
        let lost = 0
        h.trial2Press(row[0])
        for (let i = 0; i < 28; i++) {
          h.advanceSim(0.1)
          const { hp } = h.duelInfo().foe
          if (hp < was) lost += was - hp
          was = hp
          if (hp < 70) { h.healFoes(); was = h.duelInfo().foe.hp }
        }
        row.push(+lost.toFixed(0))
      }
      return out
    }, BEND_KITS[EL[me]].order.filter((id) => id !== 'dodge'))
    const best = rows.map((r) => Math.max(...r.slice(1)))
    const idle = rows.map((r, i) => best[i] < 5 && !WALL_MOVES.includes(r[0]))
    bad += idle.filter(Boolean).length
    console.log(`${mode} ${me} on ${foe}: a move takes ${avg(best)} at its best distance\n` + rows.map((r, i) => `  ${idle[i] ? '!! ' : '   '}${r[0].padEnd(20)} ${r.slice(1).map((v) => String(v).padStart(5)).join('')}`).join('\n'))
  }
  console.log(bad ? `${bad} moves take nothing` : 'PASS: every move takes health')
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
