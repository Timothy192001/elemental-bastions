# Compact siege HUD

While a base siege is played (War Gate, Attack or Defend) its controls are small and kept to the corners, so the field
stays open. A plugin (`AGENTS.md`): nothing outside this folder was changed, no button is added, and nothing that could be
pressed goes away. Without it everything is as it was. CSS prefix `ebsc-`.

| Corner | Before | Now |
| --- | --- | --- |
| Top left | **Orders**, 104 x 48, the flag, the word and the order that stands | a 46 px square (44 on a computer) with the flag, and a dot in the colour of the order that stands: Charge amber, Hold Line blue, Flank green, Rally gold, Retreat violet, Focus Target red, the walls' crews pale stone (the same colours as the rings `siege-minimap-orders` lays on the ground). Its words stay for screen readers, and its title says the key, O |
| Top left, open | a drawer 364 px wide, tiles 74 px high, each with a line under its name | 292 px (316 on a computer), tiles 50 px high (56); on a phone the name alone |
| Top left, squad by squad | cards 90 x 46, roads 52 x 56, traps 50 x 48, stances 64 x 48, the wheel's button 64 x 56 | 82 x 44, 46 x 46, 46 x 44, 56 x 44, 50 x 46 |
| Top right | status card 132 px, map 92 px on a phone | 112 px (124 on a computer), map 80 px (62 on a short page), both lighter |
| Bottom right | the combat buttons at the game's size; the round Dodge's box lay in Punch's and in the move's over it | 0.84 of it, closer into the corner; the smallest (a move) never under 52 px; the Dodge at `duel-footwork-camera`'s size and place, clear of both |

On a phone held sideways (844 x 390) that is about 31% less of the field under the siege's controls at rest, and
the Orders button alone takes 42% of the room it took. Nothing pressed is under 44 px.

- **The dot**: a new order sends one ring out from it (not with Reduce motion), and brings the button forward. While the
  drawer is open the square is gold, as the wide button was.
- **Stepping back**: after 4.5 quiet seconds the button fades to 58%, never out of sight. A touch, a key, the drawer, the
  squads' view or the order wheel brings it back; while any of them is open it never fades.
- **Quality and motion**: Low draws no shadows here; Reduce motion (the setting or the device's) moves nothing.
- **Upright**, `orders-drawer`'s own room under the siege's card is kept; the squads' row and warnings of
  `siege-minimap-orders` stand beside the narrower button.

## Files

`rules.ts` pure: every number (`COMPACT`), which siege is on (`sceneOf`), the order that stands, the fade, the combat
buttons' size (`padUnit`) · `styles.ts` the CSS, every rule behind `body.ebsc-on` · `compact.ts` the page: looks a few
times a second, watches the drawer's tiles, writes only what changed · `register.ts` the plugin.

## How it works

`orders-drawer` puts its Orders button first in the siege HUD's left column (`.ebod-siege`). This plugin marks the page
`body.ebsc-on` (and `ebsc-defend`, `ebsc-idle`, `ebsc-calm`, `ebsc-lean`) while the siege HUD (`.ebsg-root`) is shown,
writes the standing order on the drawer as `data-ebsc-order` (a `MutationObserver` on its tiles' `aria-pressed`, so no
look every frame), and sets the combat buttons' unit `--ebe-u` on the touch layer `#touch` from the one the game writes on
the page's body (read again only when that changes: a turned phone, the HUD size setting). Leaving the siege takes every
mark off again.

Test: `tests/astra-siege-compact-hud.vitest.ts` (rules, the style sheet, the controller on a stand-in page, and what a
frame leaves for the collector).
