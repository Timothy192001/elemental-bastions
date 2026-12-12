// Dev-only (MASTER_PLAN 5.6): does the built game work with no internet once it has been opened once?
// npm run build && PORT=47400 node server.mjs, then: node offline.cjs [url] [outPrefix]
const { chromium } = require('playwright')
;(async () => {
  const url = process.argv[2] || 'http://127.0.0.1:47400/'
  const out = process.argv[3] || ''
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 } })
  const p = await ctx.newPage()
  const errors = []
  const failed = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('requestfailed', (r) => failed.push(r.url().replace(url, '')))
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true })) })
  const frames = (n) => p.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
  const play = async (label) => {
    await p.waitForFunction(() => window.__bastions, null, { timeout: 60000 })
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click('#choices .choice[data-faction="water"]')
    await p.click('.ebq-start')
    await p.evaluate(() => window.__bastions.skipIntro())
    await p.evaluate(() => window.__bastions.advanceSim(3))
    await frames(20)
    await p.waitForLoadState('networkidle')
    const info = await p.evaluate(() => ({ state: window.__bastions.state, captains: window.__bastions.perfInfo().captainTris }))
    console.log(label, JSON.stringify(info))
    if (out) await p.screenshot({ path: `${out}-${label}.png` })
  }
  // first visit online: the service worker installs and keeps every file the game asks for
  await p.goto(url)
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await p.reload() // now the page is controlled by the worker
  console.log('controlled', await p.evaluate(() => !!navigator.serviceWorker.controller))
  await play('online')
  const cached = await p.evaluate(async () => { const n = []; for (const k of await caches.keys()) n.push(k + ':' + (await (await caches.open(k)).keys()).length); return n })
  console.log('cache', cached.join(' '))
  // now cut the network and open the game again
  failed.length = 0
  await ctx.setOffline(true)
  await p.reload()
  await play('offline')
  console.log('failed while offline', failed.length ? failed : 'none')
  console.log('errors', errors.length ? errors : 'none')
  await b.close()
})()
