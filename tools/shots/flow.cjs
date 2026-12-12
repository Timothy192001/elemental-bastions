// Dev-only (MASTER_PLAN 5.5): the countdown, the pause menu and the end screen, with pictures.
// node flow.cjs <w> <h> <outPrefix>
const { chromium } = require('playwright')
;(async () => {
  const [w, h, out] = process.argv.slice(2)
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: +w, height: +h } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true })) })
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  const frames = (n) => p.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="air"]')
  await p.click('.ebq-opt[data-key="mode:conquest"]')
  await p.click('.ebq-opt[data-key="teams:ffa"]')
  await p.click('.ebq-start')
  // countdown: the clock advances with real frames; nothing moves meanwhile
  const seen = new Set()
  let shot = false
  const t0 = await p.evaluate(() => window.__bastions.snapshot().matchTime ?? null)
  for (let i = 0; i < 400; i++) {
    await frames(2)
    const f = await p.evaluate(() => window.__bastions.flow())
    if (f.label) seen.add(f.label)
    if (f.label === '2' && !shot) { await p.screenshot({ path: `${out}-count.png` }); shot = true }
    if (f.countT > 4.2) break
  }
  const f1 = await p.evaluate(() => window.__bastions.flow())
  console.log('countdown labels', [...seen].join(' '), 'countT', f1.countT.toFixed(2), 'matchTime before/after', t0, await p.evaluate(() => window.__bastions.snapshot().matchTime ?? null))
  // pause with P, nothing moves, then resume
  await p.keyboard.press('KeyP')
  const pa = await p.evaluate(() => ({ f: window.__bastions.flow(), shown: !document.getElementById('ebf-pause').hidden }))
  const before = await p.evaluate(() => JSON.stringify(window.__bastions.snapshot().player))
  await frames(30)
  const after = await p.evaluate(() => JSON.stringify(window.__bastions.snapshot().player))
  console.log('paused', pa.f.paused, 'menu shown', pa.shown, 'player still while paused', before === after)
  await p.screenshot({ path: `${out}-pause.png` })
  await p.click('[data-pause="resume"]')
  console.log('resumed', !(await p.evaluate(() => window.__bastions.flow().paused)))
  // Escape also pauses; settings from the pause menu, then back
  await p.keyboard.press('Escape')
  await p.click('[data-pause="settings"]')
  const settingsOpen = await p.evaluate(() => !!document.getElementById('ebs-settings-overlay'))
  await p.keyboard.press('Escape')
  console.log('esc paused, settings opened', settingsOpen, 'still paused after settings', await p.evaluate(() => window.__bastions.flow().paused))
  await p.click('[data-pause="resume"]')
  // play a little, then force a loss and a win to see both end screens
  await p.evaluate(() => { for (let i = 0; i < 60; i++) window.__bastions.advanceSim(1) })
  await p.evaluate(() => window.__bastions.forceEnd('win'))
  await frames(5)
  const end = await p.evaluate(() => ({ kicker: document.getElementById('endkicker').textContent, title: document.getElementById('endtitle').textContent, body: document.getElementById('endbody').textContent, rows: [...document.querySelectorAll('#endstats .stat')].map((s) => s.textContent) }))
  console.log('end', JSON.stringify(end))
  await p.screenshot({ path: `${out}-end.png` })
  // change setup from the end screen: menu with the setup panel for Air
  await p.click('#resetup')
  console.log('setup open after Change setup', await p.evaluate(() => !document.querySelector('.ebq-setup').hidden), 'phase', await p.evaluate(() => window.__bastions.flow().phase))
  console.log('errors', errors.slice(0, 3))
  await b.close()
})()
