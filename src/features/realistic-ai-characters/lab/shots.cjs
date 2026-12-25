// Pictures of the soldiers' moments (`npm run dev` first): node src/features/realistic-ai-characters/lab/shots.cjs <out folder>
// env: PORT (47321), FACTION (stone), QUALITY (high), SHEETS=stand,strike,shot,run,fall,bands, TAG
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const out = process.argv[2] || 'shots'
const { PORT = 47321, FACTION = 'stone', QUALITY = 'high', SHEETS = 'stand,strike,shot,run,fall,bands', TAG = '' } = process.env
const run = (role, stride, v = 4.6) => ({ role, vz: v, stride, arrived: false })
const SHEET = {
  stand: { men: [{ role: 'guard' }, { role: 'archer' }, { role: 'caster' }, { role: 'guard', since: 1 }, { role: 'guard', post: { stance: 'shield' } }, { role: 'archer', post: { stance: 'gunner' } }], t: 0.5, see: [[1.2, 1.5, 9.5], [0, 0.95, 0], 26] },
  strike: { men: [0, 0.07, 0.2, 0.45].map((s) => ({ role: 'guard', since: s - 1 / 60, yaw: 0.9 })).concat([0.1, 0.5, 3].map((s) => ({ role: 'caster', since: s - 1 / 60, yaw: 0.6 }))), t: 1 / 60, see: [[0, 1.5, 10.5], [0, 0.95, 0], 26] },
  shot: { men: [0.02, 0.2, 0.5, 0.95, 1.4, 1.9, 2.3].map((s) => ({ role: 'archer', since: s - 1 / 60, yaw: 1.1 })), t: 1 / 60, see: [[0, 1.5, 10.5], [0, 0.95, 0], 26] },
  run: { men: [0, 0.3, 0.6, 0.9].map((s) => ({ ...run('archer', s), yaw: 1.3, vx: 4.6 * Math.sin(1.3), vz: 4.6 * Math.cos(1.3) })).concat([0.1, 0.7].map((s) => ({ ...run('guard', s, 3), yaw: 1.3, vx: 3 * Math.sin(1.3), vz: 3 * Math.cos(1.3) })), [{ ...run('caster', 0.4, 2.7), yaw: 0.6, vx: 2.7 * Math.sin(0.6), vz: 2.7 * Math.cos(0.6) }]), t: 1 / 60, see: [[0, 1.5, 10.5], [0, 0.95, 0], 26] },
  fall: { men: ['guard', 'archer', 'caster', 'guard', 'archer', 'caster'].map((role) => ({ role, since: 1, yaw: 0.8 })), falls: [0.1, 0.25, 0.45, 0.62, 0.8, 2], t: 0, see: [[0, 2.6, 10.5], [0, 0.6, 0], 26] },
  bands: { men: Array.from({ length: 60 }, (_, i) => ({ ...run(['guard', 'caster', 'archer'][i % 3], i * 0.37, 3), x: ((i % 10) - 4.5) * 1.6, z: -Math.floor(i / 10) * 6 })), t: 0.2, see: [[1, 2.2, 7], [0, 0.9, -4], 40] },
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1500, height: 560 } })
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text())) console.log(m.type(), m.text().slice(0, 1500)) })
  await page.goto(`http://127.0.0.1:${PORT}/src/features/realistic-ai-characters/lab/index.html?faction=${FACTION}&quality=${QUALITY}`)
  await page.waitForFunction(() => window.lab?.ready, null, { polling: 200, timeout: 60000 })
  fs.mkdirSync(out, { recursive: true })
  for (const name of SHEETS.split(',')) {
    const s = SHEET[name]
    console.log(name, JSON.stringify(await page.evaluate(([s]) => {
      const { lab } = window
      lab.see(...s.see)
      lab.fresh()
      lab.cast(s.men)
      if (s.falls) lab.run(2.2, (men, t) => men.forEach((m, i) => { if (t > 2.2 - s.falls[i]) m.hp = 0 }))
      else lab.run(s.t)
      return lab.draw()
    }, [s])))
    await page.screenshot({ path: path.join(out, `${FACTION}-${name}${TAG}.png`) })
  }
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
