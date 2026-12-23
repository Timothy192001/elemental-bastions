// Trial 2 (Stone and Tide) in the real game. Starts it the way a player does (the menu tile, the setup, Start), then:
//   RUN=moves (default)  every move by its button at a foe who stands still: the foe's health before and after, the
//                        clip the body plays, what stood on the field, the longest time without control
//   RUN=fight            the foe fights; the player presses random ready moves and walks; both healths over time
// env: ROOT (dist; a path from the repo root, or absolute), PORT (47470), SIDE earth | water | fire | air, FOE (the same; left out: the rival), SKILL, QUALITY (medium),
//   VIEW=WxH (1280x800), PHONE=1 (844x390 touch), MOVES=slab-shot,dodge, SECS (fight, 60), PRACTICE=1,
//   SIGNATURES=1 (only the three signature moves), FOLLOW=1 (moves: the same button again as soon as the follow-up can be had; only its pictures are kept),
//   V68=<file.glb> (served as models/V68.glb), SHOTS=<folder> (a strip of pictures of every move; STEP=0.12 s apart)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')

const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' }
const FIRE = ['fire-jabs', 'fire-whip', 'fire-ball', 'fire-wall', 'fire-roundhouse', 'fire-axe', 'fire-dash', 'fire-spin', 'fire-arc', 'fire-static', 'fire-chain', 'fire-thunder', 'fire-lightning', 'fire-combustion', 'fire-hover', 'fire-barrage', 'fire-finisher']
const AIR = ['air-push', 'air-vacuum', 'air-blade', 'air-shield', 'air-crescent', 'air-butterfly', 'air-scooter', 'air-double', 'air-volley', 'air-wall', 'air-cyclone', 'air-updraft', 'air-deflect', 'air-glide', 'air-leap', 'air-tunnel', 'air-hurricane']
/** the signature moves (bending-signature-moves.ts); SIGNATURES=1 plays only these */
const SIGNATURES = { earth: ['stone-jaws', 'falling-mountain', 'magma-rift'], water: ['serpent-tide', 'hail-lances', 'maelstrom'], fire: ['twin-dragons', 'ball-lightning', 'fire-whirl'], air: ['downburst', 'sky-prison', 'thunderclap'] }[env.SIDE || 'earth']
const MOVES = env.SIGNATURES ? SIGNATURES : env.SIDE === 'fire' ? FIRE : env.SIDE === 'air' ? AIR : env.SIDE === 'water' ? ['water-jet', 'water-wall', 'water-whip', 'tidal-rush', 'water-spout', 'ice-spikes', 'ice-wall', 'frost-nova', 'ice-prison', 'dodge'] : ['splitstone', 'stone-wall', 'slab-shot', 'rock-gauntlets', 'seismic-slam', 'earth-block', 'mountain-spikes', 'stone-ride', 'dodge', 'stone-kick']
/** how far away the foe stands for each move (m) */
const FAR = { 'stone-jaws': 6, 'falling-mountain': 8, 'magma-rift': 6, 'serpent-tide': 7, 'hail-lances': 6, maelstrom: 6, 'twin-dragons': 7, 'ball-lightning': 6, 'fire-whirl': 6, downburst: 6, 'sky-prison': 5.5, thunderclap: 5,
  splitstone: 3.2, 'seismic-slam': 8, 'stone-wall': 2.6, 'slab-shot': 10, 'rock-gauntlets': 2.6, 'earth-block': 3.5, 'mountain-spikes': 6, 'stone-ride': 7, dodge: 4, 'water-jet': 8, 'ice-wall': 5, 'ice-spikes': 7, 'tidal-rush': 7, 'stone-kick': 3.6, 'water-spout': 6, 'water-wall': 6, 'water-whip': 4, 'frost-nova': 3, 'ice-prison': 5.5,
  'fire-jabs': 4, 'fire-whip': 3.6, 'fire-ball': 7, 'fire-wall': 2.4, 'fire-roundhouse': 2.4, 'fire-axe': 2.6, 'fire-dash': 5, 'fire-spin': 3, 'fire-arc': 6, 'fire-static': 2.4, 'fire-chain': 3.4, 'fire-thunder': 7, 'fire-lightning': 8, 'fire-combustion': 7, 'fire-hover': 5, 'fire-barrage': 3.5, 'fire-finisher': 4,
  'air-push': 5, 'air-vacuum': 7, 'air-blade': 7, 'air-shield': 2.4, 'air-crescent': 2.6, 'air-butterfly': 3, 'air-scooter': 7, 'air-double': 4, 'air-volley': 6, 'air-wall': 3, 'air-cyclone': 2.6, 'air-updraft': 5, 'air-deflect': 5, 'air-glide': 2.4, 'air-leap': 5.5, 'air-tunnel': 5.5, 'air-hurricane': 6 }

