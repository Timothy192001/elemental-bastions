# Cosmetic Shards (EB 2.5)

Skins, hooded robes, elemental trails and victory animations for each faction's hero. Looks only: nothing here changes
a fight or a base. Import from `index.ts`.

| File | What it does |
| --- | --- |
| `cosmetics.ts` | Pure: the catalog (`LOOKS`), milestones (`SHARD_REWARDS`), buying, claiming, unlock and equip state |
| `shop-bridge.ts` | The doors to `src/shop`: `shopPurse`, `toShopItem`, `heroLook` |

- **No pay-to-win.** `NoPower` makes the compiler refuse a look or a reward with a stat, a fight multiplier, gold, XP
  and so on, even one passed in a variable; the test also checks that every field in the data is a look. A new number
  that matters in play belongs in `PowerKey`.
- **Shards have one home.** `buyLook` and `claimReward` take a `ShardPurse`; `CosmeticsState` holds no balance. Use
  `shopPurse`, so these looks and the shop spend the same Shards. A wallet that keeps Shards of its own would be a
  second purse: make it a view of this one.
- Every look for sale can be had by playing: the shop pays Shards for wins, and each milestone here pays once. Whether
  a milestone was reached is the caller's to know.
- Pay first, store second: after `ok: true` the caller must store `state` at once.

## Still to wire

- Keep a `CosmeticsState` in the bases save (`normalizeCosmetics` makes any stored value safe).
- Draw `heroLook(...)`: its dyes, trail and stance are what the shop's `dyeBody`, `Trail` and `stance` take. The hood
  is only named (`up` / `down`); there is no hood model to show yet.
