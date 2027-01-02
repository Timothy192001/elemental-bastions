// Close pictures of the helms on the crowd's soldiers (lab/). With `npm run dev` running (PORT, 47321), about ten seconds:
//   OUT=/tmp/helms SET=roles,clips node src/features/siege-soldier-helms/lab/shots.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const { PORT = 47321, OUT = '/tmp/helms', SET = 'roles,clips', ELS = 'earth,water,fire,air' } = process.env
const els = ELS.split(',')
const roles = ['vanguard', 'shieldbearer', 'ranged', 'breacher']
const SETS = {
  roles: [8, els.flatMap((el) => roles.flatMap((role) => [25, 140].map((turn) => ({ el, role, turn }))))],
  round: [6, roles.flatMap((role) => [0, 60, 90, 180, 270, 20].map((turn, i) => ({ el: els[0], role, turn, up: i === 5 ? 2.5 : 1.7 })))],
  clips: [8, els.flatMap((el, i) => [['sprint', 0.1], ['run', 0.3], ['punch', 0.2], ['hit', 0.15], ['stumble', 0.2], ['death', 0.5], ['death', 0.9], ['death', 2.3]].map(([clip, t]) => ({ el, role: roles[i], clip, t, turn: 60, near: 4, up: 1.9, look: 1 })))],
  bare: [4, els.map((el) => ({ el, helm: false }))],
}
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => /error|warn/.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 600)))
  await page.goto(`http://127.0.0.1:${PORT}/src/features/siege-soldier-helms/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 60000 })
  console.log('loaded', await page.evaluate((e) => window.lab.load(e), els))
  for (const el of els) console.log(el, JSON.stringify(await page.evaluate((e) => window.lab.fit(e), el)))
  for (const s of SET.split(',')) {
    const url = await page.evaluate(([c, q]) => window.lab.sheet(q, c), SETS[s])
    fs.writeFileSync(`${OUT}/${s}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
  }
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
