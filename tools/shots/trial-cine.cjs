// Trial and Duel cinematics (Tim 17 Dec: "make the trial mode fights look even more cinematic"): start a Trial the way a
// player does, stand still while the foe fights, and log the cinematic state (moment, bars, lens) every POLL ms;
// a picture of the round intro (names under the bars), of each new moment, and of a plain fight frame.
// env: MODE trial | duel, HURT=1 (a heavy blow on the player by the hook), FORCE (moments played by hand at the end, default ko), WAIT, SKIP=1 (skip the map intro and the countdown), ROOT (dist), EL, FOE, SECS (90), SHOTS dir, QUALITY (medium), PORT, REDUCE=1 (Reduce Motion)
const path = require('path')
const fs = require('fs')
const http = require('http')
const { chromium } = require('playwright')
const root = path.join(__dirname, '../..', process.env.ROOT || 'dist')
const SECS = Number(process.env.SECS || 90)
const mode = process.env.MODE || 'trial'
const map = mode === 'trial' ? 'drowned-field' : 'ruined-plain'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webm': 'video/webm', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end() } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d) })
})
;(async () => {
  await new Promise((r) => server.listen(Number(process.env.PORT || 47452), r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(([foe, q, reduce, map, mode]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: reduce }))
    localStorage.setItem('eb_match', JSON.stringify({ map, mode, teams: 'ffa', duel: { foe, rounds: 3, standoff: false, dojo: null } }))
  }, [process.env.FOE || 'fire', process.env.QUALITY || 'medium', !!process.env.REDUCE, map, mode])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  await page.waitForFunction((e) => window.__bastions.menuSide(e), process.env.EL || 'earth', { timeout: 300000, polling: 200 })
  await page.click('.ebq-start', { timeout: 300000 })
  const t0 = Date.now()
  const shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.jpg`), quality: 80 }) }
  let introShot = false
  let fightShot = false
  let lastKind = null
  let n = 0
  let last = null
  while (Date.now() - t0 < SECS * 1000) {
    const r = await page.evaluate(() => {
      const h = window.__bastions
      const d = h.duelInfo()
      return { state: h.snapshot().state, load: h.loadInfo().up, phase: d.active ? d.phase : null, cine: h.trialCineInfo(), me: d.active ? h.unit(d.player.id)?.hp : null, foe: d.active ? h.unit(d.foe.id)?.hp : null }
    })
    last = r
    if (process.env.SKIP && r.state === 'intro' && !r.load) await page.evaluate(() => window.__bastions.skipIntro())
    const line = { s: ((Date.now() - t0) / 1000).toFixed(1), st: r.state, load: r.load, ph: r.phase, kind: r.cine.kind, t: r.cine.t, bars: r.cine.bars, fov: r.cine.fov, names: r.cine.ui?.names, hp: [r.me && +r.me.toFixed(0), r.foe && +r.foe.toFixed(0)] }
    console.log(JSON.stringify(line))
    if (!r.load && r.phase === 'intro' && r.cine.ui?.names && !introShot && r.cine.bars > 0.9) {
      introShot = true
      await shot('intro')
    }
    if (!r.load && r.phase === 'fight' && !r.cine.kind && r.cine.bars === 0 && !fightShot) {
      fightShot = true
      await shot('fight')
    }
    if (r.cine.kind && r.cine.kind !== lastKind && n < 6) await shot(`moment-${n++}-${r.cine.kind}`)
    lastKind = r.cine.kind
    await new Promise((res) => setTimeout(res, Number(process.env.POLL || 250)))
  }
  // HURT=1: a heavy blow on the player through the test hook: the events must start a moment by themselves
  if (process.env.HURT && last && last.phase === 'fight') {
    const before = await page.evaluate(() => window.__bastions.trialCineInfo().played)
    const hit = await page.evaluate(() => window.__bastions.hurtPlayer(32, 24))
    await new Promise((res) => setTimeout(res, 300))
    const after = await page.evaluate(() => window.__bastions.trialCineInfo())
    console.log(JSON.stringify({ hurt: hit, before, after }))
    await shot('hurt-moment')
    await new Promise((res) => setTimeout(res, 4000))
  }
  // each moment by hand (FORCE=parry,down,ko), a picture WAIT ms in
  if (last && last.phase === 'fight') {
    for (const k of (process.env.FORCE || 'ko').split(',')) {
      await page.evaluate((k) => window.__bastions.trialMomentNow(k), k)
      await new Promise((res) => setTimeout(res, Number(process.env.WAIT || 400)))
      await shot(`forced-${k}`)
      await new Promise((res) => setTimeout(res, 2500))
    }
  }
  const fin = await page.evaluate(() => window.__bastions.trialCineInfo())
  console.log(JSON.stringify({ final: fin, errors }))
  await browser.close()
  server.close()
})()
