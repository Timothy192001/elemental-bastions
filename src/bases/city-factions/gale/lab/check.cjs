// Pictures of the Gale city and a watch for shader errors.
// Start `npm run dev`, then: node src/bases/city-factions/gale/lab/check.cjs <out dir> [views] (env TIER, SEED, FACTION, DETAIL)
const { chromium } = require('playwright')
const fs = require('fs')
const out = process.argv[2] || '.'
const VIEWS = {
  whole: [[40, 30, 62], [0, 9, -24]],
  front: [[4, 5, 34], [0, 10, -24]],
  side: [[92, 26, 8], [14, 8, -34]],
  high: [[-58, 58, 30], [0, 6, -36]],
}
const near = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : {}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: Number(process.env.W || 1280), height: Number(process.env.H || 720) } })
  page.setDefaultTimeout(180000)
  const bad = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|404/.test(m.text())) bad.push(m.text().slice(0, 1500)) })
  page.on('pageerror', (e) => bad.push(String(e.stack || e)))
  await page.goto('http://127.0.0.1:47321/src/bases/city-factions/gale/lab/')
  await page.waitForFunction(() => window.lab)
  const config = { seed: Number(process.env.SEED || 7), tier: Number(process.env.TIER || 3), faction: process.env.FACTION || 'gale', variations: { detail: process.env.DETAIL || 'medium' } }
  console.log(JSON.stringify(await page.evaluate((c) => { window.lab.hold = true; const m = window.lab.show(c); window.lab.step(2.6); return m }, config)))
  const all = { ...VIEWS, ...near }
  for (const name of (process.argv[3] || Object.keys(all).join()).split(',')) {
    const [from, to, who] = all[name]
    const info = await page.evaluate(([f, t, w]) => { if (w) window.lab.stand(w[0], w[1]); window.lab.view(f, t); return window.lab.draw() }, [from, to, who])
    const url = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/jpeg', 0.9))
    fs.writeFileSync(`${out}/${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
    console.log(name, JSON.stringify(info))
  }
  console.log('after dispose', JSON.stringify(await page.evaluate(() => { window.lab.clear(); return window.lab.draw() })))
  console.log(bad.length ? `PROBLEMS\n${[...new Set(bad)].join('\n')}` : 'no errors')
  await browser.close()
  process.exit(bad.length ? 1 : 0)
})()
