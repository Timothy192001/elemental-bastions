// The campaign map in a real page, PASS / FAIL, on four screens: sizes, locks, launching, stars, looks, keys, reload.
// Start `npm run dev`, then: node src/bases/city-expansion/single-player-campaign/lab/check.cjs [picture folder]
const fs = require('fs')
const { chromium } = require('playwright')
const out = process.argv[2]
const LAB = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/single-player-campaign/lab/`
const SCREENS = { desktop: [1280, 800, 'tide'], phone: [844, 390, 'flame'], small: [667, 375, 'gale'], upright: [390, 844, 'stone'] }
let bad = 0

/** In the page: every button big enough, whole and not covered; nothing on the map over its neighbour or off the map. */
function misfits() {
  const wrong = []
  const root = document.querySelector('.ebsc-root')
  if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight) wrong.push('the page scrolls')
  const seen = (e) => e.getClientRects().length > 0
  for (const b of [...root.querySelectorAll('button')].filter(seen)) {
    b.scrollIntoView({ block: 'nearest' })
    const q = b.getBoundingClientRect()
    const id = b.dataset.mission || b.textContent
    if (q.height < 43.5 || q.width < 43.5) wrong.push(`${id} is ${q.width}x${q.height}`)
    if (q.left < 0 || q.top < 0 || q.right > innerWidth || q.bottom > innerHeight) wrong.push(`${id} runs off`)
    if (!b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2))) wrong.push(`${id} is covered`)
  }
  const map = root.querySelector('.ebsc-map').getBoundingClientRect()
  if (!map.width) return wrong
  const name = (e) => `${e.dataset.mission || (e.closest('[data-mission]') || e).dataset.mission || ''} ${e.className} ${e.textContent.trim()}`.trim()
  const box = [...root.querySelectorAll('.ebsc-node, .ebsc-stars, .ebsc-region, .ebsc-home')].map((e) => [e, e.getBoundingClientRect()]).filter(([, q]) => q.width)
  for (const [e, q] of box) if (q.left < map.left || q.top < map.top || q.right > map.right || q.bottom > map.bottom) wrong.push(`${name(e)} leaves the map`)
  box.forEach(([a, p], i) => box.slice(i + 1).forEach(([b, q]) => {
    if (a.contains(b) || b.contains(a)) return
    const w = Math.min(p.right, q.right) - Math.max(p.left, q.left)
    const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)
    if (w > 2 && h > 2) wrong.push(`${name(a)} meets ${name(b)}`)
  }))
  const info = root.querySelector('.ebsc-info')
  if (info.scrollWidth > info.clientWidth) wrong.push('the panel scrolls sideways')
  if (info.clientHeight < 130) wrong.push(`the panel is only ${info.clientHeight} high`)
  return wrong
}

async function run(browser, name) {
  const [width, height, faction] = SCREENS[name]
  const say = (what, ok, more = '') => {
    if (!ok) bad++
    console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, ok ? '' : more)
  }
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: out ? 2 : 1, ...(name === 'desktop' ? {} : { isMobile: true, hasTouch: true }) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text())
  })
  const load = async (q = '') => {
    await page.goto(`${LAB}?faction=${faction}${q}`)
    await page.waitForFunction(() => window.campaignLab)
  }
  const text = (sel) => page.textContent(sel)
  const node = (id) => page.click(`[data-mission="${id}"]`)
  const state = (id) => page.getAttribute(`[data-mission="${id}"]`, 'data-state')
  const go = '[data-do="launch"]'
  const isOpen = () => page.evaluate(() => window.campaignLab.map.isOpen)
  const shot = async (n) => {
    if (!out) return
    fs.mkdirSync(out, { recursive: true })
    await page.screenshot({ path: `${out}/${name}-${n}.jpg`, type: 'jpeg', quality: 88 })
  }
  const fit = async (what) => {
    const r = await page.evaluate(misfits)
    say(`${what} fits`, !r.length, r.join('; '))
  }

  await load()
  say('four outposts are open', (await page.$$('.ebsc-node[data-state="open"]')).length === 4 && (await page.$$('.ebsc-node[data-state="locked"]')).length === 8)
  say('it opens on the first mission', /Kitewatch Post/.test(await text('.ebsc-info')))
  await fit('a new campaign')
  await node('stone-keep')
  say('a locked one says why, and cannot be started', /Take Rubble Post first/.test(await text('.ebsc-why')) && (await page.isDisabled(go)), await text('.ebsc-why'))
  await node('tide-outpost')
  await page.click(go)
  const sent = await page.evaluate(() => window.campaignLab.launched[0])
  say('the siege goes out, with the map closed', sent.preset.faction === 'tide' && sent.preset.skill === 'recruit' && sent.mission.id === 'tide-outpost' && !(await isOpen()), JSON.stringify(sent))
  await page.evaluate(() => {
    window.campaignLab.end({ won: true, seconds: 100, sent: 10, fallen: 1 })
    window.campaignLab.open()
  })
  say('three stars, and the keep is open', /3 of 36/.test(await text('.ebsc-total')) && (await state('tide-outpost')) === 'taken' && (await state('tide-keep')) === 'open')
  await page.click('[data-do="view"]')
  await page.click('[data-look="tide-outpost"]')
  say('its look goes up', (await page.getAttribute('[data-look="tide-outpost"]', 'aria-pressed')) === 'true' && (await page.evaluate(() => document.activeElement.dataset.look === 'tide-outpost')))
  await fit('the list of looks')
  await load('&keep=1')
  say('all of it is there after a reload', /3 of 36/.test(await text('.ebsc-total')) && (await page.evaluate(() => window.campaignLab.load().worn.banners === 'tide-outpost')))

  await load('&stars=17')
  await node('flame-keep')
  await fit('half a campaign')
  await shot('map')
  await page.click('[data-do="view"]')
  await shot('looks')
  await load('&stars=36')
  await fit('a finished campaign')
  await shot('done')

  await load('&blocked=1')
  say('nobody to send: it says so', /Train fighters first/.test(await text('.ebsc-why')) && (await page.isDisabled(go)))
  await load()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  say('the arrow keys walk the map', await page.evaluate(() => !!document.activeElement.dataset.mission))
  for (let i = 0; i < 20; i++) await page.keyboard.press('Tab')
  say('Tab stays on the screen', await page.evaluate(() => !!document.activeElement.closest('.ebsc-root')))
  await page.keyboard.press('Escape')
  say('Escape closes it', !(await isOpen()) && (await page.evaluate(() => !document.querySelector('.ebsc-root').getClientRects().length)))
  say('no errors', !errors.length, errors.join('\n'))
  await ctx.close()
}

async function main() {
  const browser = await chromium.launch()
  await Promise.all(Object.keys(SCREENS).map((n) => run(browser, n)))
  await browser.close()
  process.exit(bad ? 1 : 0)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
