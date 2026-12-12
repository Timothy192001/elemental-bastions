// usage: node stand.cjs [seconds] [element] -- MASTER_PLAN 9.2: plays Last Stand on the Ruined Plain with advanceSim,
// printing the objective line, heroes and horde on the field every 10 s of game time; SHOT=1 saves pictures.
// HOLD=1 keeps the player's health topped up (to watch the waves run without losing).
const { chromium } = require('playwright')
const secs = Number(process.argv[2] || 60)
const element = process.argv[3] || 'earth'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand' }))
    } catch {}
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${element}"]`, { timeout: 180000 })
  const rows = await p.evaluate(() => [...document.querySelectorAll('.ebq-row')].map((r) => (r.hidden ? '(hidden) ' : '') + r.dataset.row + ': ' + [...r.querySelectorAll('.ebq-opt')].map((o) => (o.classList.contains('on') ? '*' : '') + o.textContent).join(' | ')))
  console.log(rows.join('\n'))
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const info = async () => p.evaluate(() => {
    const h = window.__bastions
    const s = h.snapshot()
    return { ...h.standInfo(), obj: document.getElementById('objective').textContent, player: s.player && { hp: Math.round(s.player.hp), alive: s.player.alive } }
  })
  console.log('t=0', JSON.stringify(await info()))
  for (let t = 10; t <= secs; t += 10) {
    if (process.env.KILL && t === Number(process.env.KILL)) console.log('downing player', await p.evaluate(() => { window.__bastions.hurtPlayer(9999, 0); return window.__bastions.standInfo().downed }))
    if (process.env.HOLD) await p.evaluate(() => window.__bastions.setHealth(1))
    if (process.env.CLEAR) await p.evaluate(() => window.__bastions.clearFoes())
    const t0 = Date.now()
    await p.evaluate(() => window.__bastions.advanceSim(10))
    if (await p.evaluate(() => window.__bastions.snapshot().state !== 'play')) { await p.evaluate(() => new Promise((res) => { const t0 = performance.now(); const f = () => { if (!document.getElementById('end').hidden || performance.now() - t0 > 60000) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) })); console.log('state', await p.evaluate(() => window.__bastions.snapshot().state)); break }
    console.log(`t=${t}`, Date.now() - t0, 'ms', JSON.stringify(await info()))
    if (process.env.SHOT) await p.screenshot({ path: `shots/stand-${t}.png` })
  }
  const end = await p.evaluate(() => ({ hidden: document.getElementById('end').hidden, kicker: document.getElementById('endkicker').textContent, title: document.getElementById('endtitle').textContent, body: document.getElementById('endbody').textContent, rows: [...document.querySelectorAll('#endstats .stat')].map((d) => d.textContent), xp: document.getElementById('eba-end')?.textContent }))
  console.log('end', JSON.stringify(end))
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()
