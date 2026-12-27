# Maps and the map editor

> 中文摘要：地圖是一份 JSON，兩層文字：`t` 是高度、`g` 是物件。所有讀進來的地圖都先過 `normalize()`，開打前再過 `validate()`。編輯器只改這份 JSON，不碰規則。中文的操作說明和開闊度門檻在 [README.zh-TW.md](../README.zh-TW.md#地圖規格)。

## The format

```json
{
  "v": 2, "name": "My arena", "w": 25, "h": 19,
  "t": ["1111111111111111111111111", "…19 rows: 0 low ground, 1 level ground, 2 high ground"],
  "g": [".........................", "…19 rows: one symbol for each tile"],
  "p1": [1, 9], "p2": [23, 9], "gun": [12, 1], "shield": [12, 17]
}
```

Positions are `[column, row]`, counted from the top left. Allowed sizes: 15×11, 21×15, 25×19, 37×27, 63×45.

| Symbol | Object | | Symbol | Object |
|---|---|---|---|---|
| `.` | Nothing | | `=` | Bridge, can be broken |
| `#` | Wall | | `p` | Temporary wall, can be chopped down |
| `c` | Low cover: blocks walking and normal shots; the longbow shoots over it | | `G` `O` | Gate, closed or open at the start |
| `T` | Large tree, can be chopped down | | `S` | Gate switch |
| `b` | Bushes to hide in | | `Z` `z` | Zip line start (high ground) and end |
| `x` | Crate, can be carried and pushed | | `P` | Pawn altar |
| `R` | Ramp, on the lower tile | | `X` | Hourglass altar, one for each map |
| `H` | Ladder, on the edge of high ground | | `n` | Sign light |
| `s` | Stepping stone | | `t` | Train track |
| `>` `<` `v` `^` | Flowing water | | `M` `m` | Teleporter entrance and exit |
| `w` | Deep water | | | |

Optional: `theme` (`harbor`, `site`, `market`, `metro`, `vault`), `dry` (low ground without water), `tide`, `dark` (blackouts), `alts` (pairs of positions the contracts rotate through, `[bowX, bowZ, shieldX, shieldZ]`), `shards` (positions of the corner shards).

## What the functions do

| `CD.Maps` | Purpose |
|---|---|
| `normalize(jsonOrText)` | Turns anything into a clean map or throws an `Error` with a readable message. Converts version 1. Every map from a file, a link or another player goes through here |
| `validate(map)` | `{ errors, warns }`. Errors stop a match, for example when the players cannot reach each other |
| `compile(map)` | The read-only structure the simulation uses: heights, ramps, ladders, zip lines, spawn points |
| `encode(map)` | Text for sharing |
| `blank(w, h)`, `resize(map, w, h)` | New and resized maps |
| `saved()`, `save()`, `remove()`, `draft()`, `setDraft()` | Storage in the browser |

## The editor (`js/editor.js`)

The editor keeps one map object, `CD.Editor.map`, and changes it only through `paint()` → `cell()`. `cell()` holds the rules for each brush and returns a message if a tile is not allowed there. After a stroke the map is normalised, the old version goes on the undo list, and the 3D view is rebuilt from the same `compile()` the game uses. What you see is therefore what will be played.

To add a tile type: a symbol in `OBJ` in `map_data.js`, what it does in `compile()` and in the simulation, a brush in `BRUSH`, its name in `js/text.js` and `js/text_en.js`, its look in `CD.View`, and a row in the table above.

## Contributing a map

1. Draw it in the editor, press 存檔／載入 and copy the map code into a file.
2. Run `npm run check-map -- my-map.json`. It prints errors, warnings and how open the map is.
3. Compare with these limits, which the five city maps are tested against:

| | 零號清算所 | Other city maps |
|---|---|---|
| Solid tiles | 3.8–5.5% | 3.8–6% |
| Longest wall | 2 tiles | 2 tiles (gates 3) |
| Gap between cover | 3 tiles | 3 tiles |
| Rows with a clear shot across the map | 7 | 6 |
| Clear lines at a distance of 7–13 tiles | 48% | 45% |
| Free 5×5 areas on one level | 12 | 8 |

Built-in maps must be mirrored or otherwise fair: both players need the same time to reach each contract.
4. Open an issue or a pull request with the code and a screenshot. For a built-in map, add it to `TEMPLATES`; `npm test` then checks it like all the others.
