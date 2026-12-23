// The three-stage jump (jump, higher, flip), the Ground Pound, riding, Block and the walls' second stage, in the real game (run `npm run build` first).
//   node tools/shots/air-moves.cjs            every element in Bastion Siege, and in Trial 2; each line says PASS or FAIL
//   ONLY=earth,trial2-water   some of them;  SHOTS=<folder>  a picture of each (PICS=flip,block: only these);  ROOT (dist), PORT (47480)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg' }
const ALL = ['fire', 'water', 'earth', 'air', 'trial2-earth', 'trial2-water', 'trial2-fire', 'trial2-air']
const list = env.ONLY ? env.ONLY.split(',') : ALL
const FLIPS = { front: [1, 0], still: [0, 0], back: [-1, 0], left: [0, -1], right: [0, 1] }

let bad = 0
const say = (who, what, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${who.padEnd(13)} ${what} ${note}`) }

async function one(browser, port, who) {
  const bend = who.startsWith('trial2')
  const el = who.replace('trial2-', '')
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => say(who, 'no page error', false, e.message))
  await page.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false })) } catch {} })
  await page.goto(`http://127.0.0.1:${port}/`, { timeout: 180000 })
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B(([m]) => window.__bastions.menuMode(m), [bend ? 'trial2' : 'siege'])
  await page.waitForSelector('.ebq-start', { timeout: 60000 })
  await B((k) => document.querySelector(`[data-key="${k}"]`)?.click(), `side:${el}`)
  await B(() => document.querySelector('.ebq-start').click())
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
  await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  await B(() => new Promise((r) => { let n = 0; const f = () => (++n > 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  await B(([b]) => { const H = window.__bastions; H.advanceSim(0.1); H.skipIntro(); if (b) H.trial2Hold(true); H.hold({}); H.advanceSim(b ? 4 : 1) }, [bend])
  // (the frame loop is off: the pictures' clock is ours, or a slow machine skips half a flip)
  await B(() => { window.__bastions.filmLook(true); window.__clock = performance.now() / 1000 })
  const shot = async (name) => {
    if (!env.SHOTS || (env.PICS && !env.PICS.split(',').some((p) => name.startsWith(p)))) return
    fs.mkdirSync(env.SHOTS, { recursive: true })
    await B(() => window.__bastions.frameCost(1, false, (window.__clock += 0.001)))
    await page.screenshot({ path: path.join(env.SHOTS, `${who}-${name}.jpg`), quality: 80, timeout: 180000 })
  }
  // up and over
  const jump = (f, s, presses = 3) => B(([f, s, presses]) => {
    const H = window.__bastions
    H.hold({})
    H.advanceSim(2)
    H.hold({ forward: f, strafe: s, jump: false })
    H.act('jump')
    H.advanceSim(0.3, 1 / 60)
    const was = H.flipInfo()
    const y0 = H.snapshot().player.y
    H.act('jump')
    H.advanceSim(presses > 2 ? 0.2 : 1 / 60, 1 / 60)
    const now = H.flipInfo()
    const up = { boost: now.boosts - was.boosts, flips: now.flips - was.flips, rose: H.snapshot().player.y - y0 }
    if (presses > 2) { H.act('jump'); H.advanceSim(1 / 60, 1 / 60) }
    up.third = H.flipInfo().flips - now.flips
    H.frameCost(1, false, (window.__clock += 0.02))
    return up
  }, [f, s, presses])
  for (const [name, [f, s]] of Object.entries(FLIPS)) {
    const up = await jump(f, s)
    if (name === 'front') say(who, 'the second press lifts, the third flips', up.boost === 1 && up.flips === 0 && up.rose > 0.5 && up.third === 1, JSON.stringify(up))
    const at = []
    for (let i = 0; i < 5; i++) {
      await B(() => { window.__bastions.advanceSim(0.08, 1 / 60); window.__bastions.frameCost(1, false, (window.__clock += 0.08)) })
      at.push(await B(() => window.__bastions.flipInfo()))
      if (i === 1) await shot(`flip-${name}`)
    }
    const want = name === 'still' ? 'front' : name
    // (lying level the first time says which way it goes over; before that a clip may wind up the other way)
    const lean = at.map((a) => (want === 'front' ? a.pitch : want === 'back' ? -a.pitch : want === 'left' ? -a.roll : a.roll))
    const axis = lean.find((k) => Math.abs(k) > 0.6) ?? 0
    say(who, `flip ${name}`, at[0].dir === want && at.some((a) => a.over) && axis > 0.5 && at[0].clip, (at[0].clip ? 'by its clip ' : 'by the game ') + JSON.stringify(at.map((a) => [a.pitch, a.roll])))
  }
  const foe = () => B(([b]) => (b ? window.__bastions.trial2Info().foe : null), [bend])
  // the pound
  if (bend) await B(() => { const H = window.__bastions; H.hold({}); H.advanceSim(3); H.warp(0, 0); H.warpFoe(3, 0); H.duelHeal(); H.advanceSim(0.1) })
  const before = await foe()
  for (const presses of [3, 2]) {
  const near = bend ? null : await B(() => { const H = window.__bastions; H.hold({}); H.advanceSim(1); H.warp(24, 12); H.setHealth(1); H.stillFoes(20); return H.warpFoe(26, 12, true).id })
  await jump(0, 0, presses)
  const hp0 = near === null ? 0 : await B((id) => window.__bastions.unit(id)?.hp ?? 0, near)
  const p = await B(() => {
    const H = window.__bastions
    H.advanceSim(0.1, 1 / 60)
    H.hold({ attack: true })
    H.advanceSim(1 / 60, 1 / 60)
    H.hold({})
    H.advanceSim(1 / 60, 1 / 60)
    const on = H.kitInfo().pounding
    for (let i = 0; i < 60 && !H.kitInfo().player.grounded; i++) H.advanceSim(1 / 60, 1 / 60)
    return { on, down: H.kitInfo().player.grounded, made: H.kitInfo().made }
  })
  await shot('pound')
  await B(() => window.__bastions.advanceSim(0.4))
  const after = await foe()
  const hp1 = near === null ? 0 : await B((id) => window.__bastions.unit(id)?.hp ?? 0, near)
  say(who, `ground pound after the ${presses === 2 ? 'boost' : 'flip'}`, p.on && p.down && (bend ? after.hp < before.hp : hp1 < hp0 || hp0 === 0), bend ? `foe ${before.hp} -> ${after.hp}` : `foe ${hp0} -> ${hp1}`)
  if (bend) await B(() => { const H = window.__bastions; H.advanceSim(3); H.warp(0, 0); H.warpFoe(3, 0) })
  }
  // riding: Jump held through a second jump (a blow in the battle around ends a ride: then once more)
  let r
  for (let tries = 0; tries < 4; tries++) {
  await B((n) => { const H = window.__bastions; H.hold({}); H.advanceSim(n ? 8 : 4); H.warp(0, 0); H.setHealth(1) }, tries)
  await jump(1, 0, 2)
  r = await B(() => {
    const H = window.__bastions
    const x = H.snapshot().player
    H.hold({ forward: 1, jump: true })
    let most = 0, rode = 0
    for (let i = 0; i < 70; i++) { H.advanceSim(1 / 60, 1 / 60); const q = H.snapshot().player; most = Math.max(most, q.y); if (q.flying) rode += 1 / 60 }
    const y = H.snapshot().player
    return { most, rode, went: Math.hypot(y.x - x.x, y.z - x.z), stamina: H.trial2Info().me?.stamina, hp: [x.hp, y.hp], meter: [x.flightMeter, y.flightMeter], stunned: y.stunned }
  })
  if ((r.hp[0] > 0 && r.hp[1] >= r.hp[0]) || r.rode > 0.6) break
  }
  await shot('ride')
  say(who, 'rides', r.rode > 0.6 && r.went > 4, JSON.stringify(r))
  const down = await B(() => { const H = window.__bastions; H.hold({}); H.advanceSim(4); return H.snapshot().player.grounded })
  say(who, 'comes down', down)
  // the wall, then the wall again
  if (bend) {
    for (const id of { earth: ['stone-wall'], water: ['water-wall', 'ice-wall'], fire: ['fire-wall'], air: ['air-wall'] }[el]) {
      await B(() => { const H = window.__bastions; H.hold({}); H.advanceSim(6); H.warp(0, 0); H.warpFoe(7, 0); H.duelHeal(); H.advanceSim(0.2) })
      const a = await foe()
      await B(([id]) => { const H = window.__bastions; H.trial2Press(id); H.advanceSim(1.5, 1 / 60) }, [id])
      const stands = await B(() => window.__bastions.trial2Info().things.length)
      const mid = await foe()
      await shot(`${id}-1`)
      await B(([id]) => { const H = window.__bastions; H.trial2Press(id); H.advanceSim(0.62, 1 / 60) }, [id])
      await shot(`${id}-2`)
      await B(() => window.__bastions.advanceSim(1.5, 1 / 60))
      const c = await foe()
      say(who, `${id}, twice`, stands > 0 && mid.hp === a.hp && c.hp < a.hp, `foe ${a.hp} -> ${mid.hp} -> ${c.hp}`)
    }
    // Block, by its key; and the set of moves
    await B(() => { const H = window.__bastions; H.advanceSim(4); H.warp(0, 0); H.warpFoe(7, 0); H.duelHeal(); H.advanceSim(0.2); H.release() })
    const thrown = { earth: 'slab-shot', water: 'ice-spikes', fire: 'fire-ball', air: 'air-volley' }[(await foe()).el]
    const took = []
    for (const held of [false, true]) {
      if (held) await page.keyboard.down('KeyK')
      const h = await B(([id]) => { const H = window.__bastions; H.advanceSim(3); H.duelHeal(); H.advanceSim(0.5, 1 / 60); const a = H.trial2Info().me; H.trial2Force('foe', id, true); H.advanceSim(1.05, 1 / 60); return { hp: a.hp, guard: a.guard } }, [thrown])
      if (held) await shot('block')
      const e = await B(() => { window.__bastions.advanceSim(0.9, 1 / 60); return window.__bastions.trial2Info().me })
      if (held) await page.keyboard.up('KeyK')
      took.push({ lost: +(h.hp - e.hp).toFixed(1), guard: h.guard })
    }
    say(who, 'block', took[0].lost > 5 && took[1].guard && took[1].lost < took[0].lost * 0.5, JSON.stringify(took))
    const set = () => B(() => new Promise((r) => { window.__bastions.advanceSim(1 / 30); requestAnimationFrame(() => requestAnimationFrame(() => r([...document.querySelectorAll('.ebe-page')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).find(Boolean)))) }))
    await B(() => window.__bastions.filmLook(false)) // (the strip is painted by the game's own frames)
    const s0 = await set()
    await page.keyboard.press('Tab')
    const s1 = await set()
    await B(() => window.__bastions.filmLook(true))
    await shot('set2')
    say(who, 'Tab turns to the next set', /^1\//.test(s0) && /^2\//.test(s1), `${s0} ${s1}`)
  } else {
    const id = { earth: 'stone-wall', water: 'water-wall', fire: 'fire-wall', air: 'air-wall' }[el]
    const w = await B(([id]) => {
      const H = window.__bastions
      const foe = H.warpFoe(24, 12, true)
      H.warp(foe.x - 6, foe.z)
      H.stillFoes(20)
      H.hold({ yaw: Math.PI / 2 })
      H.advanceSim(1.5)
      const f = H.warpFoe(24, 12, true)
      const p = H.snapshot().player
      const hp = H.unit(f.id).hp
      H.trial2Press(id)
      H.advanceSim(1.3)
      const stands = H.trial2Info().things.length
      H.trial2Press(id)
      H.advanceSim(1.6)
      return { hp, stands, end: H.unit(f.id)?.hp ?? 0, d: Math.hypot(24 - p.x, 12 - p.z) }
    }, [id])
    await shot('wall')
    say(who, `${id}, then sent off`, w.stands > 0 && w.end < w.hp, JSON.stringify(w))
  }
  await ctx.close()
}

;(async () => {
  if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error('no build: run npm run build first')
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  const port = Number(env.PORT || 47480)
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const who of list) await one(browser, port, who).catch((e) => say(who, 'ran to the end', false, e.message.slice(0, 300)))
  await browser.close()
  server.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})()
