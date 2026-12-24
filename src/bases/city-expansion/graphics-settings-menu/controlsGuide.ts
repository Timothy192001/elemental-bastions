// The controls in a few lines (pure): what the walkable base (`src/bases/walker/controls.ts`) and a match
// (README "Controls", `src/game/bending-input.ts`) really listen to.
export type GuideDevice = 'desktop' | 'mobile'
export type GuidePlace = 'base' | 'match'
export type GuideLine = readonly [does: string, how: string]

export const CONTROLS: Readonly<Record<GuidePlace, Readonly<Record<GuideDevice, readonly GuideLine[]>>>> = {
  base: {
    desktop: [
      ['Walk', 'W A S D or arrows'],
      ['Run', 'Hold Shift'],
      ['Look', 'Drag the mouse'],
      ['Camera distance', 'Mouse wheel'],
      ['Enter a building', 'E or Enter'],
      ['Leave the city', 'Esc'],
    ],
    mobile: [
      ['Walk', 'Left thumb'],
      ['Run', 'Push the left thumb all the way'],
      ['Look', 'Drag on the right'],
      ['Enter a building', 'Tap its button'],
      ['Leave the city', 'Leave, top left'],
    ],
  },
  match: {
    desktop: [
      ['Run, sprint', 'W A S D, Shift'],
      ['Look', 'Mouse'],
      ['Punch', 'Click'],
      ['Jump, boost, flip', 'Space, up to three times'],
      ['Block', 'Hold K or right mouse'],
      ['Dodge', 'V'],
      ['Moves', '1 to 5, or Q E R F T'],
      ['Next move set', 'Tab'],
      ['Lock on', 'H or middle mouse'],
      ['Pause', 'P or Esc'],
    ],
    mobile: [
      ['Run, sprint', 'Left stick'],
      ['Look', 'Drag on the right'],
      ['Punch', 'Punch'],
      ['Jump, boost, flip', 'Jump, up to three times'],
      ['Block', 'Hold Block'],
      ['Dodge', 'Dodge'],
      ['Moves', 'The five round buttons'],
      ['Next move set', 'The gold Set button'],
      ['Lock on', 'Tap a foe'],
      ['Pause', 'The pause button'],
    ],
  },
}
