// The townsfolk in the running game (`npm run dev` first), one city a run: PASS / FAIL, and with OUT=<folder> pictures.
// env: PORT (47321), FACTION (stone), QUALITY (high), VIEW=city for the Giant City, PLAIN=1 the game without this feature, OUT, ROLES
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, FACTION = 'stone', QUALITY = 'high', VIEW, PLAIN, OUT, ROLES = 'merchant,smith,guard,recruit,villager' } = process.env
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 560, height: 620 } })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /Hero-grade/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  if (PLAIN) await page.route('**/hero-grade-npcs/live.ts*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const startHeroGrade = () => ({ info: () => null, dispose() {} })' }))
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, FACTION)
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async ({ f, q }) => {
    const { CityWorld } = await import('/src/bases/integration/city-details/city.ts'), { update } = CityWorld.prototype
    CityWorld.prototype.update = function (...a) {
      window.world = this
      update.apply(this, a)
    }
    window.grade = await import('/src/features/hero-grade-npcs/register.ts')
    window.__bastions.openCity(f, { quality: q, time: 'goldenHour' })
  }, { f: FACTION, q: QUALITY })
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate((v) => {
    window.__bastions.cityHold(true)
    if (v) document.querySelector(`.ebct-top [data-do="${v}"]`).click()
    window.__bastions.cityRun(4)
  }, VIEW)
  if (!PLAIN) {
    await page.waitForFunction(() => { window.__bastions.cityRun(0.2); const i = window.grade.heroGradeInfo(); return i && i.meshes && !i.waiting }, null, { polling: 300, timeout: 60000 }).catch(() => {})
    const info = await page.evaluate(() => window.grade.heroGradeInfo())
    say('everybody is dressed', info && info.meshes > 0 && !info.waiting, JSON.stringify(info))
  }
  const cost = await page.evaluate(() => { window.__bastions.cityRun(1 / 60, true); const { draws, calls, triangles, citizens, info } = window.__bastions.cityInfo(); return { draws, calls, triangles, citizens, info } })
  console.log('     a frame:', JSON.stringify(cost))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.addStyleTag({ content: 'body *:not(canvas):not(:has(canvas)) { visibility: hidden !important }' })
    const shots = []
    for (const role of ROLES.split(',')) {
      const seen = await page.evaluate((r) => {
        const { outpost, city } = window.world['districts']
        for (const d of [outpost, city]) for (const s of [d?.citizens, d?.life?.people]) {
          const f = s?.figures.find((g) => g.mind.role === r)
          if (!f) continue
          // (where it is drawn: its row of the instances)
          s.group.updateWorldMatrix(true, true)
          const e = f.crew.mesh.instanceMatrix.array, i = f.row * 16, V = window.world.scene.position.clone()
          const at = V.set(e[i + 12], e[i + 13], e[i + 14]).applyMatrix4(f.crew.mesh.matrixWorld).clone(), to = V.set(e[i + 8], e[i + 9], e[i + 10]).transformDirection(f.crew.mesh.matrixWorld)
          const a = Math.atan2(to.x, to.z) + 0.45
          window.__bastions.cityView([at.x + Math.sin(a) * 2.7, at.y + 1.6, at.z + Math.cos(a) * 2.7], [at.x, at.y + 1, at.z])
          window.__bastions.cityRun(1 / 60, true)
          return true
        }
        return false
      }, role)
      if (!seen) { console.log('     nobody to picture:', role); continue }
      shots.push((await page.screenshot({ type: 'jpeg', quality: 88 })).toString('base64'))
    }
    const sheet = await browser.newPage({ viewport: { width: 560 * shots.length || 560, height: 620 } })
    await sheet.setContent(`<body style="margin:0;display:flex">${shots.map((s) => `<img src="data:image/jpeg;base64,${s}">`).join('')}`)
    await sheet.screenshot({ path: path.join(OUT, `${FACTION}-city${PLAIN ? '-before' : ''}.jpg`), type: 'jpeg', quality: 88 })
    await sheet.close()
  }
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForFunction(() => !window.grade.heroGradeInfo()?.meshes, null, { polling: 200, timeout: 6000 }).catch(() => {})
  const left = await page.evaluate(() => window.grade.heroGradeInfo())
  if (!PLAIN) say('nothing kept once the city is closed', left && left.meshes === 0 && left.shapes === 0, JSON.stringify(left))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
