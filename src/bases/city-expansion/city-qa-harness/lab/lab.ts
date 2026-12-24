// Dev-only page, outside the game build: run.cjs drives it, and a phone on the same network can open it for real frame
// times. `npm run dev`, then http://<this machine>:47321/src/bases/city-expansion/city-qa-harness/lab/
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import {
  createCityQaStage, factionKitSource, formatCityQaReport, growingCitySource, runCityQaChecks,
  type CityModule, type CityQaReport, type CityQaSource, type CityQaTier,
} from '../index.ts'

// A module whose pull request is not merged yet is simply not found.
const kits = import.meta.glob<CityModule>('../../../city-factions/*/index.ts')
const growing = import.meta.glob<CityModule>('../../growth-tiers/index.ts')

/** Bare grey boxes, a mesh each: what the harness must turn down. */
const control: CityQaSource = {
  id: 'control',
  mount({ tier }) {
    const root = new THREE.Group()
    const box = new THREE.BoxGeometry(5, 8, 5)
    const mat = new THREE.MeshBasicMaterial({ color: 0x8a8f94 })
    const n = tier * 6
    for (let i = 0; i < n * n; i++) {
      const mesh = new THREE.Mesh(box, mat)
      mesh.position.set(((i % n) - n / 2) * 7, 4, (Math.floor(i / n) - n / 2) * 7)
      root.add(mesh)
    }
    return { root, dispose: () => { box.dispose(); mat.dispose() } }
  },
}

interface Ask {
  sources?: string[]
  factions?: FactionId[]
  tiers?: CityQaTier[]
  seed?: number
  shots?: boolean
}

const out = document.getElementById('out') as HTMLElement
const canvas = document.getElementById('stage') as HTMLCanvasElement

async function sources(wanted: readonly string[]): Promise<CityQaSource[]> {
  const found: Partial<Record<FactionId, CityModule>> = {}
  for (const id of FACTION_IDS) found[id] = await kits[`../../../city-factions/${id}/index.ts`]?.()
  const all: Record<string, CityQaSource> = {
    kits: factionKitSource(found),
    growing: growingCitySource(await growing['../../growth-tiers/index.ts']?.()),
    control,
  }
  return wanted.map((id) => {
    if (!all[id]) throw new Error(`no such source: ${id}`)
    return all[id]
  })
}

const cityQa = {
  /** Pictures by name, as data URLs, when `shots` was asked for. */
  pictures: {} as Record<string, string>,
  async run(ask: Ask = {}): Promise<{ report: CityQaReport; text: string }> {
    const stage = createCityQaStage({ canvas })
    cityQa.pictures = {}
    try {
      const report = await runCityQaChecks({
        sources: await sources(ask.sources ?? ['kits', 'growing']),
        factions: ask.factions,
        tiers: ask.tiers,
        seed: ask.seed,
        stage,
        onShot(q, viewport, view, source) {
          if (ask.shots) cityQa.pictures[`${source.replaceAll(' ', '-')}_${q.faction}-${q.tier}_${viewport.id}_${view}`] = canvas.toDataURL('image/jpeg', 0.85)
        },
        onCell: (c) => console.log(`[city-qa] ${c.status} ${c.source}: ${c.faction} ${c.tier} ${c.viewport}`),
      })
      const text = formatCityQaReport(report)
      out.textContent = text
      return { report, text }
    } finally {
      stage.dispose()
    }
  },
}
declare global {
  interface Window {
    cityQa: typeof cityQa
  }
}
window.cityQa = cityQa

const button = document.getElementById('run') as HTMLButtonElement
button.onclick = () => {
  button.disabled = true
  out.textContent = 'Running...'
  cityQa.run().catch((e) => { out.textContent = String(e) }).finally(() => { button.disabled = false })
}
