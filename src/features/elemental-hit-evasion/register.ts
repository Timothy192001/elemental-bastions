import { gettingUpSafely } from '../../combat/hit-reactions/machine.ts'
import { AwakenRunner } from '../../game/awaken-run.ts'
import { KitRunner, type KitHitOpts, type KitHost, type KitUnit } from '../../game/kit-run.ts'
import { isInvulnerable, type MoveState } from '../../game/move.ts'
import { StormRunner } from '../../game/storm-run.ts'
import { follow, swap } from '../arena-combat-balance/listen.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & { mv: MoveState; role: string; guard: number; downT: number }
type Hit = KitHost['hit']

function fighter(unit: KitUnit): unit is Fighter {
  return 'dodgeT' in unit.mv && 'guard' in unit && 'downT' in unit
}

const plugin: FeaturePlugin = {
  id: 'elemental-hit-evasion',
  label: 'Keep dodged elemental hits from stunning or launching fighters',
  mount() {
    let live = true
    let pending: KitHitOpts | undefined
    let freeze: { runner: KitRunner; keep?: KitRunner['prisons'] } | undefined

    // The player's move can also grant protection. Observe the host's
    // decision once, since reading this getter signals the timed counter.
    const moves = MoveRunner.prototype
    const own = Object.getOwnPropertyDescriptor(moves, 'untouched')!
    const check = function (this: MoveRunner): boolean {
      const safe = own.get!.call(this) as boolean
      if (live && safe && pending) pending.stun = pending.launch = 0
      return safe
    }
    Object.defineProperty(moves, 'untouched', { ...own, get: check })

    const protect = (hit: Hit): Hit => function (this: KitRunner | KitHost, target, caster, damage, opts) {
      if (!live) return hit.call(this, target, caster, damage, opts)
      const previous = pending
      pending = undefined
      try {
        // Damage is checked first. Stun and launch are then applied
        // separately. Keep the contact for deflections and counters,
        // changing only this receiver's copy of the extra effects.
        let effects = opts
        if ((opts.stun || opts.launch) && fighter(target)) {
          if (target.guard > 0 || isInvulnerable(target.mv) || gettingUpSafely(target.downT)) {
            effects = { ...opts, stun: 0, launch: 0 }
          } else if (target.role === 'player') {
            effects = { ...opts }
            pending = effects
          }
        }
        hit.call(this, target, caster, damage, effects)
        if (opts.ice && opts.stun && effects.stun === 0 && freeze?.runner === this) {
          freeze.keep = freeze.runner['prisons']
        }
      } finally {
        pending = previous
      }
    }
    const hit = KitRunner.prototype['hit']
    const contact = KitRunner.prototype['hit'] = protect(hit)

    // Ice Prison replaces the target's cage after hit returns, even if
    // the stun was evaded. Keep the old list in that case so no crystals
    // follow the dodge or occupy a slot in the bots' active move limit.
    const control = swap(KitRunner.prototype, 'control', cast => function (this: KitRunner, caster, element, yaw, lockAim) {
      if (!live || element !== 'water') return cast.call(this, caster, element, yaw, lockAim)
      const previous = freeze
      freeze = { runner: this }
      try {
        const used = cast.call(this, caster, element, yaw, lockAim)
        if (freeze.keep) this['prisons'] = freeze.keep
        return used
      } finally {
        freeze = previous
      }
    })

    // Storm and Awakening bypass the kit runner and hit through their
    // own hosts. Match setup clears both runners, including on rematch.
    const hosts = new Map<KitHost, () => void>()
    function attach(host: KitHost): void {
      if (live && !hosts.has(host)) hosts.set(host, swap(host, 'hit', protect))
    }
    const storm = follow(StormRunner.prototype, 'clear', runner => attach(runner['host']))
    const awakening = follow(AwakenRunner.prototype, 'clear', runner => attach(runner['host']))
    return () => {
      live = false
      control()
      awakening()
      storm()
      for (const restore of hosts.values()) restore()
      hosts.clear()
      if (KitRunner.prototype['hit'] === contact) KitRunner.prototype['hit'] = hit
      if (Object.getOwnPropertyDescriptor(moves, 'untouched')?.get === check) Object.defineProperty(moves, 'untouched', own)
    }
  },
}

export default plugin
