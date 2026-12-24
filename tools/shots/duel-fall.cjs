// Tim 16 Dec ("on the duel mode and the trial both players fall to the ground"): start a Duel or Trial the way a
// player does (no intro skip), then for SECS seconds of real time log both fighters' full-body action, stun and
// knockdown every POLL ms; a picture whenever either plays a fall (Death01 / Hit_Knockback) while alive.
// env: ROOT (dist), MODE trial | duel, EL, FOE, SECS (60), SHOTS dir, PORT
const path = require('path')
const fs = require('fs')
const http = require('http')
const { chromium } = require('playwright')
const root = path.join(__dirname, '../..', process.env.ROOT || 'dist')
const mode = process.env.MODE || 'trial'
const map = mode === 'trial' ? 'drowned-field' : 'ruined-plain'
const SECS = Number(process.env.SECS || 60)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webm': 'video/webm', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end() } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d) })
})
;(async () => {
  await new Promise((r) => server.listen(Number(process.env.PORT || 47451), r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(([map, mode, foe]) => {
    localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('eb_match', JSON.stringify({ map, mode, teams: 'ffa', duel: { foe, rounds: 3, standoff: false, dojo: null } }))
  }, [map, mode, process.env.FOE || 'fire'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  await page.waitForFunction((e) => window.__bastions.menuSide(e), process.env.EL || 'earth', { timeout: 300000, polling: 200 })
  await page.click('.ebq-start', { timeout: 300000 })
  const t0 = Date.now()
  const log = []
  let shots = 0
  while (Date.now() - t0 < SECS * 1000) {
    const r = await page.evaluate(() => {
      const h = window.__bastions
      const d = h.duelInfo()
      if (!d.active) return { state: h.snapshot().state, load: h.loadInfo().up }
      const me = h.unit(d.player.id)
      const foe = h.unit(d.foe.id)
      return { state: h.snapshot().state, load: h.loadInfo().up, phase: d.phase, t: d.t, me, foe }
    })
    const fall = (u) => u && u.alive && /Death|Knockback/.test(u.act || '')
    const line = { s: ((Date.now() - t0) / 1000).toFixed(1), st: r.state, load: r.load, ph: r.phase, me: r.me && `${r.me.x.toFixed(1)},${r.me.z.toFixed(1)} ${r.me.act}|stun${r.me.stunT.toFixed(2)}|down${r.me.downT.toFixed(2)}|g${r.me.grounded}|y${r.me.y.toFixed(2)}`, foe: r.foe && `${r.foe.x.toFixed(1)},${r.foe.z.toFixed(1)} ${r.foe.act}|stun${r.foe.stunT.toFixed(2)}|down${r.foe.downT.toFixed(2)}|g${r.foe.grounded}|y${r.foe.y.toFixed(2)}` }
    log.push(line)
    console.log(JSON.stringify(line))
    if (process.env.SKIP && r.state === 'intro' && !r.load) await page.evaluate(() => window.__bastions.skipIntro())
    if (process.env.PIN && r.me && r.foe && !r.load) await page.evaluate(([a, b]) => {
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1
      const d = Math.max(4, L * 1.1)
      window.__bastions.pinCamera([mx - (dz / L) * d, 1.4, mz + (dx / L) * d], [mx, 0.9, mz])
    }, [r.me, r.foe])
    const every = Number(process.env.EVERY || 0)
    if (process.env.SHOTS && every && !r.load && r.state !== 'menu' && log.length % every === 0 && shots < 12) await page.screenshot({ path: path.join(process.env.SHOTS, `t-${shots++}.jpg`), quality: 70 })
    else if (process.env.SHOTS && (fall(r.me) || fall(r.foe)) && shots < 6) await page.screenshot({ path: path.join(process.env.SHOTS, `fall-${shots++}.jpg`), quality: 70 })
    await new Promise((r) => setTimeout(r, Number(process.env.POLL || 400)))
  }
  console.log(JSON.stringify({ errors }))
  await browser.close()
  server.close()
})()
