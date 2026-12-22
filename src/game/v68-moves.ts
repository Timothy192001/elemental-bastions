// Frame 1 is t=0. Source: character-forge 550e74a v68kit/moves.py (events, not preview props).
function move(
  id: string,
  name: string,
  frames: number,
  cost: number,
  cooldown: number,
  events: Record<number, string>,
) {
  return { id, name, clip: 'Bend_' + id + '_v01', frames, cost, cooldown, events }
}
export const moves = [
  move('E01_Splitstone', 'Splitstone', 46, 18, 2, { 20: 'wedge', 24: 'split' }),
  move('E02_StoneWall', 'Stone Wall', 49, 22, 4, { 14: 'stomp', 22: 'wall', 38: 'release' }),
  move('E03_SlabShot', 'Slab Shot', 37, 14, 1.5, { 6: 'slab', 20: 'launch' }),
  move('E04_RockGauntlets', 'Rock Gauntlets', 58, 22, 3, {
    13: 'gloves',
    25: 'uppercut',
    41: 'hammer',
    49: 'off',
  }),
  move('S01_EarthBlock', 'Earth Block', 43, 12, 2, { 12: 'block', 22: 'impact', 30: 'push', 36: 'off' }),
  move('S02_MountainSpikes', 'Mountain Spikes', 50, 26, 4, { 18: 'spikes', 29: 'wave2', 40: 'off' }),
  move('S03_StoneRide', 'Stone Ride', 73, 24, 5, { 11: 'ride', 63: 'land' }),
  move('S04_Dodge', 'Dodge', 31, 12, 1.6, { 4: 'slip', 21: 'recover' }),
  move('W01_WaterJet', 'Water Jet', 43, 15, 1.7, { 8: 'gather', 21: 'jet', 29: 'off' }),
  move('W02_IceWall', 'Ice Wall', 49, 22, 4, { 8: 'gather', 18: 'waterWall', 23: 'freeze', 37: 'off' }),
  move('W03_IceSpikes', 'Ice Spikes', 46, 20, 3, { 6: 'gather', 16: 'right', 22: 'left', 29: 'right' }),
  move('W04_TidalRush', 'Tidal Rush', 61, 32, 6, { 8: 'sphere', 27: 'rush', 40: 'off' }),
]
export const escapeMove = move('R01_BreakFree', 'Break-Free', 54, 0, 0, {
  1: 'shell',
  6: 'crack',
  16: 'crack',
  26: 'burst',
})
export const keys = '1234567890-='
export class CastClock {
  stamina = 100
  cds = moves.map(() => 0)
  active: typeof escapeMove | null = null
  time = 0
  frame = 0
  get immune() {
    return (
      (this.active === moves[7] && this.frame >= 4 && this.frame < 21) ||
      (this.active === escapeMove && this.frame <= 26)
    )
  }
  start(i: number, trapped = false) {
    const m = moves[i]
    if (!m || this.active) return false
    const escape = trapped && i === 11
    if (this.cds[i] > 0 || (!escape && this.stamina < m.cost)) return false
    if (!escape) this.stamina -= m.cost
    this.cds[i] = m.cooldown
    this.active = escape ? escapeMove : m
    this.time = this.frame = 0
    return true
  }
  step(dt: number, emit: (event: string) => void) {
    this.cds.forEach((v, i) => (this.cds[i] = Math.max(0, v - dt)))
    const m = this.active
    if (!m) {
      this.stamina = Math.min(100, this.stamina + dt * 18)
      return
    }
    this.time += dt
    const end = Math.min(m.frames, 1 + Math.floor(this.time * 30 + 1e-7))
    while (this.frame < end) {
      const event = m.events[++this.frame]
      if (event) emit(event)
    }
    if (this.time >= m.frames / 30) this.active = null
  }
}
