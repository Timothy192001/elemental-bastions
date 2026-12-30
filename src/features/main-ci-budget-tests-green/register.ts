import type { InstancedMesh } from 'three'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import { trapLook, type Trap, type TrapField, type TrapLook } from '../../bases/siege/defense/traps/index.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeaturePlugin } from '../types.ts'

// The artwork is optional. In the game its calm() reads a full settings copy
// for the clock and again for every active trap. Sample once for the picture.
interface Picture {
  host: { calm(): boolean }
  begin(dt: number): void
  end(): void
}
const art: Record<string, { prototype: Picture }> = import.meta.env
  ? import.meta.glob<{ prototype: Picture }>('../siege-trap-looks/looks.ts', { eager: true, import: 'TrapLooks' })
  : {}

function shareMotionSetting() {
  const proto = Object.values(art)[0]?.prototype
  if (!proto?.begin || !proto.end) return
  let host: Picture['host'] | undefined
  let calm = false
  const sample = () => calm
  let read = sample
  function release() {
    if (host?.calm === sample) host.calm = read
    host = undefined
    read = sample
  }
  const start = around(proto, 'begin', (own, active) => function (this: Picture, dt) {
    if (!active()) return own.call(this, dt)
    release()
    calm = this.host.calm()
    host = this.host
    read = host.calm
    host.calm = sample
    try {
      own.call(this, dt)
    } catch (error) {
      release()
      throw error
    }
  })
  const finish = around(proto, 'end', (own) => function (this: Picture) {
    release()
    own.call(this)
  })
  return () => {
    release()
    finish()
    start()
  }
}

// The trap pass shares its sheets with the barrier drawn immediately before it.
// Keep the per-trap call dynamic so the siege artwork and the original fallback
// both receive the same traps, in the same order, through their usual hook.
interface TrapPass {
  match: { o: { player: string }; traps: TrapField<number> }
  plates: InstancedMesh
  spikes: InstancedMesh
  sheets: InstancedMesh
  nPlates: number
  nSpikes: number
  nSheets: number
  showTraps(): void
  trap(t: Trap, look: Readonly<TrapLook>, mine: boolean): void
}

const plugin: FeaturePlugin = {
  id: 'main-ci-budget-tests-green',
  label: 'Reuse siege trap drawing buffers',
  mount() {
    const proto = SiegeWorld.prototype as unknown as TrapPass
    if (typeof proto.showTraps !== 'function' || typeof proto.trap !== 'function') return
    // Like showTraps in defense/traps, the look is borrowed until draw returns.
    const look: TrapLook = { open: 0, glow: 0, opacity: 0, radius: 0 }
    const restoreMotion = shareMotionSetting()
    const restorePass = around(proto, 'showTraps', (original, active) => function (this: TrapPass) {
      if (!active()) return original.call(this)
      this.nPlates = this.nSpikes = 0
      const mine = this.match.o.player !== 'attacker'
      const traps = this.match.traps.traps
      for (let i = 0; i < traps.length; i++) {
        const t = traps[i]
        if (trapLook(t, look).opacity > 0) this.trap(t, look, mine)
      }

      // Empty pools need their count cleared, but have no data to upload.
      const plates = this.plates
      const spikes = this.spikes
      const sheets = this.sheets
      plates.count = this.nPlates
      spikes.count = this.nSpikes
      sheets.count = this.nSheets
      if (plates.count) {
        plates.instanceMatrix.needsUpdate = true
        if (plates.instanceColor) plates.instanceColor.needsUpdate = true
      }
      if (spikes.count) spikes.instanceMatrix.needsUpdate = true
      if (sheets.count) {
        sheets.instanceMatrix.needsUpdate = true
        sheets.geometry.getAttribute('aLife').needsUpdate = true
        sheets.geometry.getAttribute('aWind').needsUpdate = true
      }
    })
    return () => {
      restorePass()
      restoreMotion?.()
    }
  },
}

export default plugin
