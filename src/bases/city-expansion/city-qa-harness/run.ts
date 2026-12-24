// The run itself: every city in turn, built, shown, measured, taken down again.
import type { FactionId } from '../../core/index.ts'
import {
  QA_BUDGETS, QA_FACTIONS, QA_LOOK, QA_RULES, QA_TIERS, QA_VIEWPORTS,
  type CityQaBudget, type CityQaLook, type CityQaProfile, type CityQaTier, type CityQaViewport,
} from './config.ts'
import { cityFingerprint } from './fingerprint.ts'
import { judgeCell, judgeDistinct, judgeGrowth } from './judge.ts'
import { percentile } from './pixels.ts'
import { createCityQaStage } from './stage.ts'
import type { CityQaCell, CityQaCrossCheck, CityQaReport, CityQaRequest, CityQaSource, CityQaStage, CityQaViewId } from './types.ts'

export interface CityQaOptions {
  /** The modules to check, each on its own. */
  sources: readonly CityQaSource[]
  /** The same seed gives the same run. 1 if left out. */
  seed?: number
  factions?: readonly FactionId[]
  tiers?: readonly CityQaTier[]
  viewports?: readonly Readonly<CityQaViewport>[]
  budgets?: Partial<Record<CityQaProfile, Partial<CityQaBudget>>>
  look?: Partial<CityQaLook>
  /** Timed frames a city. */
  frames?: number
  /** Where to draw; one is made, and disposed of afterwards, if left out. Handed in, it stays yours. */
  stage?: CityQaStage
  /** Right after a view was drawn, while its picture is still on the canvas. */
  onShot?(request: CityQaRequest, viewport: Readonly<CityQaViewport>, view: CityQaViewId, source: string): void
  onCell?(cell: CityQaCell): void
}

const VIEWS: readonly CityQaViewId[] = ['aerial', 'gate', 'street']
const now = (): number => performance.now()
/** Lets the page breathe between cities. */
const pause = (): Promise<void> => new Promise((done) => setTimeout(done, 0))
const words = (e: unknown): string => (e instanceof Error ? e.message : String(e))

