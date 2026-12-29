# Grounded contact shadows

Fighters belong to the ground they stand on, in every mode and in the walkable Base. No buttons, no page elements, no
lights, nothing stored.

| File | What |
| --- | --- |
| `rules.ts` | pure: every number (`SHADE`), budgets by quality, the fade with distance, the body's shade by height (`bodyLook`), the game's blob it lies over (`blobDark`, `overUnder`) |
| `field.ts` | the drawing: one instanced mesh of soft capsules laid on the slope, a fixed shortlist of bodies |
| `match.ts` | the field: reads the game's own contact pass (`src/game/contact-shadow.ts`) as it runs |
| `city.ts` | the walkable Base: the hero from the bones of its boots, the townsfolk from their blended pose |
| `register.ts` | the plugin |

## What it adds

- **A penumbra round each sole.** The game draws a crisp, tight shadow where a boot touches; the sky is kept off the ground
  a little further out than that. Heel and toe are apart: rolling off the toes the heel end pales first, and the penumbra
  opens and softens as the sole lifts. Gone 0.24 m up, with the game's own.
- **The body's shade.** Under the fighter, shaped by the stance (wider with the feet apart, along the facing), on the plane
  of the ground under the soles. In a jump or a flight it rounds out, widens and fades with the height of the lowest
  sole, and is gone 4.5 m up. On the field it is laid only where the game's disc under the fighter (`blob-shadows.ts`) is
  lighter than it should be: that disc is gone 1.2 m up once a shadow map is drawn.
- **Townsfolk in the Base** had no contact at all: they get a crisp sole of their own, the penumbra and the body's shade.

## Quality

Bodies drawn at once: 8 on High, 4 on Medium and Auto, 2 on Low or whenever no shadow map is drawn (the game's full blob
is under everybody there, so only the soles' penumbra is added). Out to 16 m from the eye, fading over the last 5 m. The
nearest are kept; the Base's hero always. Nothing moves by itself, so Reduce Motion changes nothing.

## Cost

One draw call and one program a scene, in the scene from the start (compiled with the rest, behind the loading page).
Nothing is made in a frame: numbers for a method are staged in typed arrays (`SOLE_IN`, `Q`), since doubles passed to a
method that is not inlined are boxed.

## Limits

- On the field only full captains near the camera are measured (the game's contact pass); crowd soldiers keep their blob.
- Shadows lie on a plane through the soles: on a sharp step or a rampart's edge in the Base the hero gets none.
- Props keep the ground's baked contact shading (`contact-ao.ts`); this is for bodies.
