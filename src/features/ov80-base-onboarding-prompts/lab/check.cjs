// The first steps in the built game (`npm run build` first), PASS / FAIL, with fingers on a phone, one to two minutes a part:
//
//   PART=steps,cross node src/features/ov80-base-onboarding-prompts/lab/check.cjs     SIZE=844x390|390x844   OUT=<folder> (pictures)
//     steps   a new player: the guide first, then the list, also beside the minimap; building and training tick it
//     attack  a first soldier, then Attack at the War Gate: ticked by the launch, its last words, gone for good
//     defend  the same with Defend, which is fought on the base's own walls
//     cross   put away with its cross, and not there at the next visit
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')
const { SIZE = '844x390', PART = 'steps,attack,defend,cross', OUT, ROOT = 'dist' } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()

async function play(part) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(120000)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s ${SIZE} ${part}: ${what}`, ok ? '' : more) }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|Ignored attempt to cancel/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((part) => {
    if (localStorage.getItem('eb_settings')) return
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
    if (part !== 'steps') localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ over: true, done: [] }))
    if (part === 'attack' || part === 'defend') localStorage.setItem('eb_base_steps_v1', JSON.stringify({ over: false, done: ['build', 'train'] }))
  }, part)
  const b = (name, ...a) => page.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const until = (f, arg) => page.waitForFunction(f, arg ?? null, { polling: 100 })
  const press = (sel) => page.locator(sel).filter({ visible: true }).first().tap()
  const shot = async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${part}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 85 }) } }
  const list = () => page.evaluate(() => {
    const e = document.querySelector('.ebop')
    return e?.checkVisibility() ? [...e.querySelectorAll('li')].map((x) => x.className).join() || e.textContent : null
  })
  const shows = (want) => until((w) => {
    const e = document.querySelector('.ebop')
    const is = e?.checkVisibility() ? [...e.querySelectorAll('li')].map((x) => x.className).join() || 'bye' : 'none'
    return is === w
  }, want)
  const inBase = () => until(() => window.__bastions.cityInfo()?.ready)
  /** At the War Gate, on foot. (Held, the city draws nothing by itself: a software renderer has better things to do.) */
  const gate = async (way) => {
    await b('cityHold', true)
    const [, x, z] = (await b('cityPoints')).find(([l]) => l === 'War Gate')
    await b('cityWarp', x, z, 0)
    await b('cityRun', 0.2)
    await press('.ebwk-prompt')
    await press(`.ebga-way[data-go="${way}"]`)
  }
  const farewell = async () => {
    await shows('bye')
    await judge('its last words')
    await shot('bye')
    await shows('none')
    say('and then it is gone for good', (await kept()).over && !(await page.locator('.ebop').count()))
  }
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_base_steps_v1')))
  /** On the screen, over nothing a player reads or presses; a finger goes through it, but not through its cross. */
  const judge = async (where) => {
    const r = await page.evaluate(() => {
      const e = document.querySelector('.ebop')
      const box = (x) => { const { left, top, right, bottom } = x.getBoundingClientRect(); return [left, top, right, bottom].map(Math.round) }
      const [l, t, R, B] = box(e)
      const over = [...document.querySelectorAll('.ebct-root :is(button,p,h2,.ebnv-dial,.ebcx-strip canvas,.ebfr-thumb,.ebfr-thumb b),.ebhr-card,.ebtl-toast.on,.ebdq-note.on,.ebcs-say')].filter((o) => !e.contains(o) && o.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .filter((o) => { const [a, c, d, f] = box(o); return d - a > 1 && l < d - 1 && R > a + 1 && t < f - 1 && B > c + 1 }).map((o) => `${o.tagName}.${o.className} ${box(o)}`)
      const x = e.querySelector('button')
      const [xl, xt, xr, xb] = box(x)
      return { box: [l, t, R, B], over, in: l >= 0 && t >= 0 && R <= innerWidth && B <= innerHeight, wide: e.scrollWidth <= e.clientWidth + 1, through: !e.contains(document.elementFromPoint(l + 30, B - 8)), cross: xr - xl >= 44 && xb - xt >= 44 && document.elementFromPoint((xl + xr) / 2, (xt + xb) / 2) === x }
    })
    say(`${where}: on the screen, over nothing, touches pass, the cross is 44 px`, r.in && r.wide && !r.over.length && r.through && r.cross, JSON.stringify(r))
    if (!bad) console.log('     box', r.box.join())
  }

  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await until(() => window.__bastions && document.getElementById('boot').hidden)
    await b('openCity')
    await inBase()
    if (part === 'cross') {
      await shows('next,,')
      await press('.ebop button')
      await shows('none')
      say('the cross puts it away', (await kept()).over && !(await page.locator('.ebop').count()))
      await b('closeCity')
      await page.waitForTimeout(500)
      await b('openCity')
      await inBase()
      await page.waitForTimeout(2000)
      say('and it is not there at the next visit', (await list()) === null)
    } else if (part === 'steps') {
      await until(() => document.querySelector('.ebgd-root:not([hidden])'))
      await page.waitForTimeout(1500)
      say('the guide has the first word', (await list()) === null, await list())
      await page.locator('.ebgd-hint button').filter({ hasText: 'Skip' }).tap()
      await shows('next,,')
      await page.waitForTimeout(700)
      await judge('the list')
      await shot('list')
      await press('.eb-hud-menu-btn')
      await press('.ebhc-tile:has-text("Minimap")')
      await press('.ebhc-close')
      await page.waitForTimeout(500)
      await judge('beside the minimap')
      await shot('minimap')
      await press('.eb-hud-menu-btn')
      await press('.ebhc-tile:has-text("Build")')
      await press('.ebct-builder [data-do=place]')
      say('it stands aside for the Build sheet', (await list()) === null)
      await press('.ebct-builder .ebct-row [data-do=build]')
      await b('cityHold', true)
      await shows('done,next,')
      say('building ticks the first', true)
      await b('openBase', 'army')
      await press('.ebtr-train')
      await page.waitForTimeout(500)
      await press('.ebtr-close')
      await shows('done,done,next')
      say('training ticks the second', true)
    } else {
      await shows('done,done,next')
      if (part === 'defend') {
        await gate('defend')
        await press('.ebtk-way')
        await until(() => window.__bastions.cityInfo()?.defense)
        await until(() => JSON.parse(localStorage.getItem('eb_base_steps_v1')).done.length === 3)
        say('manning the walls ticks the last, and nothing of it is up there', (await list()) === null)
        await b('cityDefend', false)
        await farewell()
      } else {
        await b('cityHold', true)
        await b('openBase', 'army')
        await press('.ebtr-train')
        await until(() => /^[1-9]\d* trained/.test(document.querySelector('.ebtr-soldier h3 span').textContent))
        await press('.ebtr-close')
        await gate('attack')
        // (a tactic, a road and a rival are asked for on the way: the first of each)
        for (let i = 0; (await page.evaluate(() => window.__bastions.state)) === 'menu' && i < 150; i++) {
          for (const sel of ['.ebtk-way', '.ebsp-go', '.ebqs-ai']) if (await page.locator(sel).first().isVisible()) { await page.locator(sel).first().tap({ timeout: 2000 }).catch(() => {}); break }
          await page.waitForTimeout(200)
        }
        await until(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up)
        say('launching the siege ticks the last, and nothing of it is in there', (await kept()).done.length === 3 && !(await page.locator('.ebop').count()), JSON.stringify(await kept()))
        await until(() => { window.__bastions.siegeSkip(); return window.__bastions.state === 'play' })
        await page.evaluate(() => window.__bastions.siegeMatch().end('attacker', 'citadel-captured'))
        await until(() => window.__bastions.state === 'ended')
        await page.waitForTimeout(3000)
        await press((await page.locator('.ebcf-home').first().isVisible()) ? '.ebcf-home' : '#rechoose')
        await page.waitForTimeout(1500)
        if (!(await b('cityInfo'))) await b('openCity')
        await inBase()
        await b('closeBase')
        await farewell()
      }
    }
  } catch (e) {
    say('it can be played to the end', false, e.message.split('\n').slice(0, 4).join(' '))
    await shot('stuck')
  }
  say('no error at all', !errors.length, errors.slice(0, 4).join(' | '))
  await browser.close()
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  await Promise.all(PART.split(',').map(play))
  server.close()
  console.log(bad ? `${bad} FAILED` : 'the first steps pass', `${((Date.now() - t0) / 1000).toFixed(0)} s`)
  process.exit(bad ? 1 : 0)
})()