export async function runCityQaChecks(options: CityQaOptions): Promise<CityQaReport> {
  const seed = Math.trunc(options.seed ?? 1) || 0
  const factions = options.factions ?? QA_FACTIONS
  const tiers = options.tiers ?? QA_TIERS
  const viewports = options.viewports ?? QA_VIEWPORTS
  if (!options.sources.length || !factions.length || !tiers.length || !viewports.length) throw new Error('runCityQaChecks: nothing to check')
  const look = { ...QA_LOOK, ...options.look }
  const stage = options.stage ?? createCityQaStage()
  const timingJudged = !stage.gpu.software
  const cells: CityQaCell[] = []
  const cross: CityQaCrossCheck[] = []

  const oneCity = async (source: CityQaSource, request: CityQaRequest, viewport: Readonly<CityQaViewport>): Promise<CityQaCell> => {
    const cell: CityQaCell = {
      source: source.id, faction: request.faction, tier: request.tier, viewport: viewport.id, profile: viewport.profile,
      status: 'missing', drawCalls: 0, triangles: 0, frame: { median: 0, p95: 0, frames: 0 }, buildMs: 0, span: 0, shots: [], checks: [],
    }
    stage.errors()
    const from = now()
    let mount
    try {
      mount = await source.mount(request)
    } catch (e) {
      return { ...cell, status: 'fail', checks: [{ id: 'build', verdict: 'fail', detail: words(e) }] }
    }
    if (!mount) return { ...cell, checks: [{ id: 'build', verdict: 'skip', detail: 'this module has no such city' }] }
    const buildMs = now() - from
    try {
      stage.show(mount)
      const shots = VIEWS.map((view) => {
        const shot = stage.shoot(view)
        options.onShot?.(request, viewport, view, source.id)
        return shot
      })
      const frames = Math.max(1, options.frames ?? (timingJudged ? QA_RULES.frames : QA_RULES.softwareFrames))
      const times = stage.time(frames, timingJudged ? QA_RULES.warmFrames : 0)
      const p95 = percentile(times, 0.95)
      const checks = judgeCell(
        { shots, frameP95: p95, timingJudged, errors: stage.errors() },
        { ...QA_BUDGETS[viewport.profile], ...options.budgets?.[viewport.profile] },
        look,
      )
      return {
        ...cell,
        status: checks.some((c) => c.verdict === 'fail') ? 'fail' : 'pass',
        drawCalls: Math.max(...shots.map((s) => s.drawCalls)),
        triangles: Math.max(...shots.map((s) => s.triangles)),
        frame: { median: percentile(times, 0.5), p95, frames: times.length },
        buildMs, span: stage.span(), shots, checks,
      }
    } catch (e) {
      return { ...cell, status: 'fail', buildMs, checks: [{ id: 'draw', verdict: 'fail', detail: words(e) }] }
    } finally {
      stage.clear()
      mount.dispose()
    }
  }

  /** The smallest city three times over: same seed, same seed, next seed. Nothing may be left behind the second time. */
  const repeat = async (source: CityQaSource, faction: FactionId, viewport: Readonly<CityQaViewport>): Promise<void> => {
    const tier = tiers.reduce((a, b) => (b < a ? b : a))
    const seen: { print: string; geometries: number; textures: number }[] = []
    try {
      for (const s of [seed, seed, seed + 1]) {
        const mount = await source.mount({ faction, tier, seed: s, profile: viewport.profile })
        if (!mount) return
        try {
          const print = cityFingerprint(mount.root)
          stage.show(mount)
          stage.shoot('aerial')
          seen.push({ print, geometries: 0, textures: 0 })
        } finally {
          stage.clear()
          mount.dispose()
        }
        Object.assign(seen[seen.length - 1], stage.memory())
        await pause()
      }
    } catch (e) {
      cross.push({ source: source.id, subject: faction, id: 'same seed', verdict: 'fail', detail: words(e) })
      return
    }
    const [a, b, c] = seen
    const geometries = b.geometries - a.geometries
    const textures = b.textures - a.textures
    const subject = `${faction} tier ${tier}`
    cross.push(
      { source: source.id, subject, id: 'same seed', verdict: a.print === b.print ? 'pass' : 'fail', detail: a.print === b.print ? 'gives the same city' : `gave ${a.print}, then ${b.print}` },
      { source: source.id, subject, id: 'next seed', verdict: a.print !== c.print ? 'pass' : 'fail', detail: a.print !== c.print ? 'gives another city' : 'gave the same city' },
      { source: source.id, subject, id: 'dispose', verdict: geometries <= 0 && textures <= 0 ? 'pass' : 'fail', detail: `${Math.max(0, geometries)} geometries and ${Math.max(0, textures)} textures left behind by a second city` },
    )
  }

  try {
    for (const source of options.sources) {
      for (const viewport of viewports) {
        stage.setViewport(viewport)
        for (const faction of factions) {
          for (const tier of tiers) {
            const cell = await oneCity(source, { faction, tier, seed, profile: viewport.profile }, viewport)
            cells.push(cell)
            options.onCell?.(cell)
            await pause()
          }
        }
      }
      // On the last viewport: what a seed gives does not hang on the size of the picture.
      const last = viewports[viewports.length - 1]
      const built = new Set(cells.filter((c) => c.source === source.id && c.shots.length > 0).map((c) => c.faction))
      for (const faction of factions) if (built.has(faction)) await repeat(source, faction, last)
      cross.push(...judgeGrowth(source.id, cells), ...judgeDistinct(source.id, cells))
    }
  } finally {
    if (!options.stage) stage.dispose()
  }

  const totals = { pass: 0, fail: 0, missing: 0 }
  for (const c of cells) totals[c.status]++
  const failed = totals.fail > 0 || cross.some((c) => c.verdict === 'fail')
  const verdict = failed ? 'fail' : totals.missing > 0 ? 'incomplete' : 'pass'
  return { seed, gpu: { ...stage.gpu }, timingJudged, cells, cross, totals, verdict, passed: verdict === 'pass' }
}
