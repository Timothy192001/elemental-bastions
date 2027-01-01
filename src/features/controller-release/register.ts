import { Input } from '../../game/input.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'

// No final button-up sample arrives when a controller disappears. Treat
// its held moves as lost, never as releases that would fire on reconnect.
function release(runner: MoveRunner): void {
  const input = runner.input
  input['padBlock'] = false
  const pad = input['pad']
  pad.held.length = 0
  pad.shoulder = null
  pad.taken.A = pad.taken.B = pad.taken.X = pad.taken.Y = pad.taken.RT = false

  // A key or touch can already have started another move. Keep that
  // charge and any queued releases from before the disconnect.
  const queue = input['holds']
  moves: for (const id of input['padDown'].values()) {
    for (const key of input['keysDown'].values()) if (key === id) continue moves
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].id !== id) continue
      if (!queue[i].down) continue moves
      queue.splice(i, 1)
      break
    }
    if (runner['held'].id === id) runner['dropCharge']()
  }
  input['padDown'].clear()
  if (input.device() === 'pad') {
    input['last'] = window.matchMedia('(pointer: coarse), (max-width: 760px)').matches ? 'touch' : 'keys'
  }
}

const plugin: FeaturePlugin = {
  id: 'controller-release',
  label: 'Release guard and cancel held moves on controller loss',

  mount() {
    if (typeof window === 'undefined') return
    let live = true
    let player: MoveRunner | null = null
    const proto = MoveRunner.prototype
    const begin = proto.begin
    const duel = proto.begin = function (this: MoveRunner, options) {
      begin.call(this, options)
      if (live) player = this
    }
    const beginOpen = proto.beginOpen
    const field = proto.beginOpen = function (this: MoveRunner, options, host) {
      beginOpen.call(this, options, host)
      if (live) player = this
    }

    // Both the browser disconnect handler and normal polling use readPad.
    // Compare indices because a spare can take over without an empty frame.
    let index: number | null = null
    const read = Input.prototype['readPad']
    const sample = Input.prototype['readPad'] = function (this: Input) {
      const pad = read.call(this)
      if (!live) return pad
      const next = pad ? this['padIndex'] : null
      if (index !== null && index !== next) {
        this['padPrev'].length = 0
        this['padSprint'] = false
        this.padConnected = !!pad
        this.padActive = false
        if (player?.on) release(player)
      }
      index = next
      return pad
    }

    return () => {
      live = false
      player = null
      if (Input.prototype['readPad'] === sample) Input.prototype['readPad'] = read
      if (proto.begin === duel) proto.begin = begin
      if (proto.beginOpen === field) proto.beginOpen = beginOpen
    }
  },
}

export default plugin
