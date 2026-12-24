# Wall cannon upgrades

The four cannons over the gate road can be bought better, one at a time, on the **Cannons** page of the War Room. In the raid
on the walkable city ("Defend") the bought ones stand on the wall and shoot by their tier.

| Tier | Price | Base level | Shell speed | Reload | Effect | Reach |
| --- | --- | --- | --- | --- | --- | --- |
| City gun | - | - | 34 m/s | x1 | x1 | 91 m |
| Iron Slide | 450 gold | 2 | 36 m/s | x0.88 | x1.15 | 100 m |
| Bastion Engine | 1,400 gold | 4 | 38 m/s | x0.75 | x1.3 | 111 m |

Prices and multipliers are `cannon-upgrades`' own (`TIERS`). The effect is the faction's: Flame's fire burns longer, Tide's
ice holds longer, Stone's shell breaks into more shards, Gale's shoves farther. Damage and the width of the blast stay the
same, so the aiming ring stays true.

- `tiers.ts` (pure): the four mounts, what a tier gives, the words on a card.
- `store.ts`: the arsenal per faction (`localStorage` `elemental-bases-cannons-v1`) and buying with the base's gold. If either
  of the two cannot be stored, neither is.
- `shop.ts`, `page.ts`, `styles.ts` (`ebwu-`): the tab and its page inside the War Room's own panel.
- `guns.ts`: a raid's cannons shoot and load by tier. Laid over that raid's own objects only; `dispose` takes it off.
- `looks.ts`: `cannon-upgrades`' models in place of the old gun. Three draw calls a tier and one for the blocks under them. The old gun stands
  until the new one's shader is ready.
- `battery.ts`: the last two together. `register.ts`: loads all this on entering the city, and leaves a raid with nothing bought alone.

## Good to know

- Raiders begin about 60 m out, inside every tier's reach. More reach shows as flatter, quicker shells and longer shots when you
  aim by hand.
- A raid keeps the cannons it began with.
- The four flank cannons are not sold: nothing comes where they can shoot.
- The base siege from the War Gate has other walls and is not changed.
- The arsenal is not part of Stage 4's backup codes yet.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/wall-cannon-upgrades/wall-cannon-upgrades.test.ts
PHONE=1 node src/features/wall-cannon-upgrades/lab/check.cjs   # npm run dev first; PHONE=tall, FACTION, QUALITY, OUT
```

The test plays whole raids for every faction and tier (name one, such as `gale`, to play only that).