function serve(port) {
  if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error(`no build in ${root}: run npm run build first`)
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0])
    let file = path.join(root, url)
    if (env.V68 && url.endsWith('/models/V68.glb')) file = path.resolve(env.V68)
    else if (!file.startsWith(root)) file = ''
    if (file.endsWith('/')) file += 'index.html'
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    const body = fs.readFileSync(file)
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length })
    res.end(body)
  })
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)))
}

/** Open the page and start Trial 2 with the menu's own buttons; the intro and the count are skipped, the clock held. */
async function start() {
  const server = await serve(Number(env.PORT || 47470))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const [width, height] = (env.VIEW || (phone ? '844x390' : '1280x800')).split('x').map(Number)
  const ctx = await browser.newContext(phone ? { viewport: { width, height }, isMobile: true, hasTouch: true } : { viewport: { width, height } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message + ' ' + (e.stack || '').split('\n')[1]))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 200)) })
  await page.addInitScript(([q]) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    } catch {}
  }, [env.QUALITY || 'medium'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B(() => window.__bastions.menuMode('trial2'))
  await page.waitForSelector('.ebq-start', { timeout: 60000 })
  // (clicked from inside the page: while the menu still warms up, a real click can wait longer than Playwright does)
  const pick = (key) => B((k) => document.querySelector(`[data-key="${k}"]`)?.click(), key)
  await pick(`side:${env.SIDE || 'earth'}`)
  if (env.FOE) await pick(`foe:${env.FOE}`)
  await pick(env.PRACTICE ? 'fight:practice' : 'fight:duel')
  if (env.SKILL) await pick(`skill:${env.SKILL}`)
  if (env.SHOTS) {
    fs.mkdirSync(env.SHOTS, { recursive: true })
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(env.SHOTS, 'setup.jpg'), quality: 80, timeout: 180000 })
  }
  await B(() => document.querySelector('.ebq-start').click())
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
  await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  await B(() => new Promise((r) => { let n = 0; const f = () => (++n > 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  await B(() => { window.__bastions.advanceSim(0.1); window.__bastions.skipIntro() })
  return { page, B, errors, close: async () => { await browser.close(); server.close() } }
}

/** One move by its button, the foe standing `far` m away; steps the game and reads what happened. */
async function playMove(run, id, far) {
  const { page, B } = run
  await B(([far]) => {
    const H = window.__bastions
    H.trial2Hold(true)
    H.hold({})
    H.warp(0, 0)
    H.warpFoe(far, 0)
    H.advanceSim(2.5)
    H.warp(0, 0)
    H.warpFoe(far, 0)
    H.setHealth(1)
    H.duelHeal()
    H.advanceSim(0.1)
  }, [far])
  const shots = []
  const step = Number(env.STEP || 0.12)
  const seen = await B(([id]) => {
    const H = window.__bastions
    const a = H.trial2Info()
    H.trial2Force('me', id, true)
    return { hp: a.foe.hp, me: a.me.hp }
  }, [id])
  const log = { move: id, far, hp0: seen.hp, clips: new Set(), kinds: new Set(), busy: 0, y: 0, went: 0, spin: 0 }
  let t = 0
  let again = !env.FOLLOW // (the follow-up has begun)
  while (t < (env.FOLLOW ? 4.2 : 3)) {
    const r = await B(([dt, n, id, follow]) => {
      const H = window.__bastions
      const out = []
      for (let i = 0; i < n; i++) {
        H.advanceSim(dt)
        const v = H.trial2Info()
        if (follow && v.me.next && !window.__again) { H.trial2Press(id); window.__again = true }
        if (!v.me.move) window.__again = false
        out.push(v)
      }
      return out.map((v) => ({ move: v.me.move, frame: v.me.frame, clip: v.me.clip, follow: v.me.follow, free: v.me.free, x: v.me.x, z: v.me.z, y: v.me.y, spin: v.me.spin, hp: v.foe.hp, frozen: v.foe.frozen, kinds: v.things.map((k) => k.kind) }))
    }, [1 / 60, Math.round(step * 60), id, !!env.FOLLOW])
    for (const v of r) {
      if (v.follow && !again) { again = true; log.at = +t.toFixed(2); log.before = +(log.hp0 - v.hp).toFixed(1) }
      t += 1 / 60
      if (v.clip) log.clips.add(v.clip)
      for (const k of v.kinds) log.kinds.add(k)
      if (!v.free) log.busy += 1 / 60
      log.y = Math.max(log.y, v.y)
      log.spin = Math.max(log.spin, Math.abs(v.spin))
      log.went = Math.max(log.went, Math.hypot(v.x, v.z))
      if (v.hp < log.hp0 && log.first === undefined) log.first = +t.toFixed(2)
      log.hp = v.hp
      log.frozen = Math.max(log.frozen || 0, v.frozen)
    }
    if (env.SHOTS && again && t < (log.at || 0) + Number(env.UNTIL || 1.6)) {
      await B(() => window.__bastions.frameCost(1, false))
      const file = path.join(env.SHOTS, `${id}-${String(Math.round(t * 100)).padStart(3, '0')}.jpg`)
      await page.screenshot({ path: file, quality: 78, timeout: 180000 })
      shots.push(file)
    }
  }
  return { ...log, clips: [...log.clips], kinds: [...log.kinds], took: +(log.hp0 - log.hp).toFixed(1), busy: +log.busy.toFixed(2), y: +log.y.toFixed(2), went: +log.went.toFixed(2), spin: +log.spin.toFixed(2), shots: shots.length }
}

;(async () => {
  const run = await start()
  const { B, page, errors } = run
  const what = env.RUN || 'moves'
  console.log('v68', JSON.stringify(await B(() => window.__bastions.v68())))
  console.log('load', JSON.stringify(await B(() => window.__bastions.loadInfo().log.slice(-1))))
  if (what === 'moves') {
    const list = env.MOVES ? env.MOVES.split(',') : MOVES
    for (const id of list) console.log(JSON.stringify(await playMove(run, id, FAR[id] ?? 4)))
  } else if (what === 'fight') {
    const secs = Number(env.SECS || 60)
    let shot = 0
    for (let t = 0; t < secs; t += 0.5) {
      const v = await B(([moves]) => {
        const H = window.__bastions
        const free = moves[Math.floor(Math.random() * moves.length)]
        H.trial2Press(free)
        H.hold({ forward: Math.random() * 1.6 - 0.6, strafe: Math.random() * 2 - 1, attack: Math.random() < 0.3 })
        for (let i = 0; i < 30; i++) H.advanceSim(1 / 60)
        const s = H.trial2Info()
        const d = H.duelInfo()
        return { state: H.snapshot().state, on: s.on, me: s.me && [s.me.hp, s.me.move, s.me.stamina, s.me.x, s.me.z], foe: s.foe && [s.foe.hp, s.foe.move, s.foe.stamina, s.foe.x, s.foe.z], things: s.things?.length, round: d.round, wins: d.wins, phase: d.phase }
      }, [MOVES])
      if (Math.round(t * 2) % 4 === 0) console.log(t.toFixed(1), JSON.stringify(v))
      if (env.SHOTS && Math.round(t * 2) % Number(env.EVERY || 6) === 0) {
        await B(() => window.__bastions.frameCost(1, false))
        await page.screenshot({ path: path.join(env.SHOTS, `fight-${String(shot++).padStart(2, '0')}.jpg`), quality: 78, timeout: 180000 })
      }
      if (v.state !== 'play') break
    }
    console.log('record', JSON.stringify(await B(() => window.__bastions.trial2Info().stats)))
  }
  console.log('errors', errors.length, JSON.stringify(errors.slice(0, 8)))
  await run.close()
})().catch((e) => { console.error(e); process.exit(1) })
