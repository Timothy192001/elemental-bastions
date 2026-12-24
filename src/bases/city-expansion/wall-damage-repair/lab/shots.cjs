// Pictures from the lab (dev server running): node src/bases/city-expansion/wall-damage-repair/lab/shots.cjs <outDir>
// Env: PORT (47321), ONLY (a sheet: stages / gate / repair / fire), TIER, W / H of one picture.
const { chromium } = require('playwright')
const fs = require('fs')
const { PORT = 47321, ONLY, TIER = 'high', W = 480, H = 320 } = process.env
const out = process.argv[2] || 'shots'
const WALL = "l.view([-25, 5.5, 60], [-21, 3.6, 42], 42)", GATE = "l.view([5, 4.4, 60], [0, 3.6, 42], 42)"
const stage = (id, share, view) => `l.hurt('${id}', ${share}); l.run(4); ${view}`
const BREAK = "l.city().beginWave(); l.hurt('front-left-2', 0); l.hurt('war-gate', 0.2); l.city().fire.ignite('stall-2'); l.run(1); l.city().endWave();"
const SHEETS = {
  stages: { rows: ['stone', 'flame', 'tide', 'gale'], cells: [['sound', stage('front-left-2', 1, WALL)], ['scarred', stage('front-left-2', 0.8, WALL)], ['cracked', stage('front-left-2', 0.5, WALL)], ['crumbling', stage('front-left-2', 0.2, WALL)], ['breached', stage('front-left-2', 0, WALL)]] },
  gate: { rows: ['stone', 'tide'], cells: [['sound', stage('war-gate', 1, GATE)], ['cracked', stage('war-gate', 0.5, GATE)], ['crumbling', stage('war-gate', 0.2, GATE)], ['breached', stage('war-gate', 0, GATE)]] },
  repair: { rows: ['stone', 'gale'], cells: [
    ['crews walk out', BREAK + "l.run(4); const w = l.city().crews.workers[3]; l.view([w.x + 5, 3, w.z + 6], [w.x, 1, w.z], 42)"],
    ['filling the gap', BREAK + "while (!(l.city().damage.record('front-left-2').closing > 0.55)) l.run(0.5); l.view([-12, 4.2, 27], [-20, 2.6, 41], 48)"],
    ['mended, inside', BREAK + "l.run(100); l.view([-12, 4.2, 27], [-20, 2.8, 41], 48)"],
    ['mended, outside', BREAK + "l.run(100); " + WALL]] },
  fire: { rows: ['stone', 'flame'], cells: ['just caught', 'blazing', 'spread', 'being put out'].map((n, i) => [n, `l.city().beginWave(); l.hurt('back-1', 0); l.city().fire.ignite('stall-2'); l.run(${[2.5, 14, 34, 34][i]}); ${i === 3 ? "l.city().endWave(); while (!l.city().crews.workers.some((w) => w.task === 'dousing')) l.run(0.2); l.run(3);" : ''} const b = l.city().fire.state('stall-2').building, k = Math.sign(b.x); l.view([b.x - k * 13, 6, b.z + 9], [b.x, 2.6, b.z], 50)`]) },
}
;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const sheet = async (name) => {
    const p = await b.newPage({ viewport: { width: 640, height: 400 } })
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('console', (m) => (m.type() === 'error' || /shader|WebGL.*(error|invalid)/i.test(m.text())) && errors.push(m.text().slice(0, 500)))
    await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/wall-damage-repair/lab/index.html`)
    await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
    const { rows, cells } = SHEETS[name]
    await p.evaluate(({ w, h }) => Object.assign((window.sheet = document.createElement('canvas')), { width: w, height: h }), { w: W * cells.length, h: H * rows.length })
    for (const [r, f] of rows.entries()) for (const [c, [label, act]] of cells.entries())
      await p.evaluate(`(() => { const l = window.lab; l.setup('${f}', '${TIER}'); { ${act} } l.frame(${W}, ${H});
        const g = window.sheet.getContext('2d'); g.drawImage(document.querySelector('canvas'), ${c * W}, ${r * H}, ${W}, ${H}); g.font = '15px sans-serif'; g.fillText('${f}: ${label}', ${c * W + 8}, ${r * H + 19}) })()`)
    fs.writeFileSync(`${out}/${name}.jpg`, Buffer.from((await p.evaluate(() => window.sheet.toDataURL('image/jpeg', 0.86))).split(',')[1], 'base64'))
    if (name === 'repair') console.log(JSON.stringify(await p.evaluate((t) => { const l = window.lab; l.setup('stone', t); l.city().hitWall('front-left-2', 1e6); l.city().hitWall('left-2', 800); l.city().fire.ignite('stall-1'); l.run(12); l.view([-28, 26, 66], [-6, 3, 30]); l.frame(844, 390); return l.info() }, TIER)))
    await p.close()
  }
  await Promise.all(Object.keys(SHEETS).filter((n) => !ONLY || ONLY.split(',').includes(n)).map(sheet))
  console.log(JSON.stringify({ errors: [...new Set(errors)] }))
  await b.close()
})()
